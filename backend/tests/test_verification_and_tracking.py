"""Tests for Authority Verification, Rework Resubmission, Chronological Timeline, and Public Privacy."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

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
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "verify_track_test.db"
    up_dir = tmp_path / "uploads"
    monkeypatch.setattr(settings, "database_path", str(db_path))
    monkeypatch.setattr(settings, "upload_dir", str(up_dir))
    complaint_store.db_path = db_path


def _auth_headers() -> dict[str, str]:
    resp = client.post(
        "/api/authority/login",
        json={
            "username": settings.authority_username,
            "password": settings.authority_password,
        },
    )
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_authority_verification_rework_resubmit_closure_and_citizen_privacy() -> None:
    auth_hdr = _auth_headers()

    eng = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "P. Venkatesh",
            "contact_number": "9911223344",
            "specialisation": "Pipeline Repair",
            "working_zone": "South Zone",
        },
    ).json()

    # Citizen submits complaint with private contact number and coordinates
    comp = client.post(
        "/api/complaints",
        data={
            "issue_type": "Water pipeline leakage",
            "location_text": "3rd Stage, Bogadi Ring",
            "description": "Roadside tee fitting leaking.",
            "contact_number": "9876500001",
            "latitude": "12.2999",
            "longitude": "76.6111",
        },
    ).json()
    tid = comp["tracking_id"]

    # Public tracking starts in Complaint Submitted
    t0 = client.get(f"/api/complaints/{tid}").json()
    assert t0["public_status"] == "Complaint Submitted"
    assert [e["public_title"] for e in t0["timeline"]] == ["Complaint received"]

    # Authority reviews with internal private note
    client.patch(
        f"/api/authority/complaints/{tid}",
        headers=auth_hdr,
        json={
            "status": "Under Review",
            "priority": "High",
            "authority_notes": "INTERNAL ONLY: Check VIP line shutoff valve V-402.",
        },
    )
    t1 = client.get(f"/api/complaints/{tid}").json()
    assert t1["public_status"] == "Under Authority Review"
    assert "V-402" not in t1["latest_update"]

    # Authority assigns engineer
    wo = client.post(
        f"/api/authority/complaints/{tid}/assign",
        headers=auth_hdr,
        json={
            "engineer_id": eng["engineer_id"],
            "priority": "High",
            "instructions": "PRIVATE INSTR: Isolate V-402 gently.",
            "deadline_utc": "2026-12-06T12:00",
        },
    ).json()["work_order"]
    wo_id = wo["work_order_id"]

    t2 = client.get(f"/api/complaints/{tid}").json()
    assert t2["public_status"] == "Engineer Assigned"

    # Engineer logs in & progresses through Checkpoints 1-7
    eng_tok = client.post(
        "/api/engineer/login",
        json={"engineer_id": eng["engineer_id"], "password": DEFAULT_ENGINEER_PASSWORD},
    ).json()["access_token"]
    eng_hdr = {"Authorization": f"Bearer {eng_tok}"}

    assert client.post(f"/api/engineer/work-orders/{wo_id}/accept", headers=eng_hdr).status_code == 200
    assert client.post(f"/api/engineer/work-orders/{wo_id}/checkpoints/arrival", headers=eng_hdr, json={}).status_code == 200
    assert (
        client.get(f"/api/complaints/{tid}").json()["public_status"]
        == "Inspection in Progress"
    )

    assert (
        client.post(
            f"/api/engineer/work-orders/{wo_id}/checkpoints/submit-findings",
            headers=eng_hdr,
            json={
                "observations": "Tee collar gasket split.",
                "identified_issue": "Confirmed pipeline leakage",
            },
        ).status_code
        == 200
    )
    assert client.post(f"/api/authority/work-orders/{wo_id}/authorise-repair", headers=auth_hdr).status_code == 200
    assert client.post(f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-start", headers=eng_hdr).status_code == 200
    assert (
        client.get(f"/api/complaints/{tid}").json()["public_status"]
        == "Repair in Progress"
    )

    assert (
        client.post(
            f"/api/engineer/work-orders/{wo_id}/photos",
            headers=eng_hdr,
            data={"category": "repair_after"},
            files={"photo": ("after1.png", TINY_PNG, "image/png")},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-submit",
            headers=eng_hdr,
            json={"repair_description": "Replaced gasket and tightened bolts.", "materials_used": "EPDM gasket"},
        ).status_code
        == 200
    )

    t3 = client.get(f"/api/complaints/{tid}").json()
    assert t3["public_status"] == "Awaiting Verification"

    # Engineer cannot approve/close their own work order
    eng_try_close = client.post(
        f"/api/authority/work-orders/{wo_id}/verify/approve",
        headers=eng_hdr,
        json={},
    )
    assert eng_try_close.status_code == 403

    # Authority keeps under review with internal note
    keep_resp = client.post(
        f"/api/authority/work-orders/{wo_id}/verify/keep-under-review",
        headers=auth_hdr,
        json={"note": "PRIVATE REVIEW: Waiting for daytime pressure check."},
    )
    assert keep_resp.status_code == 200
    assert keep_resp.json()["status"] == "Awaiting Verification"
    assert keep_resp.json()["verification_review_note"] == "PRIVATE REVIEW: Waiting for daytime pressure check."

    # Authority requests rework
    rework_resp = client.post(
        f"/api/authority/work-orders/{wo_id}/verify/rework",
        headers=auth_hdr,
        json={"reason": "After-repair photo is blurry and trench needs backfill."},
    )
    assert rework_resp.status_code == 200
    assert rework_resp.json()["status"] == "Rework Requested"

    t_rework = client.get(f"/api/complaints/{tid}").json()
    assert t_rework["public_status"] == "Rework Required"

    # Engineer sees in-app rework notification
    eng_dash = client.get("/api/engineer/dashboard", headers=eng_hdr).json()
    assert any(
        n["event_type"] == "WORK_ORDER_REWORK_REQUESTED" and n["work_order_id"] == wo_id
        for n in eng_dash["notifications"]
    )
    notif_id = eng_dash["notifications"][0]["notification_id"]
    assert client.post(f"/api/engineer/notifications/{notif_id}/read", headers=eng_hdr).status_code == 200

    # Engineer resumes work from Rework Requested and submits updated repair
    assert client.post(f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-start", headers=eng_hdr).status_code == 200
    assert (
        client.post(
            f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-submit",
            headers=eng_hdr,
            json={
                "repair_description": "Backfilled trench, compacted road surface, clear photo uploaded.",
                "materials_used": "EPDM gasket, gravel backfill",
            },
        ).status_code
        == 200
    )

    auth_notes = client.get("/api/authority/notifications", headers=auth_hdr).json()
    assert any(n["event_type"] == "WORK_ORDER_REWORK_RESUBMITTED" for n in auth_notes)

    # Authority approves and closes
    approve_resp = client.post(
        f"/api/authority/work-orders/{wo_id}/verify/approve",
        headers=auth_hdr,
        json={"note": "Verified trench compaction and dry fitting."},
    )
    assert approve_resp.status_code == 200
    app_body = approve_resp.json()
    assert app_body["status"] == "Resolved"
    assert app_body["verified_by"] == settings.authority_username
    assert app_body["verified_at_utc"] is not None

    # Duplicate closure rejected
    dup_close = client.post(
        f"/api/authority/work-orders/{wo_id}/verify/approve",
        headers=auth_hdr,
        json={},
    )
    assert dup_close.status_code == 409

    # Engineer availability freed back to Available
    eng_after = [
        e for e in client.get("/api/authority/engineers", headers=auth_hdr).json()
        if e["engineer_id"] == eng["engineer_id"]
    ][0]
    assert eng_after["active_workload"] == 0
    assert eng_after["availability"] == "Available"

    # Citizen tracking shows Resolved, saved timeline events, and strictly omits private fields
    t_final = client.get(f"/api/complaints/{tid}").json()
    assert t_final["status"] == "Resolved"
    assert t_final["public_status"] == "Resolved"
    titles = [e["public_title"] for e in t_final["timeline"]]
    assert "Complaint received" in titles
    assert "Authority reviewed the complaint" in titles
    assert "Field engineer assigned" in titles
    assert "Site inspection completed" in titles
    assert "Repair completed and awaiting verification" in titles
    assert "Additional rework required" in titles
    assert "Issue resolved" in titles

    for forbidden_key in (
        "contact_number",
        "authority_notes",
        "assigned_engineer_id",
        "assigned_engineer_name",
        "recommended_priority",
        "recommendation_reason",
        "latitude",
        "longitude",
        "verification_review_note",
        "rework_reason",
    ):
        assert forbidden_key not in t_final

    raw_text = str(t_final)
    assert "9876500001" not in raw_text
    assert "P. Venkatesh" not in raw_text
    assert "9911223344" not in raw_text
    assert "V-402" not in raw_text
    assert "PRIVATE REVIEW" not in raw_text
