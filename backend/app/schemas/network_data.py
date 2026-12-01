"""Pydantic schemas for GIS data ingestion, network reconstruction, and readiness reporting."""

from typing import Any, Literal

from pydantic import BaseModel, Field

FieldStatus = Literal[
    "Available",
    "Missing",
    "Inferred",
    "Needs verification",
    "Invalid",
]

ConnectionStatus = Literal["confirmed", "inferred", "ambiguous", "unconnected"]

ConnectionMethod = Literal[
    "explicit_id",
    "spatial_match",
    "inferred_endpoint",
    "ambiguous",
    "unmatched",
    "unavailable_unknown_crs",
]

CrsStatus = Literal["known", "missing", "unknown"]

AssetRole = Literal[
    "pipeline",
    "junction",
    "valve",
    "pump",
    "reservoir",
    "tank",
    "unknown",
]


class LayerSummary(BaseModel):
    """Metadata and validation summary for a single detected GIS/tabular layer."""

    layer_name: str
    source_file: str
    format: str
    geometry_types: list[str]
    attribute_columns: list[str]
    feature_count: int
    valid_geometry_count: int
    invalid_geometry_count: int
    empty_geometry_count: int
    crs_raw: str | None = None
    crs_epsg: str | None = None
    crs_status: CrsStatus
    crs_units: str | None = None
    inferred_role: AssetRole
    warnings: list[str] = Field(default_factory=list)


class FileProcessResult(BaseModel):
    """Outcome for each uploaded file or archive entry."""

    file_name: str
    format: str
    size_bytes: int
    status: Literal["processed", "unsupported", "error"]
    message: str
    layers_detected: list[str] = Field(default_factory=list)


class GeoFeatureItem(BaseModel):
    """Extracted feature in normalized map coordinates (WGS84 if CRS is known) plus source attributes."""

    feature_id: str
    layer_name: str
    source_file: str
    role: AssetRole
    geometry_type: str
    is_valid: bool
    invalid_reason: str | None = None
    coordinates_wgs84: Any = None
    raw_coordinates: Any = None
    crs_status: CrsStatus
    attributes: dict[str, Any] = Field(default_factory=dict)


class CanonicalNode(BaseModel):
    """Canonical network node representing a junction, reservoir, or tank."""

    id: str
    label: str
    node_type: Literal["junction", "reservoir", "tank"]
    source_layer: str
    source_id: str | None = None
    lon: float | None = None
    lat: float | None = None
    raw_x: float | None = None
    raw_y: float | None = None
    elevation: float | None = None
    provenance: Literal["source", "inferred"]
    attributes: dict[str, Any] = Field(default_factory=dict)


class CanonicalEdge(BaseModel):
    """Canonical pipeline edge connecting two nodes with explicit provenance."""

    id: str
    source_id: str | None = None
    id_missing: bool = False
    source_layer: str
    start_node_id: str | None = None
    end_node_id: str | None = None
    connection_status: ConnectionStatus
    start_connection_method: ConnectionMethod
    end_connection_method: ConnectionMethod
    approved: bool = False
    length_m: float | None = None
    length_status: Literal[
        "computed_metric",
        "source_attribute",
        "unavailable_unknown_crs",
    ]
    diameter_mm: float | None = None
    material: str | None = None
    roughness: float | None = None
    coordinates: list[list[float]] = Field(default_factory=list)
    coordinate_system: Literal["EPSG:4326", "UNPROJECTED_LOCAL"]
    attributes: dict[str, Any] = Field(default_factory=dict)


class CanonicalAsset(BaseModel):
    """Canonical equipment asset (valve or pump)."""

    id: str
    source_id: str | None = None
    asset_type: Literal["valve", "pump"]
    source_layer: str
    lon: float | None = None
    lat: float | None = None
    raw_x: float | None = None
    raw_y: float | None = None
    status: str | None = None
    diameter_mm: float | None = None
    attached_edge_id: str | None = None
    provenance: Literal["source", "inferred"]
    attributes: dict[str, Any] = Field(default_factory=dict)


class CandidateConnectionReview(BaseModel):
    """Inferred or ambiguous endpoint match surfaced for operator verification."""

    review_id: str
    edge_id: str
    endpoint: Literal["start", "end"]
    candidate_node_ids: list[str]
    selected_node_id: str | None = None
    distance_m: float | None = None
    status: Literal["inferred", "ambiguous", "approved", "rejected"]
    explanation: str


class ReadinessFieldItem(BaseModel):
    """Status breakdown for a single engineering data dimension."""

    field_name: str
    status: FieldStatus
    detail: str
    count_available: int
    count_missing: int


class NetworkReadinessReport(BaseModel):
    """Authentic audit of what was extracted, inferred, missing, or invalid."""

    dataset_id: str
    dataset_name: str
    files_processed_count: int
    files_rejected_count: int
    layers_detected: list[str]
    feature_counts_by_layer: dict[str, int]
    pipeline_count: int
    valve_count: int
    pump_count: int
    reservoir_tank_count: int
    junction_count_source: int
    junction_count_inferred: int
    confirmed_connections: int
    inferred_connections: int
    ambiguous_connections: int
    disconnected_pipe_ends: int
    disconnected_components: int
    duplicate_asset_ids: list[str]
    missing_pipe_ids: int
    missing_diameters: int
    missing_materials: int
    unknown_crs_layers: list[str]
    invalid_geometries: int
    fields_requiring_manual_mapping: list[str]
    field_statuses: list[ReadinessFieldItem]
    can_analyse_now: list[str]
    additional_info_required: list[str]
    limitations_notice: str


class DatasetSummary(BaseModel):
    """High-level summary for an uploaded GIS network dataset."""

    dataset_id: str
    dataset_name: str
    created_at_utc: str
    spatial_tolerance_m: float
    coordinate_system: Literal["EPSG:4326", "UNPROJECTED_LOCAL", "MIXED"]
    bounds_wgs84: list[float] | None = None
    bounds_raw: list[float] | None = None
    files: list[FileProcessResult]
    layers: list[LayerSummary]
    total_features: int
    pipeline_count: int
    node_count: int
    valve_count: int
    pump_count: int
    warnings: list[str] = Field(default_factory=list)


class DatasetFeaturesResponse(BaseModel):
    """Normalized feature collection response for an uploaded dataset."""

    dataset_id: str
    total_features: int
    features: list[GeoFeatureItem]


class NetworkTopologyResponse(BaseModel):
    """Canonical reconstructed water distribution topology."""

    dataset_id: str
    dataset_name: str
    coordinate_system: Literal["EPSG:4326", "UNPROJECTED_LOCAL", "MIXED"]
    bounds_wgs84: list[float] | None = None
    bounds_raw: list[float] | None = None
    spatial_tolerance_m: float
    nodes: list[CanonicalNode]
    edges: list[CanonicalEdge]
    assets: list[CanonicalAsset]
    disconnected_component_count: int
    candidate_reviews: list[CandidateConnectionReview]
    warnings: list[str] = Field(default_factory=list)


class UploadDatasetResponse(BaseModel):
    """Full response returned immediately after GIS upload & reconstruction."""

    summary: DatasetSummary
    readiness: NetworkReadinessReport
    topology: NetworkTopologyResponse


class ConnectionReviewRequest(BaseModel):
    """Operator review decision for an inferred or ambiguous endpoint connection."""

    review_id: str
    decision: Literal["approve", "reject"]
    selected_node_id: str | None = None
