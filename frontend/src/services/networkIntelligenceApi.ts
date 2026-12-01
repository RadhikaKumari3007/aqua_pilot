import { API_BASE_URL } from "@/config/env";
import { authorityApi } from "@/services/authorityApi";

export type LinkStatus = "Open" | "Closed" | "Isolated" | "Failed";

export interface HydraulicJunction {
  id: string;
  label: string;
  elevation_m: number | null;
  demand_lps: number | null;
  x: number | null;
  y: number | null;
  is_valve_chamber: boolean;
  has_missing_attributes: string[];
}

export interface HydraulicReservoir {
  id: string;
  label: string;
  source_type: "reservoir" | "tank";
  head_m: number | null;
  x: number | null;
  y: number | null;
}

export interface HydraulicPipe {
  id: string;
  start_node: string;
  end_node: string;
  length_m: number | null;
  diameter_mm: number | null;
  roughness: number | null;
  status: "Open" | "Closed";
  has_missing_attributes: string[];
}

export interface HydraulicValve {
  id: string;
  start_node: string;
  end_node: string;
  diameter_mm: number | null;
  valve_type: string;
  setting: number | null;
  status: "Open" | "Closed";
  is_bypass: boolean;
}

export interface CriticalFacilityAsset {
  id: string;
  name: string;
  node_id: string;
  category: string;
  min_pressure_m: number;
}

export interface NetworkReadinessSummary {
  model_id: string;
  model_name: string;
  is_sample: boolean;
  uploaded_at_utc: string;
  uploaded_by: string | null;
  flow_units: string;
  headloss_formula: string;
  coordinate_system_hint: "wgs84" | "planar" | "missing";
  junction_count: number;
  pipe_count: number;
  valve_count: number;
  reservoir_count: number;
  pump_count: number;
  facility_count: number;
  simulation_engine: string;
  wntr_available: boolean;
  is_simulatable: boolean;
  connected_components: number;
  disconnected_junctions: string[];
  missing_fields: string[];
  warnings: string[];
}

export interface ParsedNetworkModel {
  readiness: NetworkReadinessSummary;
  reservoirs: HydraulicReservoir[];
  junctions: HydraulicJunction[];
  pipes: HydraulicPipe[];
  valves: HydraulicValve[];
  facilities: CriticalFacilityAsset[];
}

export interface NodeSimulationResult {
  node_id: string;
  node_type: "junction" | "reservoir" | "tank";
  head_m: number | null;
  pressure_m: number | null;
  demand_lps: number;
  delivered_demand_lps: number;
  pressure_delta_m: number | null;
  supplied: boolean;
  status: "Normal" | "Low Pressure" | "Critical" | "Unserved" | "Source";
}

export interface PipeSimulationResult {
  pipe_id: string;
  flow_lps: number | null;
  velocity_mps: number | null;
  headloss_m: number | null;
  flow_delta_lps: number | null;
  effective_status: LinkStatus;
}

export interface FacilityImpactResult {
  facility_id: string;
  facility_name: string;
  node_id: string;
  min_required_pressure_m: number;
  simulated_pressure_m: number | null;
  supplied: boolean;
  compliant: boolean;
  status_label: string;
}

export interface ScenarioResult {
  scenario_id: "baseline" | "scenario_a" | "scenario_b" | "scenario_c";
  title: string;
  subtitle: string;
  provenance: "simulated";
  feasible: boolean;
  unfeasible_reason: string | null;
  converged: boolean;
  closed_valve_ids: string[];
  opened_valve_ids: string[];
  isolated_pipe_ids: string[];
  affected_junction_ids: string[];
  unserved_junction_ids: string[];
  low_pressure_junction_ids: string[];
  total_demand_lps: number;
  delivered_demand_lps: number;
  supply_availability_pct: number;
  estimated_leak_loss_lps: number;
  min_pressure_m: number | null;
  avg_pressure_m: number | null;
  max_flow_change_lps: number | null;
  node_results: NodeSimulationResult[];
  pipe_results: PipeSimulationResult[];
  facility_impacts: FacilityImpactResult[];
  warnings: string[];
}

