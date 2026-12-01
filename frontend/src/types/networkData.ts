export type FieldStatus =
  | "Available"
  | "Missing"
  | "Inferred"
  | "Needs verification"
  | "Invalid";

export type ConnectionStatus =
  | "confirmed"
  | "inferred"
  | "ambiguous"
  | "unconnected";

export type AssetRole =
  | "pipeline"
  | "junction"
  | "valve"
  | "pump"
  | "reservoir"
  | "tank"
  | "unknown";

export interface LayerSummary {
  layer_name: string;
  source_file: string;
  format: string;
  geometry_types: string[];
  attribute_columns: string[];
  feature_count: number;
  valid_geometry_count: number;
  invalid_geometry_count: number;
  empty_geometry_count: number;
  crs_raw: string | null;
  crs_epsg: string | null;
  crs_status: "known" | "missing" | "unknown";
  crs_units: string | null;
  inferred_role: AssetRole;
  warnings: string[];
}

export interface FileProcessResult {
  file_name: string;
  format: string;
  size_bytes: number;
  status: "processed" | "unsupported" | "error";
  message: string;
  layers_detected: string[];
}

export interface CanonicalNode {
  id: string;
  label: string;
  node_type: "junction" | "reservoir" | "tank";
  source_layer: string;
  source_id: string | null;
  lon: number | null;
  lat: number | null;
  raw_x: number | null;
  raw_y: number | null;
  elevation: number | null;
  provenance: "source" | "inferred";
  attributes: Record<string, unknown>;
}

export interface CanonicalEdge {
  id: string;
  source_id: string | null;
  id_missing: boolean;
  source_layer: string;
  start_node_id: string | null;
  end_node_id: string | null;
  connection_status: ConnectionStatus;
  start_connection_method: string;
  end_connection_method: string;
  approved: boolean;
  length_m: number | null;
  length_status:
    | "computed_metric"
    | "source_attribute"
    | "unavailable_unknown_crs";
  diameter_mm: number | null;
  material: string | null;
  roughness: number | null;
  coordinates: number[][];
  coordinate_system: "EPSG:4326" | "UNPROJECTED_LOCAL";
  attributes: Record<string, unknown>;
}

export interface CanonicalAsset {
  id: string;
  source_id: string | null;
  asset_type: "valve" | "pump";
  source_layer: string;
  lon: number | null;
  lat: number | null;
  raw_x: number | null;
  raw_y: number | null;
  status: string | null;
  diameter_mm: number | null;
  attached_edge_id: string | null;
  provenance: "source" | "inferred";
  attributes: Record<string, unknown>;
}

export interface CandidateConnectionReview {
  review_id: string;
  edge_id: string;
  endpoint: "start" | "end";
  candidate_node_ids: string[];
  selected_node_id: string | null;
  distance_m: number | null;
  status: "inferred" | "ambiguous" | "approved" | "rejected";
  explanation: string;
}

export interface ReadinessFieldItem {
  field_name: string;
  status: FieldStatus;
  detail: string;
  count_available: number;
  count_missing: number;
}

export interface NetworkReadinessReport {
  dataset_id: string;
  dataset_name: string;
  files_processed_count: number;
  files_rejected_count: number;
  layers_detected: string[];
  feature_counts_by_layer: Record<string, number>;
  pipeline_count: number;
  valve_count: number;
  pump_count: number;
  reservoir_tank_count: number;
  junction_count_source: number;
  junction_count_inferred: number;
  confirmed_connections: number;
  inferred_connections: number;
  ambiguous_connections: number;
  disconnected_pipe_ends: number;
  disconnected_components: number;
  duplicate_asset_ids: string[];
  missing_pipe_ids: number;
  missing_diameters: number;
  missing_materials: number;
  unknown_crs_layers: string[];
  invalid_geometries: number;
  fields_requiring_manual_mapping: string[];
  field_statuses: ReadinessFieldItem[];
  can_analyse_now: string[];
  additional_info_required: string[];
  limitations_notice: string;
}

export interface DatasetSummary {
  dataset_id: string;
  dataset_name: string;
  created_at_utc: string;
  spatial_tolerance_m: number;
  coordinate_system: "EPSG:4326" | "UNPROJECTED_LOCAL" | "MIXED";
  bounds_wgs84: number[] | null;
  bounds_raw: number[] | null;
  files: FileProcessResult[];
  layers: LayerSummary[];
  total_features: number;
  pipeline_count: number;
  node_count: number;
  valve_count: number;
  pump_count: number;
  warnings: string[];
}

export interface NetworkTopologyResponse {
  dataset_id: string;
  dataset_name: string;
  coordinate_system: "EPSG:4326" | "UNPROJECTED_LOCAL" | "MIXED";
  bounds_wgs84: number[] | null;
  bounds_raw: number[] | null;
  spatial_tolerance_m: number;
  nodes: CanonicalNode[];
  edges: CanonicalEdge[];
  assets: CanonicalAsset[];
  disconnected_component_count: number;
  candidate_reviews: CandidateConnectionReview[];
  warnings: string[];
}

export interface UploadDatasetResponse {
  summary: DatasetSummary;
  readiness: NetworkReadinessReport;
  topology: NetworkTopologyResponse;
}
