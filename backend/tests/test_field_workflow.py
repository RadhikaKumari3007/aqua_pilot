"""Tests for Checkpoint 5 Engineer Field Inspection, Repair Authorisation Enforcement, Repairs, and Blockers."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.storage.complaints_store import DEFAULT_ENGINEER_PASSWORD, complaint_store

client = TestClient(app)

# Minimal valid 1x1 PNG bytes for field photo upload tests
TINY_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc```\x00\x00"
    b"\x00\x04\x00\x01\xf6\x178U\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "field_workflow_test.db"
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


def _setup_accepted_work_order() -> tuple[dict[str, str], dict[str, str], dict[str, str], str, str]:
    auth_hdr = _auth_headers()

    e1 = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "K. Nataraj",
            "contact_number": "9988776655",
            "specialisation": "Leakage Inspection",
            "working_zone": "North Zone",
        },
    ).json()
    e2 = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "S. Kulkarni",
            "contact_number": "9988776600",
            "specialisation": "Valve Operations",
            "working_zone": "South Zone",
        },
    ).json()

    comp = client.post(
        "/api/complaints",
        data={
            "issue_type": "Suspected pipe burst",
            "location_text": "1st Cross, Gokulam",
            "description": "Water seeping near junction box.",
        },
    ).json()

    assign = client.post(
        f"/api/authority/complaints/{comp['tracking_id']}/assign",
        headers=auth_hdr,
        json={
            "engineer_id": e1["engineer_id"],
            "priority": "High",
            "instructions": "Inspect junction and isolate valve only if approved.",
            "deadline_utc": "2026-12-05T14:00",
        },
    ).json()
    wo_id = assign["work_order"]["work_order_id"]

    e1_tok = client.post(
        "/api/engineer/login",
        json={"engineer_id": e1["engineer_id"], "password": DEFAULT_ENGINEER_PASSWORD},
    ).json()["access_token"]
    e2_tok = client.post(
        "/api/engineer/login",
        json={"engineer_id": e2["engineer_id"], "password": DEFAULT_ENGINEER_PASSWORD},
    ).json()["access_token"]

    e1_hdr = {"Authorization": f"Bearer {e1_tok}"}
    e2_hdr = {"Authorization": f"Bearer {e2_tok}"}

    acc = client.post(f"/api/engineer/work-orders/{wo_id}/accept", headers=e1_hdr)
    assert acc.status_code == 200
    assert acc.json()["status"] == "Accepted"

    return auth_hdr, e1_hdr, e2_hdr, wo_id, comp["tracking_id"]


def test_checkpoints_1_to_7_with_repair_authorisation_gate() -> None:
    auth_hdr, e1_hdr, e2_hdr, wo_id, tracking_id = _setup_accepted_work_order()

    # Invalid skip: cannot save inspection or submit findings directly from Accepted
    bad_insp = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/inspection",
        headers=e1_hdr,
        json={"observations": "Too early"},
    )
    assert bad_insp.status_code == 409

    bad_findings = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/submit-findings",
        headers=e1_hdr,
        json={
            "observations": "Too early",
            "identified_issue": "Confirmed pipeline leakage",
        },
    )
    assert bad_findings.status_code == 409

    # En Route
    r_enroute = client.post(f"/api/engineer/work-orders/{wo_id}/en-route", headers=e1_hdr)
    assert r_enroute.status_code == 200
    assert r_enroute.json()["status"] == "En Route"
    assert r_enroute.json()["en_route_at_utc"] is not None

    # Wrong engineer rejected
    r_wrong = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/arrival",
        headers=e2_hdr,
        json={},
    )
    assert r_wrong.status_code == 403

    # Checkpoint 1: Site Arrival with GPS
    r_arrived = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/arrival",
        headers=e1_hdr,
        json={"latitude": 12.3112, "longitude": 76.6204},
    )
    assert r_arrived.status_code == 200
    body = r_arrived.json()
    assert body["status"] == "Arrived at Site"
    assert body["arrival_latitude"] == pytest.approx(12.3112)
    assert body["arrival_longitude"] == pytest.approx(76.6204)

    # Checkpoint 2 & 3: Upload inspection photo + save observations & Suspected pipeline leakage
    up_insp = client.post(
        f"/api/engineer/work-orders/{wo_id}/photos",
        headers=e1_hdr,
        data={"category": "inspection"},
        files={"photo": ("leak_site.png", TINY_PNG, "image/png")},
    )
    assert up_insp.status_code == 201
    insp_photo_id = up_insp.json()["photo_id"]

    r_insp = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/inspection",
        headers=e1_hdr,
        json={
            "observations": "Surface seepage around service saddle; no confirmed main burst.",
            "identified_issue": "Suspected pipeline leakage",
        },
    )
    assert r_insp.status_code == 200
    assert r_insp.json()["status"] == "Inspection in Progress"
    assert r_insp.json()["identified_issue"] == "Suspected pipeline leakage"

    # Checkpoint 4: Submit Findings -> Findings Submitted + Authority Notification
    r_find = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/submit-findings",
        headers=e1_hdr,
        json={
            "observations": "Excavation shows minor collar weeping; requires clamp repair.",
            "identified_issue": "Confirmed pipeline leakage",
        },
    )
    assert r_find.status_code == 200
    assert r_find.json()["status"] == "Findings Submitted"
    assert r_find.json()["findings_submitted_at_utc"] is not None

    # Checkpoint 5: Move to Awaiting Repair Approval
    r_req = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/request-authorisation",
        headers=e1_hdr,
    )
    assert r_req.status_code == 200
    assert r_req.json()["status"] == "Awaiting Repair Approval"
    assert r_req.json()["repair_authorisation_status"] == "Pending"

    # Repair Gate Enforcement: repair-start, repair photos, and repair-submit MUST be blocked (403)
    blocked_start = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-start",
        headers=e1_hdr,
    )
    assert blocked_start.status_code == 403

    blocked_photo = client.post(
        f"/api/engineer/work-orders/{wo_id}/photos",
        headers=e1_hdr,
        data={"category": "repair_before"},
        files={"photo": ("before.png", TINY_PNG, "image/png")},
    )
    assert blocked_photo.status_code == 403

    blocked_submit = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-submit",
        headers=e1_hdr,
        json={"repair_description": "Should not proceed", "materials_used": "Clamp"},
    )
    assert blocked_submit.status_code == 403

    # Authority grants repair authorisation on backend
    r_grant = client.post(
        f"/api/authority/work-orders/{wo_id}/authorise-repair",
        headers=auth_hdr,
    )
    assert r_grant.status_code == 200
    assert r_grant.json()["repair_authorisation_status"] == "Granted"
    assert r_grant.json()["repair_authorised_by"] is not None

    # Checkpoint 6: Start Repair + upload before/after photos
    r_start = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-start",
        headers=e1_hdr,
    )
    assert r_start.status_code == 200
    assert r_start.json()["status"] == "Repair in Progress"

    up_before = client.post(
        f"/api/engineer/work-orders/{wo_id}/photos",
        headers=e1_hdr,
        data={"category": "repair_before"},
        files={"photo": ("before.png", TINY_PNG, "image/png")},
    )
    assert up_before.status_code == 201
    up_after = client.post(
        f"/api/engineer/work-orders/{wo_id}/photos",
        headers=e1_hdr,
        data={"category": "repair_after"},
        files={"photo": ("after.png", TINY_PNG, "image/png")},
    )
    assert up_after.status_code == 201

    # Dashboard in_progress count reflects Repair in Progress
    dash_mid = client.get("/api/engineer/dashboard", headers=e1_hdr).json()
    assert dash_mid["summary"]["in_progress"] == 1
    assert dash_mid["summary"]["completed_awaiting_verification"] == 0

    # Checkpoint 7: Submit Repair -> Repair Submitted -> Awaiting Verification
    r_rep_sub = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/repair-submit",
        headers=e1_hdr,
        json={
            "repair_description": "Installed 110mm SS repair clamp and pressure-tested joint.",
            "materials_used": "110mm SS clamp, EPDM gasket",
        },
    )
    assert r_rep_sub.status_code == 200
    assert r_rep_sub.json()["status"] == "Repair Submitted"

    r_verify = client.post(
        f"/api/engineer/work-orders/{wo_id}/checkpoints/awaiting-verification",
        headers=e1_hdr,
    )
    assert r_verify.status_code == 200
    assert r_verify.json()["status"] == "Awaiting Verification"

    dash_done = client.get("/api/engineer/dashboard", headers=e1_hdr).json()
    assert dash_done["summary"]["in_progress"] == 0
    assert dash_done["summary"]["completed_awaiting_verification"] == 1

    # Authority views full field work order + uploaded photos + notifications
    auth_wo = client.get(f"/api/authority/work-orders/{wo_id}", headers=auth_hdr).json()
    assert auth_wo["status"] == "Awaiting Verification"
    assert auth_wo["identified_issue"] == "Confirmed pipeline leakage"
    assert auth_wo["repair_description"] == "Installed 110mm SS repair clamp and pressure-tested joint."
    assert auth_wo["materials_used"] == "110mm SS clamp, EPDM gasket"
    assert len(auth_wo["photos"]) == 3

    photo_resp = client.get(
        f"/api/authority/work-orders/{wo_id}/photos/{insp_photo_id}",
        headers=auth_hdr,
    )
    assert photo_resp.status_code == 200
    assert photo_resp.content == TINY_PNG

    notes = client.get("/api/authority/notifications", headers=auth_hdr).json()
    event_types = [n["event_type"] for n in notes if n["complaint_tracking_id"] == tracking_id]
    assert "WORK_ORDER_FINDINGS_SUBMITTED" in event_types
    assert "WORK_ORDER_REPAIR_SUBMITTED" in event_types


def test_raise_blocker_stores_photo_and_notifies_authority() -> None:
    auth_hdr, e1_hdr, _, wo_id, tracking_id = _setup_accepted_work_order()

    assert (
        client.post(f"/api/engineer/work-orders/{wo_id}/en-route", headers=e1_hdr).status_code
        == 200
    )

    blocker_resp = client.post(
        f"/api/engineer/work-orders/{wo_id}/blockers",
        headers=e1_hdr,
        data={
            "reason": "Valve cannot be located",
            "note": "Asphalt paved over sluice valve chamber near corner.",
        },
        files={"photo": ("paved_road.png", TINY_PNG, "image/png")},
    )
    assert blocker_resp.status_code == 201
    blk = blocker_resp.json()
    assert blk["reason"] == "Valve cannot be located"
    assert blk["photo_id"] is not None

    auth_wo = client.get(f"/api/authority/work-orders/{wo_id}", headers=auth_hdr).json()
    assert len(auth_wo["blockers"]) == 1
    assert auth_wo["blockers"][0]["blocker_id"] == blk["blocker_id"]

    eng_photo = client.get(
        f"/api/engineer/work-orders/{wo_id}/photos/{blk['photo_id']}",
        headers=e1_hdr,
    )
    assert eng_photo.status_code == 200

    notes = client.get("/api/authority/notifications", headers=auth_hdr).json()
    assert any(
        n["event_type"] == "WORK_ORDER_BLOCKER_RAISED"
        and n["complaint_tracking_id"] == tracking_id
        for n in notes
    )
