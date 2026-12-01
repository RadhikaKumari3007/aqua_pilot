"""Tests for Engineer login, scoping permissions, Accept/Decline transitions, notifications, and reassignment."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.storage.complaints_store import DEFAULT_ENGINEER_PASSWORD, complaint_store

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "eng_accept_test.db"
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


def test_engineer_permissions_accept_and_authority_notification() -> None:
    auth_hdr = _auth_headers()

    # Register two engineers
    e1 = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "A. Deshmukh",
            "contact_number": "9900011122",
            "specialisation": "Pipeline Repair",
            "working_zone": "Central Zone",
        },
    ).json()
    e2 = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "B. Rao",
            "contact_number": "9900033344",
            "specialisation": "Valve Operations",
            "working_zone": "South Zone",
        },
    ).json()

    # Submit complaint and assign to e1
    comp = client.post(
        "/api/complaints",
        data={
            "issue_type": "Water pipeline leakage",
            "location_text": "2nd Main, Kuvempunagar",
            "description": "Valve pit overflowing.",
        },
    ).json()
    assign = client.post(
        f"/api/authority/complaints/{comp['tracking_id']}/assign",
        headers=auth_hdr,
        json={
            "engineer_id": e1["engineer_id"],
            "priority": "High",
            "instructions": "Verify valve pit.",
            "deadline_utc": "2026-12-03T10:00",
        },
    ).json()
    wo_id = assign["work_order"]["work_order_id"]

    # Engineer 1 logs in
    e1_login = client.post(
        "/api/engineer/login",
        json={"engineer_id": e1["engineer_id"], "password": DEFAULT_ENGINEER_PASSWORD},
    )
    assert e1_login.status_code == 200
    e1_hdr = {"Authorization": f"Bearer {e1_login.json()['access_token']}"}

    # Engineer cannot call authority endpoints
    assert client.get("/api/authority/complaints", headers=e1_hdr).status_code == 403

    # Engineer 2 logs in and cannot see or accept e1's work order
    e2_login = client.post(
        "/api/engineer/login",
        json={"engineer_id": e2["engineer_id"], "password": DEFAULT_ENGINEER_PASSWORD},
    )
    e2_hdr = {"Authorization": f"Bearer {e2_login.json()['access_token']}"}
    assert client.get("/api/engineer/dashboard", headers=e2_hdr).json()["summary"]["total_assigned"] == 0
    assert client.post(f"/api/engineer/work-orders/{wo_id}/accept", headers=e2_hdr).status_code == 403

    # Engineer 1 accepts work order
    acc = client.post(f"/api/engineer/work-orders/{wo_id}/accept", headers=e1_hdr)
    assert acc.status_code == 200
    assert acc.json()["status"] == "Accepted"
    assert acc.json()["accepted_at_utc"] is not None

    # Cannot decline after already Accepted
    bad_dec = client.post(
        f"/api/engineer/work-orders/{wo_id}/decline",
        headers=e1_hdr,
        json={"reason": "unavailable"},
    )
    assert bad_dec.status_code == 409

    # Authority sees acceptance notification & updated status
    auth_list = client.get("/api/authority/complaints", headers=auth_hdr).json()
    assert len(auth_list["notifications"]) == 1
    assert auth_list["notifications"][0]["event_type"] == "WORK_ORDER_ACCEPTED"
    assert auth_list["complaints"][0]["work_order_status"] == "Accepted"


def test_engineer_decline_triggers_notification_and_allows_reassignment() -> None:
    auth_hdr = _auth_headers()
    e1 = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "C. Nair",
            "contact_number": "9911223344",
            "specialisation": "Leakage Inspection",
            "working_zone": "North Zone",
        },
    ).json()
    e2 = client.post(
        "/api/authority/engineers",
        headers=auth_hdr,
        json={
            "full_name": "D. Sharma",
            "contact_number": "9955667788",
            "specialisation": "Pipeline Repair",
            "working_zone": "North Zone",
        },
    ).json()

    comp = client.post(
        "/api/complaints",
        data={
            "issue_type": "Suspected pipe burst",
            "location_text": "Ring Road Junction",
            "description": "Water bubbling through asphalt.",
        },
    ).json()
    tid = comp["tracking_id"]

    assign1 = client.post(
        f"/api/authority/complaints/{tid}/assign",
        headers=auth_hdr,
        json={
            "engineer_id": e1["engineer_id"],
            "priority": "Critical",
            "instructions": "Initial inspection.",
            "deadline_utc": "2026-12-03T12:00",
        },
    ).json()
    wo1_id = assign1["work_order"]["work_order_id"]

    e1_token = client.post(
        "/api/engineer/login",
        json={"engineer_id": e1["engineer_id"], "password": DEFAULT_ENGINEER_PASSWORD},
    ).json()["access_token"]
    e1_hdr = {"Authorization": f"Bearer {e1_token}"}

    # Decline with reason
    dec = client.post(
        f"/api/engineer/work-orders/{wo1_id}/decline",
        headers=e1_hdr,
        json={
            "reason": "insufficient equipment",
            "explanation": "Excavation crew required for main line.",
        },
    )
    assert dec.status_code == 200
    assert dec.json()["status"] == "Declined"
    assert dec.json()["decline_reason"] == "insufficient equipment"

    # Authority sees notification, Declined work order status, and can reassign to e2
    auth_data = client.get("/api/authority/complaints", headers=auth_hdr).json()
    assert auth_data["notifications"][0]["event_type"] == "WORK_ORDER_DECLINED"
    assert auth_data["complaints"][0]["work_order_status"] == "Declined"
    assert auth_data["complaints"][0]["status"] == "Under Review"

    assign2 = client.post(
        f"/api/authority/complaints/{tid}/assign",
        headers=auth_hdr,
        json={
            "engineer_id": e2["engineer_id"],
            "priority": "Critical",
            "instructions": "Dispatch with excavation unit.",
            "deadline_utc": "2026-12-03T15:00",
        },
    )
    assert assign2.status_code == 201
    wo2 = assign2.json()["work_order"]
    assert wo2["work_order_id"] != wo1_id
    assert wo2["status"] == "Pending Acceptance"
    assert assign2.json()["complaint"]["status"] == "Assigned"
