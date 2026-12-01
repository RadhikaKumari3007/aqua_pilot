"""Tests for the AquaPilot backend health-check endpoint and API configuration."""

from datetime import datetime

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint_returns_ok() -> None:
    """Verify GET /api/health returns 200 OK and accurate Milestone 1 fields."""
    response = client.get("/api/health")

    assert response.status_code == 200
    payload = response.json()

    assert payload["status"] == "ok"
    assert payload["service"] == "aquapilot-backend"
    assert payload["version"] == "0.1.0"
    assert payload["environment"] == "development"
    assert payload["simulation_engine_ready"] is False

    parsed_time = datetime.fromisoformat(payload["timestamp_utc"])
    assert parsed_time.tzinfo is not None


def test_health_endpoint_allows_frontend_cors_origin() -> None:
    """Verify CORS headers permit the local Vite frontend origin."""
    response = client.get(
        "/api/health",
        headers={"Origin": "http://127.0.0.1:5173"},
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"
