"""Full End-to-End Audit Suite covering Citizen -> Authority -> Engineer -> Verification -> Citizen Resolved and all failure/edge cases."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.routes.network_intelligence import inp_model_store
from app.core.config import settings
from app.main import app
from app.storage.complaints_store import DEFAULT_ENGINEER_PASSWORD, complaint_store

client = TestClient(app)

TINY_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc```\x00\x00"
    b"\x00\x04\x00\x01\xf6\x178U\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture(autouse=True)
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "e2e_audit.db"
    up_dir = tmp_path / "uploads"
    monkeypatch.setattr(settings, "database_path", str(db_path))
    monkeypatch.setattr(settings, "upload_dir", str(up_dir))
    complaint_store.db_path = db_path
    inp_model_store.db_path = db_path


def _auth_hdr() -> dict[str, str]:
    r = client.post(
        "/api/authority/login",
        json={"username": settings.authority_username, "password": settings.authority_password},
    )
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_complete_15_step_citizen_workflow_and_data_consistency() -> None:
    auth_hdr = _auth_hdr()
    eng = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "R. Narayanan",
            "contact_number": "9945001122",
            "specialisation": "Pipeline Repair",
            "working_zone": "Central Zone",
        },
    ).json()
    eng_id = eng["engineer_id"]

    # 1-2. Citizen submits complaint -> unique AQP- ID generated
    sub = client.post(
        "/api/complaints",
        data={
            "issue_type": "Suspected pipe burst",
            "location_text": "Kalidasa Road Junction",
            "description": "Pavement flooding near main valve.",
            "contact_number": "9845098450",
            "latitude": "12.3110",
            "longitude": "76.6420",
        },
        files={"photo": ("citizen_site.png", TINY_PNG, "image/png")},
    )
    assert sub.status_code == 201
    tid = sub.json()["tracking_id"]
    assert tid.startswith("AQP-")
    assert sub.json()["created_at_utc"]

    # 3-4. Authority views complaint, reviews & sets priority
    comp_list = client.get("/api/authority/complaints", headers=auth_hdr).json()["complaints"]
    assert any(c["tracking_id"] == tid for c in comp_list)
    rev = client.patch(
        f"/api/authority/complaints/{tid}",
        headers=auth_hdr,
        json={"status": "Under Review", "priority": "Critical", "authority_notes": "Internal priority note."},
    )
    assert rev.status_code == 200
    assert rev.json()["priority"] == "Critical"

    # 5-6. Authority assigns engineer -> work order generated
    assign = client.post(
        f"/api/authority/complaints/{tid}/assign",
        headers=auth_hdr,
        json={
            "engineer_id": eng_id,
            "priority": "Critical",
            "instructions": "Inspect main joint; await approval before shutdown.",
            "deadline_utc": "2026-12-03T18:00",
        },
    )
    assert assign.status_code == 201
    wo_id = assign.json()["work_order"]["work_order_id"]

    # 7-8. Engineer logs in, sees work order, accepts it
    eng_tok = client.post(
        "/api/engineer/login",
        json={"engineer_id": eng_id, "password": DEFAULT_ENGINEER_PASSWORD},
    ).json()["access_token"]
    eng_hdr = {"Authorization": f"Bearer {eng_tok}"}
    dash = client.get("/api/engineer/dashboard", headers=eng_hdr).json()
    assert any(w["work_order_id"] == wo_id for w in dash["work_orders"])
    assert client.post(f"/api/engineer/work-orders/{wo_id}/accept", headers=eng_hdr).json()["accepted_at_utc"]

    # 9-10. Engineer marks en-route, site arrival, uploads inspection photo & submits findings
    assert client.post(f"/api/engineer/work-orders/{wo_id}/en-route", headers=eng_hdr).status_code == 200
    arr = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/arrival",
        headers=eng_hdr,
        json={"latitude": 12.3111, "longitude": 76.6421},
    )
    assert arr.status_code == 200 and arr.json()["arrived_at_utc"]
    up_i = client.post(
        f"/api/engineer/work-orders/{wo_id}/photos",
        headers=eng_hdr,
        data={"category": "inspection"},
        files={"photo": ("insp.png", TINY_PNG, "image/png")},
    )
    assert up_i.status_code == 201
    find = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/submit-findings",
        headers=eng_hdr,
        json={"observations": "Gasket rupture at 250mm tee.", "identified_issue": "Confirmed pipeline leakage"},
    )
    assert find.status_code == 200 and find.json()["findings_submitted_at_utc"]

    # 11. Authority approves repair
    auth_rep = client.post(f"/api/authority/work-orders/{wo_id}/authorise-repair", headers=auth_hdr)
    assert auth_rep.status_code == 200
    assert auth_rep.json()["repair_authorisation_status"] == "Granted"
    assert auth_rep.json()["repair_authorised_at_utc"]

    # 12. Engineer records repair & submits evidence (before + after photos)
    assert client.post(f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-start", headers=eng_hdr).status_code == 200
    assert (
        client.post(
            f"/api/engineer/work-orders/{wo_id}/photos",
            headers=eng_hdr,
            data={"category": "repair_before"},
            files={"photo": ("before.png", TINY_PNG, "image/png")},
        ).status_code
        == 201
    )
    up_after = client.post(
        f"/api/engineer/work-orders/{wo_id}/photos",
        headers=eng_hdr,
        data={"category": "repair_after"},
        files={"photo": ("after.png", TINY_PNG, "image/png")},
    )
    assert up_after.status_code == 201
    sub_rep = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-submit",
        headers=eng_hdr,
        json={"repair_description": "Installed 250mm SS clamp.", "materials_used": "250mm SS clamp"},
    )
    assert sub_rep.status_code == 200 and sub_rep.json()["repair_submitted_at_utc"]

    # Evidence photos accessible to authority
    assert (
        client.get(
            f"/api/authority/work-orders/{wo_id}/photos/{up_after.json()['photo_id']}",
            headers=auth_hdr,
        ).status_code
        == 200
    )

    # 13-14. Authority verifies repair & closes work order
    close = client.post(
        f"/api/authority/work-orders/{wo_id}/verify/approve",
        headers=auth_hdr,
        json={"note": "Verified dry pressure test."},
    )
    assert close.status_code == 200
    assert close.json()["status"] == "Resolved"
    assert close.json()["verified_at_utc"]

    # 15. Citizen sees Resolved status without leaking private data
    pub = client.get(f"/api/complaints/{tid}")
    assert pub.status_code == 200
    p_json = pub.json()
    assert p_json["status"] == "Resolved"
    assert p_json["public_status"] == "Resolved"
    assert "9845098450" not in str(p_json)
    assert "R. Narayanan" not in str(p_json)


def test_audit_failure_cases_validation_auth_uploads_and_transitions() -> None:
    auth_hdr = _auth_hdr()

    # Missing required fields on citizen submission & authority/engineer forms
    assert (
        client.post(
            "/api/complaints",
            data={"issue_type": "Other", "location_text": "   ", "description": "Valid"},
        ).status_code
        == 400
    )
    # Invalid photo formats rejected cleanly (public complaint upload)
    bad_comp_photo = client.post(
        "/api/complaints",
        data={"issue_type": "Other", "location_text": "Park Rd", "description": "Leak"},
        files={"photo": ("malware.exe", b"MZ...", "application/octet-stream")},
    )
    assert bad_comp_photo.status_code == 400

    # Oversized photo > 5MB rejected
    big_photo = client.post(
        "/api/complaints",
        data={"issue_type": "Other", "location_text": "Park Rd", "description": "Leak"},
        files={"photo": ("huge.png", b"\x89PNG" + b"0" * (5 * 1024 * 1024 + 10), "image/png")},
    )
    assert big_photo.status_code == 400

    # Invalid logins
    assert client.post("/api/authority/login", json={"username": "authority", "password": "bad"}).status_code == 401
    assert client.post("/api/engineer/login", json={"engineer_id": "ENG-9999", "password": "bad"}).status_code == 401

    # Unauthorised cross-role access
    e1 = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "E. One",
            "contact_number": "9000000001",
            "specialisation": "Valve Operations",
            "working_zone": "Zone A",
        },
    ).json()
    e2 = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "E. Two",
            "contact_number": "9000000002",
            "specialisation": "Pipeline Repair",
            "working_zone": "Zone B",
        },
    ).json()
    e1_hdr = {
        "Authorization": f"Bearer {client.post('/api/engineer/login', json={'engineer_id': e1['engineer_id'], 'password': DEFAULT_ENGINEER_PASSWORD}).json()['access_token']}"
    }
    e2_hdr = {
        "Authorization": f"Bearer {client.post('/api/engineer/login', json={'engineer_id': e2['engineer_id'], 'password': DEFAULT_ENGINEER_PASSWORD}).json()['access_token']}"
    }

    assert client.get("/api/authority/complaints", headers=e1_hdr).status_code == 403
    assert client.get("/api/engineer/dashboard", headers=auth_hdr).status_code == 403

    comp = client.post(
        "/api/complaints",
        data={"issue_type": "Water overflow", "location_text": "Link Rd", "description": "Overflow"},
    ).json()
    wo_id = client.post(
        f"/api/authority/complaints/{comp['tracking_id']}/assign",
        headers=auth_hdr,
        json={"engineer_id": e1["engineer_id"], "priority": "Medium", "instructions": "Check.", "deadline_utc": "2026-12-08T10:00"},
    ).json()["work_order"]["work_order_id"]

    # Duplicate assignment blocked (409)
    assert (
        client.post(
            f"/api/authority/complaints/{comp['tracking_id']}/assign",
            headers=auth_hdr,
            json={"engineer_id": e2["engineer_id"], "priority": "High", "instructions": "Dup", "deadline_utc": "2026-12-08T10:00"},
        ).status_code
        == 409
    )

    # Wrong engineer blocked (403)
    assert client.post(f"/api/engineer/work-orders/{wo_id}/accept", headers=e2_hdr).status_code == 403

    # Engineer declines -> complaint returns to Under Review -> reassign to e2
    assert (
        client.post(
            f"/api/engineer/work-orders/{wo_id}/decline",
            headers=e1_hdr,
            json={"reason": "unavailable", "explanation": "On emergency call."},
        ).status_code
        == 200
    )
    wo2_id = client.post(
        f"/api/authority/complaints/{comp['tracking_id']}/assign",
        headers=auth_hdr,
        json={"engineer_id": e2["engineer_id"], "priority": "Medium", "instructions": "Reassigned check.", "deadline_utc": "2026-12-08T10:00"},
    ).json()["work_order"]["work_order_id"]

    # Invalid transitions & failed upload on engineer portal & missing repair approval
    assert client.post(f"/api/engineer/work-orders/{wo2_id}/accept", headers=e2_hdr).status_code == 200
    assert client.post(f"/api/engineer/work-orders/{wo2_id}/checkpoints/repair-start", headers=e2_hdr).status_code == 409
    assert client.post(f"/api/engineer/work-orders/{wo2_id}/checkpoints/arrival", headers=e2_hdr, json={}).status_code == 200

    bad_eng_photo = client.post(
        f"/api/engineer/work-orders/{wo2_id}/photos",
        headers=e2_hdr,
        data={"category": "inspection"},
        files={"photo": ("doc.pdf", b"%PDF-1.4", "application/pdf")},
    )
    assert bad_eng_photo.status_code == 400

    # Empty findings / rework notes rejected (409)
    assert (
        client.post(
            f"/api/engineer/work-orders/{wo2_id}/checkpoints/submit-findings",
            headers=e2_hdr,
            json={"observations": "   ", "identified_issue": "No issue found"},
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/engineer/work-orders/{wo2_id}/checkpoints/submit-findings",
            headers=e2_hdr,
            json={"observations": "Checked chamber.", "identified_issue": "Valve-related issue"},
        ).status_code
        == 200
    )
    # Missing repair approval blocks repair-start (403)
    assert client.post(f"/api/engineer/work-orders/{wo2_id}/checkpoints/repair-start", headers=e2_hdr).status_code == 403
    # Approve -> submit repair -> empty rework reason rejected -> valid rework -> resubmit -> approve -> duplicate approve rejected
    assert client.post(f"/api/authority/work-orders/{wo2_id}/authorise-repair", headers=auth_hdr).status_code == 200
    assert client.post(f"/api/engineer/work-orders/{wo2_id}/checkpoints/repair-start", headers=e2_hdr).status_code == 200
    assert (
        client.post(
            f"/api/engineer/work-orders/{wo2_id}/checkpoints/repair-submit",
            headers=e2_hdr,
            json={"repair_description": "Repaired packing.", "materials_used": "Gland packing"},
        ).status_code
        == 200
    )
    assert client.post(f"/api/authority/work-orders/{wo2_id}/verify/rework", headers=auth_hdr, json={"reason": "   "}).status_code == 409
    assert client.post(f"/api/authority/work-orders/{wo2_id}/verify/rework", headers=auth_hdr, json={"reason": "Tighten flange."}).status_code == 200
    assert client.post(f"/api/engineer/work-orders/{wo2_id}/checkpoints/repair-start", headers=e2_hdr).status_code == 200
    assert (
        client.post(
            f"/api/engineer/work-orders/{wo2_id}/checkpoints/repair-submit",
            headers=e2_hdr,
            json={"repair_description": "Torqued flange.", "materials_used": "Packing + bolts"},
        ).status_code
        == 200
    )
    assert client.post(f"/api/authority/work-orders/{wo2_id}/verify/approve", headers=auth_hdr, json={}).status_code == 200
    assert client.post(f"/api/authority/work-orders/{wo2_id}/verify/approve", headers=auth_hdr, json={}).status_code == 409
