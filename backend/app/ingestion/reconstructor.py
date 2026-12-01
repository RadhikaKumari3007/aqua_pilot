"""Canonical water distribution network reconstruction and readiness auditing."""

from __future__ import annotations

import math
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Any

from pyproj import CRS, Transformer
from shapely.geometry import LineString, MultiLineString, Point

from app.ingestion.parsers import ParsedFeature, ParsedLayerData
from app.schemas.network_data import (
    CandidateConnectionReview,
    CanonicalAsset,
    CanonicalEdge,
    CanonicalNode,
    ConnectionMethod,
    ConnectionStatus,
    DatasetSummary,
    FieldStatus,
    FileProcessResult,
    NetworkReadinessReport,
    NetworkTopologyResponse,
    ReadinessFieldItem,
)

LIMITATIONS_NOTICE = (
    "A GIS map alone does not provide live water pressure, live flow, current burst status, "
    "actual valve operating state, hydraulic demand/roughness calibration, or verified hospital-to-pipeline "
    "connectivity unless explicit service-connection records exist. Burst detection and hydraulic simulation "
    "remain disabled until an EPANET (.inp) model and SCADA/telemetry streams are integrated."
)


def _attr_lookup(attrs: dict[str, Any], candidates: tuple[str, ...]) -> Any:
    lower = {str(k).strip().lower(): v for k, v in attrs.items()}
    for key in candidates:
        if key in lower:
            val = lower[key]
            if val is not None and str(val).strip() != "":
                return val
    return None


