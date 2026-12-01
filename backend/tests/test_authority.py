"""Tests for Municipal Authority authentication, complaint updates, and citizen sync."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.storage.complaints_store import complaint_store

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_authority_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "authority_test.db"
    up_dir = tmp_path / "uploads"
    monkeypatch.setattr(settings, "database_path", str(db_path))
    monkeypatch.setattr(settings, "upload_dir", str(up_dir))
    complaint_store.db_path = db_path


def test_authority_routes_require_authentication() -> None:
    resp = client.get("/api/authority/complaints")
    assert resp.status_code == 401

    patch_resp = client.patch(
        "/api/authority/complaints/AQP-123456",
        json={"priority": "High"},
    )
    assert patch_resp.status_code == 401


def test_authority_login_priority_update_and_citizen_tracking_sync() -> None:
    # 1. Citizen submits a complaint
    submit_resp = client.post(
        "/api/complaints",
        data={
            "issue_type": "Suspected pipe burst",
            "location_text": "Main Road near Central Bus Stand",
            "description": "Heavy water gushing out onto the road.",
        },
    )
    assert submit_resp.status_code == 201
    tid = submit_resp.json()["tracking_id"]
    assert submit_resp.json()["recommended_priority"] == "Critical"
    assert submit_resp.json()["priority"] is None

    # 2. Invalid authority login fails cleanly
    bad_login = client.post(
        "/api/authority/login",
        json={"username": "authority", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    # 3. Valid authority login succeeds
    login_resp = client.post(
        "/api/authority/login",
        json={
            "username": settings.authority_username,
            "password": settings.authority_password,
        },
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 4. Authority lists dashboard counts and complaints
    list_resp = client.get("/api/authority/complaints", headers=headers)
    assert list_resp.status_code == 200
    data = list_resp.json()
    assert data["summary"]["total_complaints"] == 1
    assert data["summary"]["newly_submitted"] == 1
    assert data["engineer_records_available"] is False

    # 5. Authority changes priority and marks Under Review
    upd_resp = client.patch(
        f"/api/authority/complaints/{tid}",
        headers=headers,
        json={"priority": "High", "status": "Under Review"},
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["priority"] == "High"
    assert upd_resp.json()["status"] == "Under Review"

    # 6. Citizen /track endpoint reflects authority update immediately
    track_resp = client.get(f"/api/complaints/{tid}")
    assert track_resp.status_code == 200
    assert track_resp.json()["status"] == "Under Review"
    assert track_resp.json()["priority"] == "High"
