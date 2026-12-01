"""Tests for the Public Citizen Complaint Portal API endpoints."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.storage.complaints_store import complaint_store

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_complaints_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "complaints_test.db"
    up_dir = tmp_path / "uploads"
    monkeypatch.setattr(settings, "database_path", str(db_path))
    monkeypatch.setattr(settings, "upload_dir", str(up_dir))
    complaint_store.db_path = db_path


def test_submit_and_track_complaint_with_photo() -> None:
    resp = client.post(
        "/api/complaints",
        data={
            "issue_type": "Water pipeline leakage",
            "location_text": "Near 4th Cross, Gokulam",
            "description": "Continuous water leak along curb.",
            "contact_number": "9876543210",
            "latitude": "12.3123",
            "longitude": "76.6234",
        },
        files={"photo": ("leak.png", b"\x89PNG\r\n\x1a\nfakepng", "image/png")},
    )
    assert resp.status_code == 201
    created = resp.json()
    tid = created["tracking_id"]
    assert tid.startswith("AQP-")
    assert created["status"] == "Submitted"
    assert created["has_photo"] is True

    track_resp = client.get(f"/api/complaints/{tid}")
    assert track_resp.status_code == 200
    assert track_resp.json()["location_text"] == "Near 4th Cross, Gokulam"

    photo_resp = client.get(f"/api/complaints/{tid}/photo")
    assert photo_resp.status_code == 200


def test_track_unknown_complaint_returns_404() -> None:
    resp = client.get("/api/complaints/AQP-NOTFOUND")
    assert resp.status_code == 404