def _parse_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    if isinstance(val, (int, float)):
        return float(val)
    cleaned = "".join(ch for ch in str(val) if ch.isdigit() or ch in ".-")
    if not cleaned or cleaned in (".", "-", "-."):
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _utm_transformer_for_points(points_wgs84: list[tuple[float, float]]) -> Transformer | None:
    """Create a local metric UTM transformer centered on the dataset's WGS84 points."""
    if not points_wgs84:
        return None
    avg_lon = sum(p[0] for p in points_wgs84) / len(points_wgs84)
    avg_lat = sum(p[1] for p in points_wgs84) / len(points_wgs84)
    zone = max(1, min(60, int((avg_lon + 180.0) // 6.0) + 1))
    epsg = (32600 if avg_lat >= 0 else 32700) + zone
    return Transformer.from_crs(CRS.from_epsg(4326), CRS.from_epsg(epsg), always_xy=True)


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _count_connected_components(
    nodes: list[CanonicalNode],
    edges: list[CanonicalEdge],
) -> int:
    """Count connected components across nodes and edges (unconnected edges count separately)."""
    adj: dict[str, set[str]] = defaultdict(set)
    node_ids = {n.id for n in nodes}
    for nid in node_ids:
        adj[nid] = set()

    unlinked_components = 0
    for edge in edges:
        s = edge.start_node_id
        e = edge.end_node_id
        if s and e and s in node_ids and e in node_ids:
            adj[s].add(e)
            adj[e].add(s)
        elif s and s in node_ids:
            # One-sided attachment
            pass
        elif e and e in node_ids:
            pass
        else:
            unlinked_components += 1

    visited: set[str] = set()
    comp_count = 0
    for nid in node_ids:
        if nid in visited:
            continue
        comp_count += 1
        q = deque([nid])
        visited.add(nid)
        while q:
            cur = q.popleft()
            for nxt in adj[cur]:
                if nxt not in visited:
                    visited.add(nxt)
                    q.append(nxt)

    return comp_count + unlinked_components


def recompute_topology_metrics(
    topology: NetworkTopologyResponse,
    readiness: NetworkReadinessReport,
) -> tuple[NetworkTopologyResponse, NetworkReadinessReport]:
    """Recalculate connection counts & component metrics after review decisions."""
    confirmed = 0
    inferred = 0
    ambiguous = 0
    disconnected_ends = 0

    for edge in topology.edges:
        if edge.connection_status == "confirmed" or edge.approved:
            confirmed += 1
        elif edge.connection_status == "inferred":
            inferred += 1
        elif edge.connection_status == "ambiguous":
            ambiguous += 1

        if not edge.start_node_id:
            disconnected_ends += 1
        if not edge.end_node_id:
            disconnected_ends += 1

    comp_count = _count_connected_components(topology.nodes, topology.edges)
    topology.disconnected_component_count = comp_count
    readiness.confirmed_connections = confirmed
    readiness.inferred_connections = inferred
    readiness.ambiguous_connections = ambiguous
    readiness.disconnected_pipe_ends = disconnected_ends
    readiness.disconnected_components = comp_count
    return topology, readiness


def reconstruct_network(
    dataset_id: str,
    dataset_name: str,
    layers: list[ParsedLayerData],
    file_results: list[FileProcessResult],
    spatial_tolerance_m: float = 1.5,
) -> tuple[DatasetSummary, NetworkReadinessReport, NetworkTopologyResponse]:
    """Reconstruct canonical water distribution network and audit data readiness."""
    nodes: list[CanonicalNode] = []
    nodes_by_id: dict[str, CanonicalNode] = {}
    assets: list[CanonicalAsset] = []
    edges: list[CanonicalEdge] = []
    candidate_reviews: list[CandidateConnectionReview] = []
    warnings: list[str] = []

    duplicate_ids: list[str] = []
    seen_source_ids: dict[str, str] = {}

    missing_pipe_ids = 0
    missing_diameters = 0
    missing_materials = 0
    elevation_available = 0
    roughness_available = 0
    invalid_geometries = 0

    all_wgs84_pts: list[tuple[float, float]] = []
    all_raw_pts: list[tuple[float, float]] = []

    def _register_source_id(sid: str | None, category: str) -> None:
        if not sid:
            return
        key = f"{category}:{sid.strip().upper()}"
        if key in seen_source_ids:
            if sid not in duplicate_ids:
                duplicate_ids.append(sid)
        else:
            seen_source_ids[key] = sid

    # Collect layer summaries & warnings
    unknown_crs_layers: list[str] = []
    feature_counts_by_layer: dict[str, int] = {}
    crs_statuses_seen: set[str] = set()

    for layer in layers:
        feature_counts_by_layer[layer.summary.layer_name] = layer.summary.feature_count
        crs_statuses_seen.add(layer.summary.crs_status)
        if layer.summary.crs_status != "known":
            unknown_crs_layers.append(layer.summary.layer_name)
        warnings.extend(layer.summary.warnings)

    # First pass: extract Point nodes & equipment assets, and stage raw pipeline features
    staged_pipes: list[tuple[ParsedFeature, list[list[float]], list[list[float]], bool]] = []
    node_counter = 1
    asset_counter = 1
    pipe_counter = 1

    for layer in layers:
        for feat in layer.features:
            if not feat.is_valid:
                invalid_geometries += 1

            role = feat.role
            attrs = feat.attributes
            use_wgs84 = feat.geom_wgs84 is not None and feat.crs_status == "known"
            geom_map = feat.geom_wgs84 if use_wgs84 else feat.geom_raw

            if role in ("junction", "reservoir", "tank") or (
                role == "unknown" and feat.geometry_type == "Point"
            ):
                src_id = _attr_lookup(
                    attrs,
                    ("node_id", "junction_id", "tank_id", "reservoir_id", "id", "asset_id", "name"),
                )
                src_id_str = str(src_id).strip() if src_id is not None else None
                _register_source_id(src_id_str, "node")
                nid = src_id_str or f"N-SRC-{node_counter}"
                if nid in nodes_by_id:
                    nid = f"{nid}-{node_counter}"
                node_counter += 1

                lon = lat = raw_x = raw_y = None
                if isinstance(feat.geom_wgs84, Point):
                    lon, lat = float(feat.geom_wgs84.x), float(feat.geom_wgs84.y)
                    all_wgs84_pts.append((lon, lat))
                if isinstance(feat.geom_raw, Point):
                    raw_x, raw_y = float(feat.geom_raw.x), float(feat.geom_raw.y)
                    all_raw_pts.append((raw_x, raw_y))

                elev = _parse_float(_attr_lookup(attrs, ("elevation", "elev", "elev_m", "z", "invert_el")))
                if elev is not None:
                    elevation_available += 1

                ntype: str = "junction"
                if role == "reservoir":
                    ntype = "reservoir"
                elif role == "tank":
                    ntype = "tank"

                node = CanonicalNode(
                    id=nid,
                    label=str(_attr_lookup(attrs, ("name", "label", "zone")) or nid),
                    node_type=ntype,  # type: ignore[arg-type]
                    source_layer=feat.layer_name,
                    source_id=src_id_str,
                    lon=lon,
                    lat=lat,
                    raw_x=raw_x,
                    raw_y=raw_y,
                    elevation=elev,
                    provenance="source",
                    attributes=attrs,
                )
                nodes.append(node)
                nodes_by_id[nid] = node

            elif role in ("valve", "pump"):
                src_id = _attr_lookup(
                    attrs,
                    ("valve_id", "pump_id", "asset_id", "id", "name"),
                )
                src_id_str = str(src_id).strip() if src_id is not None else None
                _register_source_id(src_id_str, role)
                aid = src_id_str or f"{role[:1].upper()}-{asset_counter}"
                asset_counter += 1

                lon = lat = raw_x = raw_y = None
                if isinstance(feat.geom_wgs84, Point):
                    lon, lat = float(feat.geom_wgs84.x), float(feat.geom_wgs84.y)
                    all_wgs84_pts.append((lon, lat))
                elif feat.geom_wgs84 is not None and not feat.geom_wgs84.is_empty:
                    c = feat.geom_wgs84.centroid
                    lon, lat = float(c.x), float(c.y)
                    all_wgs84_pts.append((lon, lat))
                if isinstance(feat.geom_raw, Point):
                    raw_x, raw_y = float(feat.geom_raw.x), float(feat.geom_raw.y)
                    all_raw_pts.append((raw_x, raw_y))

                status_val = _attr_lookup(attrs, ("status", "state", "valve_status", "op_status"))
                diam_val = _parse_float(_attr_lookup(attrs, ("diameter_mm", "diameter", "diam", "dn", "size_mm")))

                assets.append(
                    CanonicalAsset(
                        id=aid,
                        source_id=src_id_str,
                        asset_type=role,  # type: ignore[arg-type]
                        source_layer=feat.layer_name,
                        lon=lon,
                        lat=lat,
                        raw_x=raw_x,
                        raw_y=raw_y,
                        status=str(status_val) if status_val is not None else None,
                        diameter_mm=diam_val,
                        provenance="source",
                        attributes=attrs,
                    )
                )

            elif role == "pipeline" or isinstance(geom_map, (LineString, MultiLineString)):
                parts: list[list[list[float]]] = []
                raw_parts: list[list[list[float]]] = []
                if isinstance(geom_map, LineString) and not geom_map.is_empty:
                    parts.append([[float(c[0]), float(c[1])] for c in geom_map.coords])
                elif isinstance(geom_map, MultiLineString):
                    for part in geom_map.geoms:
                        if not part.is_empty:
                            parts.append([[float(c[0]), float(c[1])] for c in part.coords])

                if isinstance(feat.geom_raw, LineString) and not feat.geom_raw.is_empty:
                    raw_parts.append([[float(c[0]), float(c[1])] for c in feat.geom_raw.coords])
                elif isinstance(feat.geom_raw, MultiLineString):
                    for part in feat.geom_raw.geoms:
                        if not part.is_empty:
                            raw_parts.append([[float(c[0]), float(c[1])] for c in part.coords])

                if not parts:
                    staged_pipes.append((feat, [], [], use_wgs84))
                else:
                    for idx, coords in enumerate(parts):
                        if use_wgs84:
                            for pt in coords:
                                all_wgs84_pts.append((pt[0], pt[1]))
                        else:
                            for pt in coords:
                                all_raw_pts.append((pt[0], pt[1]))
                        rcoords = raw_parts[idx] if idx < len(raw_parts) else coords
                        staged_pipes.append((feat, coords, rcoords, use_wgs84))

    # Build metric transformer for WGS84 coordinates (for spatial tolerance matching)
    utm_tx = _utm_transformer_for_points(all_wgs84_pts)

    # Pre-project source nodes to metric coords if WGS84 is available
    source_node_metric: dict[str, tuple[float, float]] = {}
    if utm_tx is not None:
        for node in nodes:
            if node.lon is not None and node.lat is not None:
                mx, my = utm_tx.transform(node.lon, node.lat)
                source_node_metric[node.id] = (float(mx), float(my))

    # Build edges from staged pipelines and resolve explicit IDs first
    inferred_node_counter = 1
    unmatched_wgs84_endpoints: list[tuple[int, str, tuple[float, float], tuple[float, float]]] = []

    for feat, coords, _rcoords, use_wgs84 in staged_pipes:
        attrs = feat.attributes
        src_pipe_id = _attr_lookup(
            attrs, ("pipe_id", "pipeline_id", "id", "asset_id", "name")
        )
        src_pipe_str = str(src_pipe_id).strip() if src_pipe_id is not None else None
        id_missing = src_pipe_str is None
        if id_missing:
            missing_pipe_ids += 1
        else:
            _register_source_id(src_pipe_str, "pipe")

        eid = src_pipe_str or f"P-UNLABELED-{pipe_counter}"
        if any(e.id == eid for e in edges):
            eid = f"{eid}-{pipe_counter}"
        pipe_counter += 1

        diam = _parse_float(
            _attr_lookup(attrs, ("diameter_mm", "diameter", "diam_mm", "diam", "dn", "size_mm", "pipe_dia"))
        )
        if diam is None:
            missing_diameters += 1

        mat_raw = _attr_lookup(attrs, ("material", "mat", "pipe_mat", "pipe_material"))
        material = str(mat_raw).strip() if mat_raw is not None else None
        if material is None:
            missing_materials += 1

        rough = _parse_float(_attr_lookup(attrs, ("roughness", "c_value", "hazen_c")))
        if rough is not None:
            roughness_available += 1

        # Length: prefer computed metric length, else source attribute if present, else unavailable
        length_m = feat.length_m
        length_status = feat.length_status
        if length_m is None:
            src_len = _parse_float(_attr_lookup(attrs, ("length_m", "length", "len_m")))
            if src_len is not None:
                length_m = round(src_len, 2)
                length_status = "source_attribute"

        start_attr = _attr_lookup(
            attrs, ("start_node", "from_node", "node_from", "start_junc", "u_node", "j1", "start_node_id")
        )
        end_attr = _attr_lookup(
            attrs, ("end_node", "to_node", "node_to", "end_junc", "v_node", "j2", "end_node_id")
        )
        start_id_str = str(start_attr).strip() if start_attr is not None else None
        end_id_str = str(end_attr).strip() if end_attr is not None else None

        # Ensure explicit IDs referencing tabular nodes exist even if no point layer was uploaded
        def _ensure_explicit_node(nid: str | None, end_pt: list[float] | None) -> tuple[str | None, ConnectionMethod]:
            if not nid:
                return None, "unmatched"
            if nid not in nodes_by_id:
                lon_v = end_pt[0] if (end_pt and use_wgs84) else None
                lat_v = end_pt[1] if (end_pt and use_wgs84) else None
                rx = end_pt[0] if (end_pt and not use_wgs84) else None
                ry = end_pt[1] if (end_pt and not use_wgs84) else None
                new_node = CanonicalNode(
                    id=nid,
                    label=nid,
                    node_type="junction",
                    source_layer=feat.layer_name,
                    source_id=nid,
                    lon=lon_v,
                    lat=lat_v,
                    raw_x=rx,
                    raw_y=ry,
                    elevation=None,
                    provenance="source",
                    attributes={"derived_from_edge_id": eid},
                )
                nodes.append(new_node)
                nodes_by_id[nid] = new_node
                if utm_tx is not None and lon_v is not None and lat_v is not None:
                    mx, my = utm_tx.transform(lon_v, lat_v)
                    source_node_metric[nid] = (float(mx), float(my))
            return nid, "explicit_id"

        start_pt = coords[0] if coords else None
        end_pt = coords[-1] if coords else None
        s_node, s_method = _ensure_explicit_node(start_id_str, start_pt)
        e_node, e_method = _ensure_explicit_node(end_id_str, end_pt)

        edge_idx = len(edges)
        edges.append(
            CanonicalEdge(
                id=eid,
                source_id=src_pipe_str,
                id_missing=id_missing,
                source_layer=feat.layer_name,
                start_node_id=s_node,
                end_node_id=e_node,
                connection_status="confirmed" if (s_method == "explicit_id" and e_method == "explicit_id") else "unconnected",
                start_connection_method=s_method,
                end_connection_method=e_method,
                approved=(s_method == "explicit_id" and e_method == "explicit_id"),
                length_m=length_m,
                length_status=length_status,  # type: ignore[arg-type]
                diameter_mm=diam,
                material=material,
                roughness=rough,
                coordinates=coords,
                coordinate_system="EPSG:4326" if use_wgs84 else "UNPROJECTED_LOCAL",
                attributes=attrs,
            )
        )

        # Stage unmatched endpoints for metric spatial matching (NEVER crossing intersections!)
        if s_node is None and start_pt is not None:
            if use_wgs84 and utm_tx is not None:
                mx, my = utm_tx.transform(start_pt[0], start_pt[1])
                unmatched_wgs84_endpoints.append((edge_idx, "start", (start_pt[0], start_pt[1]), (float(mx), float(my))))
            else:
                edges[edge_idx].start_connection_method = "unavailable_unknown_crs"
        if e_node is None and end_pt is not None:
            if use_wgs84 and utm_tx is not None:
                mx, my = utm_tx.transform(end_pt[0], end_pt[1])
                unmatched_wgs84_endpoints.append((edge_idx, "end", (end_pt[0], end_pt[1]), (float(mx), float(my))))
            else:
                edges[edge_idx].end_connection_method = "unavailable_unknown_crs"

    # Second pass: metric endpoint matching against source nodes, then endpoint clustering
    still_unmatched: list[tuple[int, str, tuple[float, float], tuple[float, float]]] = []
    for edge_idx, endpoint_side, wgs_pt, metric_pt in unmatched_wgs84_endpoints:
        matches: list[tuple[str, float]] = []
        for nid, n_metric in source_node_metric.items():
            d = _dist(metric_pt, n_metric)
            if d <= spatial_tolerance_m:
                matches.append((nid, round(d, 3)))
        matches.sort(key=lambda item: item[1])

        edge = edges[edge_idx]
        if len(matches) == 1:
            matched_nid, dist_m = matches[0]
            if endpoint_side == "start":
                edge.start_node_id = matched_nid
                edge.start_connection_method = "spatial_match"
            else:
                edge.end_node_id = matched_nid
                edge.end_connection_method = "spatial_match"
            candidate_reviews.append(
                CandidateConnectionReview(
                    review_id=f"REV-{edge.id}-{endpoint_side}",
                    edge_id=edge.id,
                    endpoint=endpoint_side,  # type: ignore[arg-type]
                    candidate_node_ids=[matched_nid],
                    selected_node_id=matched_nid,
                    distance_m=dist_m,
                    status="inferred",
                    explanation=f"Endpoint matched within {dist_m} m (<= {spatial_tolerance_m} m tolerance) to source node {matched_nid}.",
                )
            )
        elif len(matches) > 1:
            cands = [m[0] for m in matches]
            if endpoint_side == "start":
                edge.start_connection_method = "ambiguous"
            else:
                edge.end_connection_method = "ambiguous"
            candidate_reviews.append(
                CandidateConnectionReview(
                    review_id=f"REV-{edge.id}-{endpoint_side}",
                    edge_id=edge.id,
                    endpoint=endpoint_side,  # type: ignore[arg-type]
                    candidate_node_ids=cands,
                    selected_node_id=None,
                    distance_m=matches[0][1],
                    status="ambiguous",
                    explanation=(
                        f"Ambiguous endpoint: {len(cands)} source nodes ({', '.join(cands)}) "
                        f"lie within {spatial_tolerance_m} m. Operator selection required."
                    ),
                )
            )
        else:
            still_unmatched.append((edge_idx, endpoint_side, wgs_pt, metric_pt))

    # Cluster remaining unmatched pipe endpoints (never connecting crossing interiors!)
    visited_ep: set[int] = set()
    for i, (e_idx_i, side_i, wgs_i, met_i) in enumerate(still_unmatched):
        if i in visited_ep:
            continue
        cluster = [(i, e_idx_i, side_i, wgs_i, met_i)]
        for j in range(i + 1, len(still_unmatched)):
            if j in visited_ep:
                continue
            e_idx_j, side_j, wgs_j, met_j = still_unmatched[j]
            if e_idx_j == e_idx_i:
                continue  # Don't snap a pipe's own start to its own end unless zero-length
            if _dist(met_i, met_j) <= spatial_tolerance_m:
                cluster.append((j, e_idx_j, side_j, wgs_j, met_j))

        if len(cluster) >= 2:
            for c_idx, _, _, _, _ in cluster:
                visited_ep.add(c_idx)
            inf_nid = f"J-INF-{inferred_node_counter:03d}"
            inferred_node_counter += 1
            avg_lon = round(sum(c[3][0] for c in cluster) / len(cluster), 7)
            avg_lat = round(sum(c[3][1] for c in cluster) / len(cluster), 7)

            inf_node = CanonicalNode(
                id=inf_nid,
                label=f"Inferred Junction {inferred_node_counter - 1}",
                node_type="junction",
                source_layer="reconstructed_endpoints",
                source_id=None,
                lon=avg_lon,
                lat=avg_lat,
                raw_x=None,
                raw_y=None,
                elevation=None,
                provenance="inferred",
                attributes={"connected_edges": [edges[c[1]].id for c in cluster]},
            )
            nodes.append(inf_node)
            nodes_by_id[inf_nid] = inf_node

            for _, e_idx, side, _, met_pt in cluster:
                edge = edges[e_idx]
                dist_m = round(_dist(met_pt, met_i), 3)
                if side == "start":
                    edge.start_node_id = inf_nid
                    edge.start_connection_method = "inferred_endpoint"
                else:
                    edge.end_node_id = inf_nid
                    edge.end_connection_method = "inferred_endpoint"
                candidate_reviews.append(
                    CandidateConnectionReview(
                        review_id=f"REV-{edge.id}-{side}",
                        edge_id=edge.id,
                        endpoint=side,  # type: ignore[arg-type]
                        candidate_node_ids=[inf_nid],
                        selected_node_id=inf_nid,
                        distance_m=dist_m,
                        status="inferred",
                        explanation=f"Inferred shared junction {inf_nid} from {len(cluster)} pipe endpoints within {spatial_tolerance_m} m.",
                    )
                )

    # Finalize edge connection_status
    for edge in edges:
        methods = {edge.start_connection_method, edge.end_connection_method}
        if edge.start_connection_method == "explicit_id" and edge.end_connection_method == "explicit_id":
            edge.connection_status = "confirmed"
            edge.approved = True
        elif "ambiguous" in methods:
            edge.connection_status = "ambiguous"
        elif edge.start_node_id or edge.end_node_id:
            edge.connection_status = "inferred"
        else:
            edge.connection_status = "unconnected"

    # Attach valves/pumps to nearest pipeline edge if metric CRS is available
    if utm_tx is not None and edges:
        edge_metric_lines: list[tuple[str, LineString]] = []
        for edge in edges:
            if edge.coordinate_system == "EPSG:4326" and len(edge.coordinates) >= 2:
                pts = [utm_tx.transform(c[0], c[1]) for c in edge.coordinates]
                edge_metric_lines.append((edge.id, LineString(pts)))

        for asset in assets:
            if asset.lon is not None and asset.lat is not None and edge_metric_lines:
                ax, ay = utm_tx.transform(asset.lon, asset.lat)
                ap = Point(ax, ay)
                best_eid = None
                best_d = float("inf")
                for eid, mline in edge_metric_lines:
                    d = ap.distance(mline)
                    if d < best_d:
                        best_d = d
                        best_eid = eid
                if best_eid is not None and best_d <= max(spatial_tolerance_m * 3.0, 5.0):
                    asset.attached_edge_id = best_eid

    # Compute dataset bounds & coordinate system flag
    bounds_wgs84: list[float] | None = None
    if all_wgs84_pts:
        lons = [p[0] for p in all_wgs84_pts]
        lats = [p[1] for p in all_wgs84_pts]
        bounds_wgs84 = [min(lons), min(lats), max(lons), max(lats)]

    bounds_raw: list[float] | None = None
    if all_raw_pts:
        xs = [p[0] for p in all_raw_pts]
        ys = [p[1] for p in all_raw_pts]
        bounds_raw = [min(xs), min(ys), max(xs), max(ys)]

    if all_wgs84_pts and not all_raw_pts:
        coord_sys = "EPSG:4326"
    elif all_raw_pts and not all_wgs84_pts:
        coord_sys = "UNPROJECTED_LOCAL"
    elif all_wgs84_pts and all_raw_pts:
        coord_sys = "MIXED"
    else:
        coord_sys = "UNPROJECTED_LOCAL" if unknown_crs_layers else "EPSG:4326"

    # Deduplicate warnings
    unique_warnings = list(dict.fromkeys(warnings))

    topology = NetworkTopologyResponse(
        dataset_id=dataset_id,
        dataset_name=dataset_name,
        coordinate_system=coord_sys,  # type: ignore[arg-type]
        bounds_wgs84=bounds_wgs84,
        bounds_raw=bounds_raw,
        spatial_tolerance_m=spatial_tolerance_m,
        nodes=nodes,
        edges=edges,
        assets=assets,
        disconnected_component_count=0,
        candidate_reviews=candidate_reviews,
        warnings=unique_warnings,
    )

    # Readiness computations
    pipeline_count = len(edges)
    valve_count = sum(1 for a in assets if a.asset_type == "valve")
    pump_count = sum(1 for a in assets if a.asset_type == "pump")
    res_tank_count = sum(1 for n in nodes if n.node_type in ("reservoir", "tank"))
    junc_source = sum(1 for n in nodes if n.node_type == "junction" and n.provenance == "source")
    junc_inferred = sum(1 for n in nodes if n.node_type == "junction" and n.provenance == "inferred")

    fields_manual: list[str] = []
    if missing_pipe_ids > 0:
        fields_manual.append("Pipe ID")
    if missing_diameters > 0:
        fields_manual.append("Diameter (mm)")
    if missing_materials > 0:
        fields_manual.append("Material")
    if unknown_crs_layers:
        fields_manual.append("Coordinate Reference System (CRS)")
    if any(e.connection_status in ("inferred", "ambiguous", "unconnected") for e in edges):
        fields_manual.append("Start/End Node Connectivity")
    if elevation_available == 0 and nodes:
        fields_manual.append("Node Elevation")

    def _pipe_attr_status(missing: int, total: int) -> FieldStatus:
        if total == 0 or missing == total:
            return "Missing"
        if missing == 0:
            return "Available"
        return "Needs verification"

    crs_field_status: FieldStatus = (
        "Available"
        if not unknown_crs_layers and layers
        else "Missing"
        if len(unknown_crs_layers) == len(layers)
        else "Needs verification"
    )

    conn_confirmed_temp = sum(1 for e in edges if e.connection_status == "confirmed")
    conn_inferred_temp = sum(1 for e in edges if e.connection_status == "inferred")
    conn_status: FieldStatus = (
        "Missing"
        if pipeline_count == 0
        else "Available"
        if conn_confirmed_temp == pipeline_count
        else "Inferred"
        if (conn_confirmed_temp + conn_inferred_temp) > 0
        else "Needs verification"
    )

    field_statuses = [
        ReadinessFieldItem(
            field_name="Coordinate Reference System (CRS)",
            status=crs_field_status,
            detail=(
                "All layers resolved to known CRS and projected to WGS84."
                if crs_field_status == "Available"
                else f"Missing/unknown CRS on: {', '.join(unknown_crs_layers) or 'uploaded files'}."
            ),
            count_available=len(layers) - len(unknown_crs_layers),
            count_missing=len(unknown_crs_layers),
        ),
        ReadinessFieldItem(
            field_name="Pipeline IDs",
            status=_pipe_attr_status(missing_pipe_ids, pipeline_count),
            detail=f"{pipeline_count - missing_pipe_ids} of {pipeline_count} pipelines carry source IDs.",
            count_available=max(0, pipeline_count - missing_pipe_ids),
            count_missing=missing_pipe_ids,
        ),
        ReadinessFieldItem(
            field_name="Start/End Connectivity",
            status=conn_status,
            detail=(
                f"{conn_confirmed_temp} confirmed via IDs, {conn_inferred_temp} spatially inferred "
                f"(tolerance {spatial_tolerance_m} m)."
            ),
            count_available=conn_confirmed_temp,
            count_missing=max(0, pipeline_count - conn_confirmed_temp),
        ),
        ReadinessFieldItem(
            field_name="Pipe Diameters",
            status=_pipe_attr_status(missing_diameters, pipeline_count),
            detail=f"{pipeline_count - missing_diameters} of {pipeline_count} pipelines include diameter values.",
            count_available=max(0, pipeline_count - missing_diameters),
            count_missing=missing_diameters,
        ),
        ReadinessFieldItem(
            field_name="Pipe Materials",
            status=_pipe_attr_status(missing_materials, pipeline_count),
            detail=f"{pipeline_count - missing_materials} of {pipeline_count} pipelines include material values.",
            count_available=max(0, pipeline_count - missing_materials),
            count_missing=missing_materials,
        ),
        ReadinessFieldItem(
            field_name="Valves & Equipment",
            status="Available" if (valve_count + pump_count) > 0 else "Missing",
            detail=f"{valve_count} valves and {pump_count} pumps extracted from source layers.",
            count_available=valve_count + pump_count,
            count_missing=0 if (valve_count + pump_count) > 0 else 1,
        ),
        ReadinessFieldItem(
            field_name="Node Elevations",
            status="Available" if (nodes and elevation_available == len(nodes)) else "Needs verification" if elevation_available > 0 else "Missing",
            detail=f"{elevation_available} of {len(nodes)} nodes include elevation.",
            count_available=elevation_available,
            count_missing=max(0, len(nodes) - elevation_available),
        ),
        ReadinessFieldItem(
            field_name="Geometry Validity",
            status="Invalid" if invalid_geometries > 0 else "Available" if layers else "Missing",
            detail=f"{invalid_geometries} invalid or empty geometries detected.",
            count_available=sum(l.summary.valid_geometry_count for l in layers),
            count_missing=invalid_geometries,
        ),
    ]

    can_analyse: list[str] = []
    if pipeline_count > 0 and not unknown_crs_layers:
        can_analyse.append("Render imported pipeline geometries and geographic bounds on Network Map.")
        can_analyse.append("Compute metric pipe lengths and spatial endpoint proximity.")
    elif pipeline_count > 0:
        can_analyse.append("Inspect unprojected local geometry structure and source attribute completeness.")
    if layers:
        can_analyse.append("Audit layer inventory, geometry validity, missing attributes, and duplicate asset IDs.")
    if pipeline_count > 0:
        can_analyse.append("Detect disconnected components, unlinked pipe ends, and candidate inferred junctions.")

    additional_needed: list[str] = []
    if unknown_crs_layers:
        additional_needed.append(f"Provide valid CRS (.prj / EPSG code) for: {', '.join(unknown_crs_layers)}.")
    if missing_diameters > 0 or missing_materials > 0:
        additional_needed.append("Populate missing pipeline diameters and materials for hydraulic friction/head-loss accuracy.")
    if elevation_available < len(nodes):
        additional_needed.append("Supply node ground elevations (DEM or survey data) for pressure head calculation.")
    if res_tank_count == 0:
        additional_needed.append("Add reservoir/tank head boundaries (EPANET .inp or WaterGEMS export).")
    additional_needed.append("Integrate historical/live SCADA pressure & flow records and verified critical-facility node mappings before enabling burst localization or Decision Arena runs.")

    files_processed_count = sum(1 for r in file_results if r.status == "processed")
    files_rejected_count = sum(1 for r in file_results if r.status != "processed")

    readiness = NetworkReadinessReport(
        dataset_id=dataset_id,
        dataset_name=dataset_name,
        files_processed_count=files_processed_count,
        files_rejected_count=files_rejected_count,
        layers_detected=[l.summary.layer_name for l in layers],
        feature_counts_by_layer=feature_counts_by_layer,
        pipeline_count=pipeline_count,
        valve_count=valve_count,
        pump_count=pump_count,
        reservoir_tank_count=res_tank_count,
        junction_count_source=junc_source,
        junction_count_inferred=junc_inferred,
        confirmed_connections=0,
        inferred_connections=0,
        ambiguous_connections=0,
        disconnected_pipe_ends=0,
        disconnected_components=0,
        duplicate_asset_ids=duplicate_ids,
        missing_pipe_ids=missing_pipe_ids,
        missing_diameters=missing_diameters,
        missing_materials=missing_materials,
        unknown_crs_layers=unknown_crs_layers,
        invalid_geometries=invalid_geometries,
        fields_requiring_manual_mapping=fields_manual,
        field_statuses=field_statuses,
        can_analyse_now=can_analyse,
        additional_info_required=additional_needed,
        limitations_notice=LIMITATIONS_NOTICE,
    )

    topology, readiness = recompute_topology_metrics(topology, readiness)

    summary = DatasetSummary(
        dataset_id=dataset_id,
        dataset_name=dataset_name,
        created_at_utc=datetime.now(timezone.utc).isoformat(),
        spatial_tolerance_m=spatial_tolerance_m,
        coordinate_system=coord_sys,  # type: ignore[arg-type]
        bounds_wgs84=bounds_wgs84,
        bounds_raw=bounds_raw,
        files=file_results,
        layers=[l.summary for l in layers],
        total_features=sum(l.summary.feature_count for l in layers),
        pipeline_count=pipeline_count,
        node_count=len(nodes),
        valve_count=valve_count,
        pump_count=pump_count,
        warnings=unique_warnings,
    )

    return summary, readiness, topology
