"""Tests for Engineer Management, Work Order Assignment, Duplicate Protection, and Citizen Sync."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.storage.complaints_store import complaint_store

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "wo_test.db"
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


def test_engineer_crud_and_availability() -> None:
    # Restricted without auth
    assert client.post("/api/authority/engineers", json={}).status_code == 401

    headers = _auth_headers()

    # Register engineer
    create_resp = client.post(
        "/api/authority/engineers",
        headers=headers,
        json={
            "full_name": "R. Deshmukh",
            "contact_number": "9845011223",
            "specialisation": "Pipeline Repair",
            "working_zone": "Central Zone",
            "availability": "Available",
        },
    )
    assert create_resp.status_code == 201
    eng = create_resp.json()
    assert eng["engineer_id"] == "ENG-0001"
    assert eng["active_workload"] == 0
    assert eng["is_active"] is True

    # Edit engineer & deactivate
    upd_resp = client.patch(
        "/api/authority/engineers/ENG-0001",
        headers=headers,
        json={"working_zone": "North Zone", "is_active": False},
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["working_zone"] == "North Zone"
    assert upd_resp.json()["is_active"] is False
    assert upd_resp.json()["availability"] == "Inactive"

    # Reactivate
    act_resp = client.patch(
        "/api/authority/engineers/ENG-0001",
        headers=headers,
        json={"is_active": True},
    )
    assert act_resp.status_code == 200
    assert act_resp.json()["is_active"] is True
    assert act_resp.json()["availability"] == "Available"


def test_work_order_assignment_prevents_duplicates_and_updates_tracking() -> None:
    headers = _auth_headers()

    # Register active engineer
    eng_resp = client.post(
        "/api/authority/engineers",
        headers=headers,
        json={
            "full_name": "M. Kavitha",
            "contact_number": "9880022334",
            "specialisation": "Valve Operations",
            "working_zone": "Hospital Corridor",
            "availability": "Available",
        },
    )
    assert eng_resp.status_code == 201
    eng_id = eng_resp.json()["engineer_id"]

    # Submit citizen complaint
    comp_resp = client.post(
        "/api/complaints",
        data={
            "issue_type": "Water pipeline leakage",
            "location_text": "1st Main, Jayalakshmipuram",
            "description": "Heavy leak near junction box.",
        },
    )
    assert comp_resp.status_code == 201
    tid = comp_resp.json()["tracking_id"]

    # Assign work order
    assign_resp = client.post(
        f"/api/authority/complaints/{tid}/assign",
        headers=headers,
        json={
            "engineer_id": eng_id,
            "priority": "High",
            "instructions": "Inspect isolation valve and clamp leak.",
            "deadline_utc": "2026-12-02T14:00",
        },
    )
    assert assign_resp.status_code == 201
    body = assign_resp.json()
    wo = body["work_order"]
    assert wo["work_order_id"].startswith("WO-")
    assert wo["status"] == "Pending Acceptance"
    assert wo["complaint_tracking_id"] == tid
    assert wo["engineer_id"] == eng_id
    assert body["complaint"]["status"] == "Assigned"
    assert body["complaint"]["work_order_id"] == wo["work_order_id"]
    assert body["engineer"]["active_workload"] == 1
    assert body["engineer"]["availability"] == "Assigned"

    # Prevent duplicate assignment on repeated click
    dup_resp = client.post(
        f"/api/authority/complaints/{tid}/assign",
        headers=headers,
        json={
            "engineer_id": eng_id,
            "priority": "High",
            "instructions": "Duplicate attempt.",
            "deadline_utc": "2026-12-02T14:00",
        },
    )
    assert dup_resp.status_code == 409

    # Citizen tracking reflects Assigned status & work order ID
    track_resp = client.get(f"/api/complaints/{tid}")
    assert track_resp.status_code == 200
    assert track_resp.json()["status"] == "Assigned"
    assert track_resp.json()["work_order_id"] == wo["work_order_id"]

    # Work order detail endpoint works
    wo_resp = client.get(f"/api/authority/work-orders/{wo['work_order_id']}", headers=headers)
    assert wo_resp.status_code == 200
    assert wo_resp.json()["instructions"] == "Inspect isolation valve and clamp leak."
