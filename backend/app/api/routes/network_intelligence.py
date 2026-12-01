"""SQLite persistence and API routes for EPANET .inp upload, hydraulic simulation, valve isolation, and complaint linkage."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from app.core.auth import require_authority
from app.core.config import settings
from app.hydraulics.inp_parser import (
    MAX_INP_BYTES,
    load_sample_network_model,
    parse_epanet_inp,
)
from app.hydraulics.solver import (
    _build_scenario_result,
    compute_complaint_network_context,
    run_network_simulation_comparison,
)
from app.schemas.network_intelligence import (
    ComplaintNetworkContextResponse,
    NetworkOverviewResponse,
    ParsedNetworkModel,
    SimulationComparisonResponse,
    SimulationRunRequest,
)
from app.storage.complaints_store import complaint_store

router = APIRouter(prefix="/network", tags=["network-intelligence"])


class InpModelStore:
    """Persist the single active uploaded EPANET .inp network model in SQLite."""

    def __init__(self, db_path: str | Path | None = None) -> None:
        self.db_path = Path(db_path or settings.database_path)

    def _connect(self) -> sqlite3.Connection:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS network_inp_models (
                model_id TEXT PRIMARY KEY,
                model_name TEXT NOT NULL,
                uploaded_by TEXT,
                uploaded_at_utc TEXT NOT NULL,
                inp_text TEXT NOT NULL,
                parsed_json TEXT NOT NULL
            )
            """
        )
        conn.commit()
        return conn

    def save_uploaded_model(self, model: ParsedNetworkModel, inp_text: str) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO network_inp_models (
                    model_id, model_name, uploaded_by, uploaded_at_utc, inp_text, parsed_json
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    model.readiness.model_id,
                    model.readiness.model_name,
                    model.readiness.uploaded_by,
                    model.readiness.uploaded_at_utc,
                    inp_text,
                    model.model_dump_json(),
                ),
            )
            conn.commit()

    def get_uploaded_model(self) -> ParsedNetworkModel | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT parsed_json FROM network_inp_models WHERE model_id = 'uploaded_active'"
            ).fetchone()
        return ParsedNetworkModel.model_validate_json(row["parsed_json"]) if row else None


inp_model_store = InpModelStore()


def _resolve_model(model_id: str | None) -> ParsedNetworkModel:
    uploaded = inp_model_store.get_uploaded_model()
    if model_id == "sample_demo":
        return load_sample_network_model()
    if model_id == "uploaded_active":
        if not uploaded:
            raise HTTPException(status_code=404, detail="No uploaded EPANET (.inp) model found.")
        return uploaded
    if model_id:
        raise HTTPException(status_code=404, detail=f"Network model '{model_id}' not found.")
    # Default: use uploaded model if one has been uploaded, otherwise sample demo model
    return uploaded if uploaded else load_sample_network_model()


def _available_summaries(uploaded: ParsedNetworkModel | None) -> list:
    sample = load_sample_network_model()
    items = []
    if uploaded:
        items.append(uploaded.readiness)
    items.append(sample.readiness)
    return items


@router.get("/model", response_model=NetworkOverviewResponse)
def get_active_network_model(
    model_id: str | None = Query(None),
) -> NetworkOverviewResponse:
    uploaded = inp_model_store.get_uploaded_model()
    model = _resolve_model(model_id)
    baseline = None
    if model.readiness.is_simulatable:
        baseline = _build_scenario_result(
            model,
            scenario_id="baseline",
            title="Normal Baseline",
            subtitle="Normal operating topology.",
            closed_valve_ids=[],
            opened_valve_ids=[],
            isolated_pipe_ids=[],
        )
    return NetworkOverviewResponse(
        active_model=model,
        baseline=baseline,
        available_models=_available_summaries(uploaded),
    )


@router.post("/inp/upload", response_model=NetworkOverviewResponse, status_code=201)
async def upload_epanet_inp(
    session: Annotated[dict, Depends(require_authority)],
    file: UploadFile = File(...),
    model_name: str | None = Form(None),
) -> NetworkOverviewResponse:
    if not file.filename or not file.filename.lower().endswith(".inp"):
        raise HTTPException(
            status_code=400,
            detail="Invalid file extension. Please upload an EPANET ASCII (.inp) file.",
        )

    raw_bytes = await file.read()
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded .inp file is empty.")
    if len(raw_bytes) > MAX_INP_BYTES:
        raise HTTPException(
            status_code=400,
            detail="Uploaded .inp file exceeds the 2 MB prototype size limit.",
        )

    try:
        text = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        text = raw_bytes.decode("latin-1", errors="replace")

    resolved_name = (
        model_name.strip()
        if model_name and model_name.strip()
        else Path(file.filename).stem
    )
    parsed = parse_epanet_inp(
        text,
        model_id="uploaded_active",
        model_name=resolved_name,
        is_sample=False,
        uploaded_by=str(session["sub"]),
    )

    if (
        parsed.readiness.junction_count == 0
        and parsed.readiness.pipe_count == 0
        and parsed.readiness.reservoir_count == 0
    ):
        raise HTTPException(
            status_code=400,
            detail="File could not be parsed as an EPANET .inp model: no [JUNCTIONS], [PIPES], or [RESERVOIRS] sections found.",
        )

    inp_model_store.save_uploaded_model(parsed, text)
    baseline = None
    if parsed.readiness.is_simulatable:
        baseline = _build_scenario_result(
            parsed,
            scenario_id="baseline",
            title="Normal Baseline",
            subtitle="Normal operating topology.",
            closed_valve_ids=[],
            opened_valve_ids=[],
            isolated_pipe_ids=[],
        )

    return NetworkOverviewResponse(
        active_model=parsed,
        baseline=baseline,
        available_models=_available_summaries(parsed),
    )


@router.post("/simulate", response_model=SimulationComparisonResponse)
def simulate_pipe_failure_and_scenarios(
    payload: SimulationRunRequest,
) -> SimulationComparisonResponse:
    model = _resolve_model(payload.model_id)
    try:
        return run_network_simulation_comparison(model, payload.suspected_pipe_id.strip())
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get(
    "/complaint-context/{tracking_id}",
    response_model=ComplaintNetworkContextResponse,
)
def get_complaint_network_context(
    tracking_id: str,
    _session: Annotated[dict, Depends(require_authority)],
    model_id: str | None = Query(None),
) -> ComplaintNetworkContextResponse:
    complaint = complaint_store.get_by_tracking_id(tracking_id)
    if not complaint:
        raise HTTPException(
            status_code=404,
            detail=f"Complaint '{tracking_id.strip()}' not found.",
        )
    model = _resolve_model(model_id)
    return compute_complaint_network_context(complaint, model)