export interface SimulationComparisonResponse {
  model_id: string;
  model_name: string;
  is_sample: boolean;
  suspected_pipe_id: string;
  simulation_engine: string;
  provenance_notice: string;
  baseline: ScenarioResult;
  scenario_a_do_nothing: ScenarioResult;
  scenario_b_isolate_section: ScenarioResult;
  scenario_c_alternative_route: ScenarioResult;
  recommended_scenario_id: "scenario_a" | "scenario_b" | "scenario_c" | null;
  recommended_scenario_title: string | null;
  recommendation_reason: string;
  potentially_affected_areas: string[];
  pressure_flow_observations: string[];
  limitations_and_warnings: string[];
}

export interface CandidateAssetMatch {
  asset_id: string;
  asset_kind: "pipe" | "junction" | "valve" | "reservoir";
  distance_m: number;
  note: string;
}

export interface ComplaintNetworkContextResponse {
  tracking_id: string;
  issue_type: string;
  location_text: string;
  complaint_latitude: number | null;
  complaint_longitude: number | null;
  model_id: string;
  coordinate_match_status:
    | "matched"
    | "no_complaint_gps"
    | "incompatible_crs"
    | "no_network_coordinates";
  advisory_notice: string;
  candidate_assets: CandidateAssetMatch[];
}

export interface NetworkOverviewResponse {
  active_model: ParsedNetworkModel;
  baseline: ScenarioResult | null;
  available_models: NetworkReadinessSummary[];
}

async function readDetail(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: string };
    if (body?.detail) return body.detail;
  } catch {
    // ignore
  }
  return fallback;
}

export const networkIntelligenceApi = {
  async getModel(modelId?: string): Promise<NetworkOverviewResponse> {
    const qs = modelId ? `?model_id=${encodeURIComponent(modelId)}` : "";
    const res = await fetch(`${API_BASE_URL}/api/network/model${qs}`);
    if (!res.ok) {
      throw new Error(await readDetail(res, `Failed to load network model (HTTP ${res.status}).`));
    }
    return (await res.json()) as NetworkOverviewResponse;
  },

  async uploadInpFile(
    token: string,
    file: File,
    modelName?: string,
  ): Promise<NetworkOverviewResponse> {
    const form = new FormData();
    form.append("file", file);
    if (modelName?.trim()) form.append("model_name", modelName.trim());

    const res = await fetch(`${API_BASE_URL}/api/network/inp/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (res.status === 401) {
      authorityApi.clearSession();
      throw new Error("UNAUTHORIZED");
    }
    if (!res.ok) {
      throw new Error(await readDetail(res, `EPANET .inp upload failed (HTTP ${res.status}).`));
    }
    return (await res.json()) as NetworkOverviewResponse;
  },

  async simulatePipeFailure(
    suspectedPipeId: string,
    modelId?: string,
  ): Promise<SimulationComparisonResponse> {
    const res = await fetch(`${API_BASE_URL}/api/network/simulate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        suspected_pipe_id: suspectedPipeId,
        model_id: modelId || undefined,
      }),
    });
    if (!res.ok) {
      throw new Error(await readDetail(res, `Hydraulic simulation failed (HTTP ${res.status}).`));
    }
    return (await res.json()) as SimulationComparisonResponse;
  },

  async getComplaintContext(
    token: string,
    trackingId: string,
    modelId?: string,
  ): Promise<ComplaintNetworkContextResponse> {
    const qs = modelId ? `?model_id=${encodeURIComponent(modelId)}` : "";
    const res = await fetch(
      `${API_BASE_URL}/api/network/complaint-context/${encodeURIComponent(trackingId)}${qs}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (res.status === 401) {
      authorityApi.clearSession();
      throw new Error("UNAUTHORIZED");
    }
    if (!res.ok) {
      throw new Error(await readDetail(res, `Failed to load complaint location (HTTP ${res.status}).`));
    }
    return (await res.json()) as ComplaintNetworkContextResponse;
  },
};
