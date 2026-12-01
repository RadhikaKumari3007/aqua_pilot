"""Pydantic schemas for EPANET .inp ingestion, hydraulic simulation, valve isolation, and complaint linkage."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

LinkStatus = Literal["Open", "Closed", "Isolated", "Failed"]
DataQualityTag = Literal["observed", "simulated", "estimated", "missing"]


class HydraulicJunction(BaseModel):
    id: str
    label: str
    elevation_m: float | None = None
    demand_lps: float | None = None
    x: float | None = None
    y: float | None = None
    is_valve_chamber: bool = False
    has_missing_attributes: list[str] = Field(default_factory=list)


class HydraulicReservoir(BaseModel):
    id: str
    label: str
    source_type: Literal["reservoir", "tank"] = "reservoir"
    head_m: float | None = None
    x: float | None = None
    y: float | None = None


class HydraulicPipe(BaseModel):
    id: str
    start_node: str
    end_node: str
    length_m: float | None = None
    diameter_mm: float | None = None
    roughness: float | None = None
    status: Literal["Open", "Closed"] = "Open"
    has_missing_attributes: list[str] = Field(default_factory=list)


class HydraulicValve(BaseModel):
    id: str
    start_node: str
    end_node: str
    diameter_mm: float | None = None
    valve_type: str = "TCV"
    setting: float | None = None
    status: Literal["Open", "Closed"] = "Open"
    is_bypass: bool = False


class CriticalFacilityAsset(BaseModel):
    id: str
    name: str
    node_id: str
    category: str = "Critical Facility"
    min_pressure_m: float = 15.0


class NetworkReadinessSummary(BaseModel):
    model_id: str
    model_name: str
    is_sample: bool
    uploaded_at_utc: str
    uploaded_by: str | None = None
    flow_units: str = "LPS"
    headloss_formula: str = "H-W"
    coordinate_system_hint: Literal["wgs84", "planar", "missing"] = "missing"
    junction_count: int
    pipe_count: int
    valve_count: int
    reservoir_count: int
    pump_count: int
    facility_count: int
    simulation_engine: str
    wntr_available: bool = False
    is_simulatable: bool
    connected_components: int
    disconnected_junctions: list[str] = Field(default_factory=list)
    missing_fields: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class ParsedNetworkModel(BaseModel):
    readiness: NetworkReadinessSummary
    reservoirs: list[HydraulicReservoir] = Field(default_factory=list)
    junctions: list[HydraulicJunction] = Field(default_factory=list)
    pipes: list[HydraulicPipe] = Field(default_factory=list)
    valves: list[HydraulicValve] = Field(default_factory=list)
    facilities: list[CriticalFacilityAsset] = Field(default_factory=list)


class NodeSimulationResult(BaseModel):
    node_id: str
    node_type: Literal["junction", "reservoir", "tank"]
    head_m: float | None = None
    pressure_m: float | None = None
    demand_lps: float = 0.0
    delivered_demand_lps: float = 0.0
    pressure_delta_m: float | None = None
    supplied: bool = True
    status: Literal["Normal", "Low Pressure", "Critical", "Unserved", "Source"] = "Normal"


class PipeSimulationResult(BaseModel):
    pipe_id: str
    flow_lps: float | None = None
    velocity_mps: float | None = None
    headloss_m: float | None = None
    flow_delta_lps: float | None = None
    effective_status: LinkStatus = "Open"


class FacilityImpactResult(BaseModel):
    facility_id: str
    facility_name: str
    node_id: str
    min_required_pressure_m: float
    simulated_pressure_m: float | None = None
    supplied: bool = True
    compliant: bool = True
    status_label: str = "Normal"


class ScenarioResult(BaseModel):
    scenario_id: Literal["baseline", "scenario_a", "scenario_b", "scenario_c"]
    title: str
    subtitle: str
    provenance: Literal["simulated"] = "simulated"
    feasible: bool = True
    unfeasible_reason: str | None = None
    converged: bool = True
    closed_valve_ids: list[str] = Field(default_factory=list)
    opened_valve_ids: list[str] = Field(default_factory=list)
    isolated_pipe_ids: list[str] = Field(default_factory=list)
    affected_junction_ids: list[str] = Field(default_factory=list)
    unserved_junction_ids: list[str] = Field(default_factory=list)
    low_pressure_junction_ids: list[str] = Field(default_factory=list)
    total_demand_lps: float = 0.0
    delivered_demand_lps: float = 0.0
    supply_availability_pct: float = 100.0
    estimated_leak_loss_lps: float = 0.0
    min_pressure_m: float | None = None
    avg_pressure_m: float | None = None
    max_flow_change_lps: float | None = None
    node_results: list[NodeSimulationResult] = Field(default_factory=list)
    pipe_results: list[PipeSimulationResult] = Field(default_factory=list)
    facility_impacts: list[FacilityImpactResult] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class SimulationComparisonResponse(BaseModel):
    model_id: str
    model_name: str
    is_sample: bool
    suspected_pipe_id: str
    simulation_engine: str
    provenance_notice: str
    baseline: ScenarioResult
    scenario_a_do_nothing: ScenarioResult
    scenario_b_isolate_section: ScenarioResult
    scenario_c_alternative_route: ScenarioResult
    recommended_scenario_id: Literal["scenario_a", "scenario_b", "scenario_c"] | None = None
    recommended_scenario_title: str | None = None
    recommendation_reason: str
    potentially_affected_areas: list[str] = Field(default_factory=list)
    pressure_flow_observations: list[str] = Field(default_factory=list)
    limitations_and_warnings: list[str] = Field(default_factory=list)


class SimulationRunRequest(BaseModel):
    suspected_pipe_id: str
    model_id: str | None = None


class CandidateAssetMatch(BaseModel):
    asset_id: str
    asset_kind: Literal["pipe", "junction", "valve", "reservoir"]
    distance_m: float
    note: str


class ComplaintNetworkContextResponse(BaseModel):
    tracking_id: str
    issue_type: str
    location_text: str
    complaint_latitude: float | None = None
    complaint_longitude: float | None = None
    model_id: str
    coordinate_match_status: Literal[
        "matched",
        "no_complaint_gps",
        "incompatible_crs",
        "no_network_coordinates",
    ]
    advisory_notice: str
    candidate_assets: list[CandidateAssetMatch] = Field(default_factory=list)


class NetworkOverviewResponse(BaseModel):
    active_model: ParsedNetworkModel
    baseline: ScenarioResult | None = None
    available_models: list[NetworkReadinessSummary] = Field(default_factory=list)
