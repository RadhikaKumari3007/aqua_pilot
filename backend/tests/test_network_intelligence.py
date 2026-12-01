"""Tests for EPANET .inp upload, steady-state hydraulic solver, valve isolation, and complaint linkage."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.routes.network_intelligence import inp_model_store
from app.core.config import settings
from app.main import app
from app.storage.complaints_store import complaint_store

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "net_intel_test.db"
    up_dir = tmp_path / "uploads"
    monkeypatch.setattr(settings, "database_path", str(db_path))
    monkeypatch.setattr(settings, "upload_dir", str(up_dir))
    complaint_store.db_path = db_path
    inp_model_store.db_path = db_path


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


def test_sample_network_baseline_and_hospital_bypass_simulation() -> None:
    ov = client.get("/api/network/model")
    assert ov.status_code == 200
    body = ov.json()
    assert body["active_model"]["readiness"]["is_sample"] is True
    assert body["active_model"]["readiness"]["is_simulatable"] is True
    assert body["active_model"]["readiness"]["facility_count"] == 2
    assert body["baseline"]["converged"] is True
    assert body["baseline"]["supply_availability_pct"] == 100.0

    # Simulate failure on P-107 (Hospital Feeder)
    sim = client.post("/api/network/simulate", json={"suspected_pipe_id": "P-107"})
    assert sim.status_code == 200
    res = sim.json()

    # Scenario A: Do Nothing -> real simulated leak + pressure drop
    scen_a = res["scenario_a_do_nothing"]
    assert scen_a["converged"] is True
    assert scen_a["estimated_leak_loss_lps"] > 5.0
    assert scen_a["min_pressure_m"] < res["baseline"]["min_pressure_m"]

    # Scenario B: Isolate P-107 -> closes V-104 & V-107, cuts leak to 0, but hospital J-106 loses supply
    scen_b = res["scenario_b_isolate_section"]
    assert scen_b["feasible"] is True
    assert set(scen_b["closed_valve_ids"]) == {"V-104", "V-107"}
    assert scen_b["estimated_leak_loss_lps"] == 0.0
    assert "J-106" in scen_b["unserved_junction_ids"]
    hosp_b = [f for f in scen_b["facility_impacts"] if f["node_id"] == "J-106"][0]
    assert hosp_b["supplied"] is False
    assert hosp_b["compliant"] is False

    # Scenario C: Alternative Route -> opens V-BYPASS-1 while keeping V-104 & V-107 closed -> Hospital restored!
    scen_c = res["scenario_c_alternative_route"]
    assert scen_c["feasible"] is True
    assert scen_c["opened_valve_ids"] == ["V-BYPASS-1"]
    assert "J-106" not in scen_c["unserved_junction_ids"]
    hosp_c = [f for f in scen_c["facility_impacts"] if f["node_id"] == "J-106"][0]
    assert hosp_c["supplied"] is True
    assert hosp_c["compliant"] is True
    assert res["recommended_scenario_id"] == "scenario_c"


def test_dead_end_pipe_has_no_feasible_alternative_route() -> None:
    sim = client.post("/api/network/simulate", json={"suspected_pipe_id": "P-108"})
    assert sim.status_code == 200
    res = sim.json()

    assert res["scenario_b_isolate_section"]["feasible"] is True
    assert "V-105" in res["scenario_b_isolate_section"]["closed_valve_ids"]
    assert "J-108" in res["scenario_b_isolate_section"]["unserved_junction_ids"]

    assert res["scenario_c_alternative_route"]["feasible"] is False
    assert "no feasible alternative supply path" in res["scenario_c_alternative_route"]["unfeasible_reason"].lower()
    assert res["recommended_scenario_id"] == "scenario_b"


def test_epanet_inp_upload_validation_and_authorisation() -> None:
    sample_inp = (
        "[TITLE]\nCustom Small District\n"
        "[RESERVOIRS]\nSRC1 50.0\n"
        "[JUNCTIONS]\nJ1 10.0 4.0\nJ2 10.0 4.0\n"
        "[PIPES]\nP1 SRC1 J1 200 200 120 0 Open\n"
        "P2 J1 J2 200 150 110 0 Open\n"
        "[OPTIONS]\nUnits LPS\n[END]\n"
    )

    # Unauthorised upload blocked
    no_auth = client.post(
        "/api/network/inp/upload",
        files={"file": ("net.inp", sample_inp.encode("utf-8"), "text/plain")},
    )
    assert no_auth.status_code == 401

    auth_hdr = _auth_headers()

    # Invalid extension rejected
    bad_ext = client.post(
        "/api/network/inp/upload",
        headers=auth_hdr,
        files={"file": ("net.txt", sample_inp.encode("utf-8"), "text/plain")},
    )
    assert bad_ext.status_code == 400

    # Upload valid .inp missing coordinates -> flags missing coordinates honestly, still simulates hydraulics
    ok_up = client.post(
        "/api/network/inp/upload",
        headers=auth_hdr,
        files={"file": ("small.inp", sample_inp.encode("utf-8"), "text/plain")},
        data={"model_name": "Uploaded District Model"},
    )
    assert ok_up.status_code == 201
    up_body = ok_up.json()
    assert up_body["active_model"]["readiness"]["model_id"] == "uploaded_active"
    assert up_body["active_model"]["readiness"]["coordinate_system_hint"] == "missing"
    assert any("COORDINATES" in m for m in up_body["active_model"]["readiness"]["missing_fields"])
    assert up_body["baseline"]["converged"] is True

    # Simulate uploaded pipe P2 cleanly
    sim = client.post(
        "/api/network/simulate",
        json={"suspected_pipe_id": "P2", "model_id": "uploaded_active"},
    )
    assert sim.status_code == 200
    assert sim.json()["scenario_a_do_nothing"]["estimated_leak_loss_lps"] > 0.0

    # Incomplete .inp missing pipe diameters rejected from simulation safely (409)
    incomplete_inp = (
        "[RESERVOIRS]\nSRC1 50\n"
        "[JUNCTIONS]\nJ1 10 2\n"
        "[PIPES]\nP_BAD SRC1 J1\n[END]\n"
    )
    inc_up = client.post(
        "/api/network/inp/upload",
        headers=auth_hdr,
        files={"file": ("incomplete.inp", incomplete_inp.encode("utf-8"), "text/plain")},
    )
    assert inc_up.status_code == 201
    assert inc_up.json()["active_model"]["readiness"]["is_simulatable"] is False

    bad_sim = client.post("/api/network/simulate", json={"suspected_pipe_id": "P_BAD"})
    assert bad_sim.status_code == 409


def test_complaint_network_spatial_context() -> None:
    auth_hdr = _auth_headers()

    comp_gps = client.post(
        "/api/complaints",
        data={
            "issue_type": "Water pipeline leakage",
            "location_text": "Near Hospital Road",
            "description": "Surface puddle near curb.",
            "latitude": "12.3082",
            "longitude": "76.6500",
        },
    ).json()

    comp_no_gps = client.post(
        "/api/complaints",
        data={
            "issue_type": "Low water supply",
            "location_text": "Unknown street",
            "description": "Low flow.",
        },
    ).json()

    # Unauthenticated blocked
    assert (
        client.get(f"/api/network/complaint-context/{comp_gps['tracking_id']}").status_code
        == 401
    )

    ctx = client.get(
        f"/api/network/complaint-context/{comp_gps['tracking_id']}?model_id=sample_demo",
        headers=auth_hdr,
    )
    assert ctx.status_code == 200
    c_body = ctx.json()
    assert c_body["coordinate_match_status"] == "matched"
    assert len(c_body["candidate_assets"]) > 0
    assert c_body["candidate_assets"][0]["asset_id"] == "P-107"
    assert "not assume" in c_body["advisory_notice"].lower()
    assert "confirmed burst" in c_body["advisory_notice"].lower()

    ctx_no_gps = client.get(
        f"/api/network/complaint-context/{comp_no_gps['tracking_id']}?model_id=sample_demo",
        headers=auth_hdr,
    )
    assert ctx_no_gps.status_code == 200
    assert ctx_no_gps.json()["coordinate_match_status"] == "no_complaint_gps"
