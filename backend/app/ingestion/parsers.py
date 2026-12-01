"""Real GIS and tabular parsers for GeoJSON, Shapefile, KML, GeoPackage, CSV, and XLSX."""

from __future__ import annotations

import csv
import io
import json
import re
import sqlite3
import struct
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import openpyxl
import shapefile
from pyproj import CRS, Geod, Transformer
from shapely import wkb as shapely_wkb
from shapely import wkt as shapely_wkt
from shapely.geometry import LineString, MultiLineString, Point, mapping, shape
from shapely.geometry.base import BaseGeometry
from shapely.validation import explain_validity

from app.core.config import settings
from app.schemas.network_data import (
    AssetRole,
    CrsStatus,
    FileProcessResult,
    GeoFeatureItem,
    LayerSummary,
)

GEOD_WGS84 = Geod(ellps="WGS84")

SUPPORTED_EXTENSIONS = {
    ".geojson",
    ".json",
    ".zip",
    ".kml",
    ".gpkg",
    ".csv",
    ".xlsx",
}

UNSUPPORTED_CAD_EXTENSIONS = {".dwg", ".dxf", ".pdf"}

GPKG_ENVELOPE_BYTES = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}


@dataclass
class ParsedFeature:
    """Internal parsed representation before canonical network reconstruction."""

    feature_id: str
    layer_name: str
    source_file: str
    role: AssetRole
    geom_raw: BaseGeometry | None
    geom_wgs84: BaseGeometry | None
    geometry_type: str
    is_valid: bool
    invalid_reason: str | None
    crs_status: CrsStatus
    length_m: float | None
    length_status: str
    attributes: dict[str, Any]


@dataclass
class ParsedLayerData:
    """Extracted layer metadata and parsed features."""

    summary: LayerSummary
    features: list[ParsedFeature] = field(default_factory=list)


def _local_tag(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def infer_asset_role(
    layer_name: str,
    geometry_types: list[str],
    columns: list[str],
    sample_attrs: list[dict[str, Any]],
) -> AssetRole:
    """Infer hydraulic asset role from layer name, geometry type, and attributes."""
    lname = layer_name.lower()
    cols = {c.lower() for c in columns}
    gtypes = {g.lower() for g in geometry_types}

    if any(k in lname for k in ("valve", "prv", "isolation", "gate")):
        return "valve"
    if any(k in lname for k in ("pump", "booster")):
        return "pump"
    if any(k in lname for k in ("reservoir", "wtp", "source")):
        return "reservoir"
    if any(k in lname for k in ("tank", "overhead", "oht", "esr", "gsr")):
        return "tank"
    if any(k in lname for k in ("pipe", "main", "line", "conduit", "edge", "waterline")):
        return "pipeline"
    if any(k in lname for k in ("junction", "node", "manhole", "fitting")):
        return "junction"

    if any("line" in g for g in gtypes):
        return "pipeline"

    if any("point" in g for g in gtypes) or not gtypes:
        if any(k in cols for k in ("valve_id", "valve_type")):
            return "valve"
        if any(k in cols for k in ("pump_id", "head_gain")):
            return "pump"
        if any(k in cols for k in ("tank_id", "reservoir_id")):
            return "tank"
        for row in sample_attrs[:10]:
            joined = " ".join(str(v).lower() for v in row.values() if v is not None)
            if "valve" in joined:
                return "valve"
            if "pump" in joined:
                return "pump"
            if "reservoir" in joined:
                return "reservoir"
            if "tank" in joined:
                return "tank"
        return "junction"

    return "unknown"


def _resolve_crs(
    crs_input: Any,
    declared_crs: str | None = None,
) -> tuple[CRS | None, CrsStatus, str | None, str | None, str | None]:
    """Attempt to resolve a pyproj CRS without silently guessing unknown CRS."""
    candidate = declared_crs or crs_input
    if candidate is None:
        return None, "missing", None, None, None

    if isinstance(candidate, str) and candidate.strip().lower() in ("", "unknown", "none", "null"):
        return None, "missing", None, None, None

    try:
        crs = CRS.from_user_input(candidate)
        epsg = crs.to_epsg()
        epsg_str = f"EPSG:{epsg}" if epsg else None
        units = crs.axis_info[0].unit_name if crs.axis_info else None
        return crs, "known", str(candidate)[:160], epsg_str, units
    except Exception:
        return None, "unknown", str(candidate)[:160], None, None


def _coords_look_wgs84(geom: BaseGeometry) -> bool:
    """Check if geometry coordinates fall within valid WGS84 lon/lat ranges."""
    if geom.is_empty:
        return True
    minx, miny, maxx, maxy = geom.bounds
    return -180.0 <= minx <= 180.0 and -180.0 <= maxx <= 180.0 and -90.0 <= miny <= 90.0 and -90.0 <= maxy <= 90.0


def _transform_geom_to_wgs84(
    geom: BaseGeometry,
    src_crs: CRS,
) -> BaseGeometry:
    """Transform a Shapely geometry into WGS84 (EPSG:4326) with always_xy=True."""
    epsg = src_crs.to_epsg()
    if epsg == 4326:
        return geom
    transformer = Transformer.from_crs(src_crs, CRS.from_epsg(4326), always_xy=True)

    def _tx_coords(coords: Any) -> list[list[float]]:
        out: list[list[float]] = []
        for pt in coords:
            lon, lat = transformer.transform(pt[0], pt[1])
            out.append([round(float(lon), 7), round(float(lat), 7)])
        return out

    if geom.geom_type == "Point":
        lon, lat = transformer.transform(geom.x, geom.y)
        return Point(round(float(lon), 7), round(float(lat), 7))
    if geom.geom_type == "LineString":
        return LineString(_tx_coords(geom.coords))
    if geom.geom_type == "MultiLineString":
        return MultiLineString([_tx_coords(part.coords) for part in geom.geoms])
    # Fallback using shapely transform
    from shapely.ops import transform as shapely_transform

    return shapely_transform(transformer.transform, geom)


def _compute_length_m(
    geom_raw: BaseGeometry | None,
    geom_wgs84: BaseGeometry | None,
    src_crs: CRS | None,
    crs_status: CrsStatus,
) -> tuple[float | None, str]:
    """Compute metric pipeline length only when CRS & units make it valid."""
    if geom_raw is None or geom_raw.is_empty:
        return None, "unavailable_unknown_crs"
    if geom_raw.geom_type not in ("LineString", "MultiLineString"):
        return None, "unavailable_unknown_crs"
    if crs_status != "known" or src_crs is None:
        return None, "unavailable_unknown_crs"

    if src_crs.is_projected and src_crs.axis_info:
        factor = src_crs.axis_info[0].unit_conversion_factor or 1.0
        return round(float(geom_raw.length) * float(factor), 2), "computed_metric"

    if geom_wgs84 is not None:
        try:
            length = GEOD_WGS84.geometry_length(geom_wgs84)
            return round(abs(float(length)), 2), "computed_metric"
        except Exception:
            return None, "unavailable_unknown_crs"

    return None, "unavailable_unknown_crs"


def _extract_coords_payload(geom: BaseGeometry | None) -> Any:
    if geom is None or geom.is_empty:
        return None
    if geom.geom_type == "Point":
        return [float(geom.x), float(geom.y)]
    if geom.geom_type == "LineString":
        return [[float(c[0]), float(c[1])] for c in geom.coords]
    if geom.geom_type == "MultiLineString":
        return [[[float(c[0]), float(c[1])] for c in part.coords] for part in geom.geoms]
    return mapping(geom).get("coordinates")


def _build_layer_from_records(
    layer_name: str,
    source_file: str,
    fmt: str,
    records: list[tuple[str, BaseGeometry | None, dict[str, Any]]],
    src_crs: CRS | None,
    crs_status: CrsStatus,
    crs_raw: str | None,
    crs_epsg: str | None,
    crs_units: str | None,
    warnings: list[str] | None = None,
) -> ParsedLayerData:
    layer_warnings = list(warnings or [])
    geom_types: list[str] = []
    col_set: list[str] = []
    seen_cols: set[str] = set()
    valid_count = 0
    invalid_count = 0
    empty_count = 0
    sample_attrs: list[dict[str, Any]] = []

    for _, geom, attrs in records:
        sample_attrs.append(attrs)
        for k in attrs:
            if k not in seen_cols:
                seen_cols.add(k)
                col_set.append(k)
        if geom is None or geom.is_empty:
            empty_count += 1
        else:
            if geom.geom_type not in geom_types:
                geom_types.append(geom.geom_type)
            if geom.is_valid:
                valid_count += 1
            else:
                invalid_count += 1

    role = infer_asset_role(layer_name, geom_types, col_set, sample_attrs)

    if crs_status == "missing":
        layer_warnings.append(
            f"Layer '{layer_name}' has no Coordinate Reference System (CRS); WGS84 projection and metric length calculation are withheld."
        )
    elif crs_status == "unknown":
        layer_warnings.append(
            f"Layer '{layer_name}' has an unrecognized CRS ({crs_raw}); coordinates cannot be safely projected to WGS84."
        )

    parsed_features: list[ParsedFeature] = []
    for fid, geom, attrs in records:
        if geom is None or geom.is_empty:
            parsed_features.append(
                ParsedFeature(
                    feature_id=fid,
                    layer_name=layer_name,
                    source_file=source_file,
                    role=role,
                    geom_raw=None,
                    geom_wgs84=None,
                    geometry_type="Empty" if geom is not None else "None",
                    is_valid=False,
                    invalid_reason="Missing or empty geometry",
                    crs_status=crs_status,
                    length_m=None,
                    length_status="unavailable_unknown_crs",
                    attributes=attrs,
                )
            )
            continue

        is_valid = bool(geom.is_valid)
        reason = None if is_valid else explain_validity(geom)

        geom_wgs84: BaseGeometry | None = None
        if crs_status == "known" and src_crs is not None:
            try:
                geom_wgs84 = _transform_geom_to_wgs84(geom, src_crs)
            except Exception as exc:
                is_valid = False
                reason = f"CRS transformation error: {exc}"

        length_m, length_status = _compute_length_m(geom, geom_wgs84, src_crs, crs_status)

        parsed_features.append(
            ParsedFeature(
                feature_id=fid,
                layer_name=layer_name,
                source_file=source_file,
                role=role,
                geom_raw=geom,
                geom_wgs84=geom_wgs84,
                geometry_type=geom.geom_type,
                is_valid=is_valid,
                invalid_reason=reason,
                crs_status=crs_status,
                length_m=length_m,
                length_status=length_status,
                attributes=attrs,
            )
        )

    summary = LayerSummary(
        layer_name=layer_name,
        source_file=source_file,
        format=fmt,
        geometry_types=geom_types,
        attribute_columns=col_set,
        feature_count=len(records),
        valid_geometry_count=valid_count,
        invalid_geometry_count=invalid_count,
        empty_geometry_count=empty_count,
        crs_raw=crs_raw,
        crs_epsg=crs_epsg,
        crs_status=crs_status,
        crs_units=crs_units,
        inferred_role=role,
        warnings=layer_warnings,
    )
    return ParsedLayerData(summary=summary, features=parsed_features)


def parse_geojson_bytes(
    data: bytes,
    file_name: str,
    declared_crs: str | None = None,
) -> list[ParsedLayerData]:
    """Parse GeoJSON bytes into layer data without fabricating missing CRS."""
    payload = json.loads(data.decode("utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("GeoJSON root must be a JSON object.")

    explicit_crs_present = "crs" in payload
    raw_crs_val = None
    if explicit_crs_present:
        crs_obj = payload.get("crs")
        if crs_obj is None:
            raw_crs_val = "unknown"
        elif isinstance(crs_obj, dict):
            raw_crs_val = (
                crs_obj.get("properties", {}).get("name")
                or crs_obj.get("name")
                or "unknown"
            )
        else:
            raw_crs_val = str(crs_obj)

    gtype = payload.get("type")
    raw_features: list[dict[str, Any]] = []
    if gtype == "FeatureCollection":
        raw_features = payload.get("features") or []
    elif gtype == "Feature":
        raw_features = [payload]
    elif "coordinates" in payload:
        raw_features = [{"type": "Feature", "geometry": payload, "properties": {}}]
    else:
        raise ValueError(f"Unsupported GeoJSON type: {gtype!r}")

    records: list[tuple[str, BaseGeometry | None, dict[str, Any]]] = []
    first_valid_geom: BaseGeometry | None = None

    for idx, feat in enumerate(raw_features):
        props = dict(feat.get("properties") or {})
        fid = str(feat.get("id") or props.get("id") or props.get("pipe_id") or f"GJ-{idx + 1}")
        geom_dict = feat.get("geometry")
        geom: BaseGeometry | None = None
        if geom_dict is not None:
            try:
                geom = shape(geom_dict)
                if first_valid_geom is None and not geom.is_empty:
                    first_valid_geom = geom
            except Exception:
                geom = None
        records.append((fid, geom, props))

    warnings: list[str] = []
    if declared_crs:
        src_crs, crs_status, crs_raw, crs_epsg, crs_units = _resolve_crs(
            declared_crs, declared_crs
        )
    elif explicit_crs_present:
        src_crs, crs_status, crs_raw, crs_epsg, crs_units = _resolve_crs(raw_crs_val)
    else:
        # RFC 7946 defaults to EPSG:4326 ONLY if coordinates are actually within WGS84 degree range
        if first_valid_geom is not None and not _coords_look_wgs84(first_valid_geom):
            src_crs, crs_status, crs_raw, crs_epsg, crs_units = (
                None,
                "missing",
                None,
                None,
                None,
            )
            warnings.append(
                "GeoJSON omitted 'crs' metadata and contains non-degree coordinates; CRS marked missing."
            )
        else:
            src_crs, crs_status, crs_raw, crs_epsg, crs_units = _resolve_crs("EPSG:4326")

    layer_name = Path(file_name).stem
    return [
        _build_layer_from_records(
            layer_name=layer_name,
            source_file=file_name,
            fmt="GeoJSON",
            records=records,
            src_crs=src_crs,
            crs_status=crs_status,
            crs_raw=crs_raw,
            crs_epsg=crs_epsg,
            crs_units=crs_units,
            warnings=warnings,
        )
    ]


def parse_shapefile_bundle(
    shp_path: Path,
    shx_path: Path,
    dbf_path: Path,
    prj_path: Path | None,
    display_name: str,
    declared_crs: str | None = None,
) -> list[ParsedLayerData]:
    """Parse a Shapefile bundle (.shp + .shx + .dbf + optional .prj) using pyshp."""
    prj_text = prj_path.read_text(encoding="utf-8", errors="ignore").strip() if prj_path and prj_path.exists() else None
    src_crs, crs_status, crs_raw, crs_epsg, crs_units = _resolve_crs(prj_text, declared_crs)

    with (
        shp_path.open("rb") as shp_f,
        shx_path.open("rb") as shx_f,
        dbf_path.open("rb") as dbf_f,
    ):
        reader = shapefile.Reader(shp=shp_f, shx=shx_f, dbf=dbf_f)
        field_names = [f[0] for f in reader.fields[1:]]
        records: list[tuple[str, BaseGeometry | None, dict[str, Any]]] = []

        for idx, sr in enumerate(reader.iterShapeRecords()):
            attrs = dict(zip(field_names, sr.record))
            fid = str(attrs.get("id") or attrs.get("pipe_id") or attrs.get("PIPE_ID") or f"SHP-{idx + 1}")
            geom: BaseGeometry | None = None
            if sr.shape.shapeType != shapefile.NULL:
                try:
                    geom = shape(sr.shape.__geo_interface__)
                except Exception:
                    geom = None
            records.append((fid, geom, attrs))

    return [
        _build_layer_from_records(
            layer_name=shp_path.stem,
            source_file=display_name,
            fmt="Shapefile",
            records=records,
            src_crs=src_crs,
            crs_status=crs_status,
            crs_raw=crs_raw,
            crs_epsg=crs_epsg,
            crs_units=crs_units,
        )
    ]


def parse_kml_bytes(data: bytes, file_name: str) -> list[ParsedLayerData]:
    """Parse OGC KML (.kml) placemarks into layers (KML coordinates are EPSG:4326)."""
    root = ET.fromstring(data)
    src_crs, crs_status, crs_raw, crs_epsg, crs_units = _resolve_crs("EPSG:4326")

    def _parse_coord_seq(text: str) -> list[tuple[float, float]]:
        pts: list[tuple[float, float]] = []
        for token in text.strip().split():
            parts = token.split(",")
            if len(parts) >= 2:
                pts.append((float(parts[0]), float(parts[1])))
        return pts

    def _geom_from_placemark(pm: ET.Element) -> BaseGeometry | None:
        lines: list[LineString] = []
        points: list[Point] = []
        for elem in pm.iter():
            tag = _local_tag(elem.tag)
            if tag == "Point":
                coord_el = next((c for c in elem.iter() if _local_tag(c.tag) == "coordinates"), None)
                if coord_el is not None and coord_el.text:
                    pts = _parse_coord_seq(coord_el.text)
                    if pts:
                        points.append(Point(pts[0]))
            elif tag == "LineString":
                coord_el = next((c for c in elem.iter() if _local_tag(c.tag) == "coordinates"), None)
                if coord_el is not None and coord_el.text:
                    pts = _parse_coord_seq(coord_el.text)
                    if len(pts) >= 2:
                        lines.append(LineString(pts))
        if len(lines) == 1:
            return lines[0]
        if len(lines) > 1:
            return MultiLineString(lines)
        if points:
            return points[0]
        return None

    folders = [el for el in root.iter() if _local_tag(el.tag) == "Folder"]
    containers = folders if folders else [root]
    parsed_layers: list[ParsedLayerData] = []

    for c_idx, container in enumerate(containers):
        folder_name_el = next(
            (child for child in container if _local_tag(child.tag) == "name"),
            None,
        )
        layer_name = (
            folder_name_el.text.strip()
            if folder_name_el is not None and folder_name_el.text
            else f"{Path(file_name).stem}_{c_idx + 1}"
        )
        placemarks = (
            [child for child in container if _local_tag(child.tag) == "Placemark"]
            if folders
            else [el for el in container.iter() if _local_tag(el.tag) == "Placemark"]
        )
        if not placemarks:
            continue

        records: list[tuple[str, BaseGeometry | None, dict[str, Any]]] = []
        for p_idx, pm in enumerate(placemarks):
            attrs: dict[str, Any] = {}
            for child in pm:
                ctag = _local_tag(child.tag)
                if ctag == "name" and child.text:
                    attrs["name"] = child.text.strip()
                elif ctag == "description" and child.text:
                    attrs["description"] = child.text.strip()
                elif ctag == "ExtendedData":
                    for data_el in child.iter():
                        dtag = _local_tag(data_el.tag)
                        if dtag in ("Data", "SimpleData"):
                            key = data_el.attrib.get("name")
                            val_el = next(
                                (v for v in data_el if _local_tag(v.tag) == "value"),
                                None,
                            )
                            val = val_el.text if val_el is not None else data_el.text
                            if key:
                                attrs[key] = val.strip() if isinstance(val, str) else val

            geom = _geom_from_placemark(pm)
            fid = str(attrs.get("id") or attrs.get("pipe_id") or attrs.get("name") or f"KML-{p_idx + 1}")
            records.append((fid, geom, attrs))

        parsed_layers.append(
            _build_layer_from_records(
                layer_name=layer_name,
                source_file=file_name,
                fmt="KML",
                records=records,
                src_crs=src_crs,
                crs_status=crs_status,
                crs_raw=crs_raw,
                crs_epsg=crs_epsg,
                crs_units=crs_units,
            )
        )

    return parsed_layers


def _decode_gpkg_wkb(blob: bytes) -> BaseGeometry | None:
    """Decode a GeoPackage Binary (GPB) geometry blob into a Shapely geometry."""
    if not blob or len(blob) < 8 or blob[0:2] != b"GP":
        return None
    flags = blob[3]
    empty_flag = (flags >> 4) & 0x01
    if empty_flag:
        return Point()  # Empty marker
    env_ind = (flags >> 1) & 0x07
    env_bytes = GPKG_ENVELOPE_BYTES.get(env_ind, 0)
    wkb_offset = 8 + env_bytes
    if wkb_offset >= len(blob):
        return None
    return shapely_wkb.loads(blob[wkb_offset:])


def parse_gpkg_file(
    gpkg_path: Path,
    display_name: str,
    declared_crs: str | None = None,
) -> list[ParsedLayerData]:
    """Parse OGC GeoPackage (.gpkg) feature tables via Python sqlite3 + Shapely WKB."""
    conn = sqlite3.connect(f"file:{gpkg_path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    parsed_layers: list[ParsedLayerData] = []
    try:
        rows = conn.execute(
            """
            SELECT c.table_name, c.srs_id, gc.column_name
            FROM gpkg_contents c
            JOIN gpkg_geometry_columns gc ON c.table_name = gc.table_name
            WHERE c.data_type = 'features'
            """
        ).fetchall()

        srs_rows = conn.execute(
            "SELECT srs_id, organization, organization_coordsys_id, definition FROM gpkg_spatial_ref_sys"
        ).fetchall()
        srs_map = {r["srs_id"]: r for r in srs_rows}

        for layer_row in rows:
            tname = layer_row["table_name"]
            geom_col = layer_row["column_name"]
            srs_id = layer_row["srs_id"]

            srs_def = None
            if srs_id is not None and srs_id not in (-1, 0, 999999):
                srs_info = srs_map.get(srs_id)
                if srs_info:
                    org = srs_info["organization"]
                    org_id = srs_info["organization_coordsys_id"]
                    if org and org_id and org.upper() == "EPSG" and int(org_id) > 0:
                        srs_def = f"EPSG:{org_id}"
                    elif srs_info["definition"] and srs_info["definition"].lower() != "undefined":
                        srs_def = srs_info["definition"]

            src_crs, crs_status, crs_raw, crs_epsg, crs_units = _resolve_crs(
                srs_def, declared_crs
            )

            # Safe quoted identifier for table read
            safe_table = '"' + tname.replace('"', '""') + '"'
            cur = conn.execute(f"SELECT * FROM {safe_table}")
            col_names = [d[0] for d in cur.description]
            records: list[tuple[str, BaseGeometry | None, dict[str, Any]]] = []

            for idx, feat_row in enumerate(cur.fetchall()):
                attrs: dict[str, Any] = {}
                geom: BaseGeometry | None = None
                for col in col_names:
                    val = feat_row[col]
                    if col == geom_col:
                        if isinstance(val, (bytes, bytearray, memoryview)):
                            try:
                                geom = _decode_gpkg_wkb(bytes(val))
                            except Exception:
                                geom = None
                    else:
                        attrs[col] = val

                fid = str(attrs.get("id") or attrs.get("pipe_id") or attrs.get("fid") or f"GPKG-{idx + 1}")
                records.append((fid, geom, attrs))

            parsed_layers.append(
                _build_layer_from_records(
                    layer_name=tname,
                    source_file=display_name,
                    fmt="GeoPackage",
                    records=records,
                    src_crs=src_crs,
                    crs_status=crs_status,
                    crs_raw=crs_raw,
                    crs_epsg=crs_epsg,
                    crs_units=crs_units,
                )
            )
    finally:
        conn.close()

    return parsed_layers


def _find_col(headers: list[str], candidates: tuple[str, ...]) -> str | None:
    lower_map = {h.strip().lower(): h for h in headers}
    for c in candidates:
        if c in lower_map:
            return lower_map[c]
    return None


def _to_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def parse_tabular_rows(
    rows: list[dict[str, Any]],
    file_name: str,
    fmt: str,
    declared_crs: str | None = None,
) -> list[ParsedLayerData]:
    """Parse CSV or XLSX asset register rows into geometries and attributes."""
    if not rows:
        return [
            _build_layer_from_records(
                layer_name=Path(file_name).stem,
                source_file=file_name,
                fmt=fmt,
                records=[],
                src_crs=None,
                crs_status="missing",
                crs_raw=None,
                crs_epsg=None,
                crs_units=None,
                warnings=[f"File '{file_name}' contains no data rows."],
            )
        ]

    headers = list(rows[0].keys())
    wkt_col = _find_col(headers, ("wkt", "geometry", "geom"))
    lon_col = _find_col(headers, ("lon", "lng", "longitude", "long"))
    lat_col = _find_col(headers, ("lat", "latitude"))
    x_col = _find_col(headers, ("x", "easting", "coord_x"))
    y_col = _find_col(headers, ("y", "northing", "coord_y"))
    sx_col = _find_col(headers, ("start_x", "start_lon", "x1", "from_x"))
    sy_col = _find_col(headers, ("start_y", "start_lat", "y1", "from_y"))
    ex_col = _find_col(headers, ("end_x", "end_lon", "x2", "to_x"))
    ey_col = _find_col(headers, ("end_y", "end_lat", "y2", "to_y"))
    crs_col = _find_col(headers, ("crs", "epsg", "srid"))

    row_crs_val = next(
        (str(r[crs_col]).strip() for r in rows if crs_col and r.get(crs_col)),
        None,
    )

    records: list[tuple[str, BaseGeometry | None, dict[str, Any]]] = []
    sample_geom: BaseGeometry | None = None

    for idx, row in enumerate(rows):
        attrs = {k: v for k, v in row.items() if k is not None}
        fid = str(
            attrs.get("pipe_id")
            or attrs.get("id")
            or attrs.get("asset_id")
            or attrs.get("node_id")
            or f"ROW-{idx + 1}"
        )
        geom: BaseGeometry | None = None

        if wkt_col and row.get(wkt_col):
            try:
                geom = shapely_wkt.loads(str(row[wkt_col]))
            except Exception:
                geom = None
        elif sx_col and sy_col and ex_col and ey_col:
            sx, sy = _to_float(row.get(sx_col)), _to_float(row.get(sy_col))
            ex, ey = _to_float(row.get(ex_col)), _to_float(row.get(ey_col))
            if sx is not None and sy is not None and ex is not None and ey is not None:
                geom = LineString([(sx, sy), (ex, ey)])
        elif lon_col and lat_col:
            lx, ly = _to_float(row.get(lon_col)), _to_float(row.get(lat_col))
            if lx is not None and ly is not None:
                geom = Point(lx, ly)
        elif x_col and y_col:
            px, py = _to_float(row.get(x_col)), _to_float(row.get(y_col))
            if px is not None and py is not None:
                geom = Point(px, py)

        if sample_geom is None and geom is not None and not geom.is_empty:
            sample_geom = geom
        records.append((fid, geom, attrs))

    warnings: list[str] = []
    if declared_crs or row_crs_val:
        src_crs, crs_status, crs_raw, crs_epsg, crs_units = _resolve_crs(
            row_crs_val, declared_crs
        )
    elif (lon_col and lat_col) or (sx_col and "lon" in sx_col.lower()):
        if sample_geom is not None and _coords_look_wgs84(sample_geom):
            src_crs, crs_status, crs_raw, crs_epsg, crs_units = _resolve_crs("EPSG:4326")
        else:
            src_crs, crs_status, crs_raw, crs_epsg, crs_units = (None, "missing", None, None, None)
            warnings.append("Tabular coordinates exceed WGS84 bounds and no CRS column was provided.")
    else:
        src_crs, crs_status, crs_raw, crs_epsg, crs_units = (None, "missing", None, None, None)

    return [
        _build_layer_from_records(
            layer_name=Path(file_name).stem,
            source_file=file_name,
            fmt=fmt,
            records=records,
            src_crs=src_crs,
            crs_status=crs_status,
            crs_raw=crs_raw,
            crs_epsg=crs_epsg,
            crs_units=crs_units,
            warnings=warnings,
        )
    ]


def parse_csv_bytes(
    data: bytes, file_name: str, declared_crs: str | None = None
) -> list[ParsedLayerData]:
    text = data.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    rows = [dict(r) for r in reader]
    return parse_tabular_rows(rows, file_name, "CSV", declared_crs=declared_crs)


def parse_xlsx_bytes(
    data: bytes, file_name: str, declared_crs: str | None = None
) -> list[ParsedLayerData]:
    wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    ws = wb.active
    rows_iter = ws.iter_rows(values_only=True)
    headers_raw = next(rows_iter, None)
    if not headers_raw:
        return parse_tabular_rows([], file_name, "XLSX", declared_crs=declared_crs)
    headers = [str(h).strip() if h is not None else f"col_{i}" for i, h in enumerate(headers_raw)]
    rows: list[dict[str, Any]] = []
    for values in rows_iter:
        if all(v is None for v in values):
            continue
        rows.append(dict(zip(headers, values)))
    return parse_tabular_rows(rows, file_name, "XLSX", declared_crs=declared_crs)


def _is_safe_archive_member(info: zipfile.ZipInfo) -> tuple[bool, str | None]:
    """Validate ZIP entry against path traversal, absolute paths, and symlinks."""
    name = info.filename
    if not name or name.startswith(("/", "\\")) or ":" in name:
        return False, f"Unsafe archive path '{name}' rejected."
    parts = re.split(r"[/\\]+", name)
    if any(part == ".." for part in parts):
        return False, f"Path traversal detected in archive entry '{name}'."
    mode = (info.external_attr >> 16) & 0o170000
    if mode == 0o120000:
        return False, f"Symlink entry '{name}' rejected for security."
    return True, None


def safe_extract_zip(zip_bytes: bytes, dest_dir: Path) -> tuple[list[Path], list[FileProcessResult]]:
    """Safely extract a ZIP archive into dest_dir with size & traversal checks."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    extracted: list[Path] = []
    errors: list[FileProcessResult] = []
    total_uncompressed = 0

    try:
        zf = zipfile.ZipFile(io.BytesIO(zip_bytes))
    except zipfile.BadZipFile:
        return [], [
            FileProcessResult(
                file_name="archive.zip",
                format="ZIP",
                size_bytes=len(zip_bytes),
                status="error",
                message="Invalid or corrupted ZIP archive.",
            )
        ]

    with zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            ok, reason = _is_safe_archive_member(info)
            if not ok:
                errors.append(
                    FileProcessResult(
                        file_name=info.filename,
                        format="ZIP_ENTRY",
                        size_bytes=info.file_size,
                        status="error",
                        message=reason or "Unsafe ZIP entry.",
                    )
                )
                continue

            total_uncompressed += info.file_size
            if total_uncompressed > settings.max_zip_uncompressed_bytes:
                errors.append(
                    FileProcessResult(
                        file_name=info.filename,
                        format="ZIP_ENTRY",
                        size_bytes=info.file_size,
                        status="error",
                        message="Archive uncompressed size exceeds safety limit.",
                    )
                )
                break

            target_path = (dest_dir / info.filename).resolve()
            if not str(target_path).startswith(str(dest_dir.resolve())):
                errors.append(
                    FileProcessResult(
                        file_name=info.filename,
                        format="ZIP_ENTRY",
                        size_bytes=info.file_size,
                        status="error",
                        message="Archive path resolved outside extraction root.",
                    )
                )
                continue

            target_path.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info, "r") as src, target_path.open("wb") as dst:
                written = 0
                while True:
                    chunk = src.read(65536)
                    if not chunk:
                        break
                    written += len(chunk)
                    if written > settings.max_upload_file_bytes:
                        raise ValueError(
                            f"Archive entry '{info.filename}' exceeds single-file size limit."
                        )
                    dst.write(chunk)
            extracted.append(target_path)

    return extracted, errors


def ingest_uploaded_files(
    uploaded_files: list[tuple[str, bytes]],
    work_dir: Path,
    declared_crs: str | None = None,
) -> tuple[list[ParsedLayerData], list[FileProcessResult]]:
    """Process one or more uploaded GIS/tabular/ZIP files into parsed layers."""
    work_dir.mkdir(parents=True, exist_ok=True)
    layers: list[ParsedLayerData] = []
    results: list[FileProcessResult] = []
    standalone_paths: list[tuple[Path, str, int]] = []

    for orig_name, raw_bytes in uploaded_files:
        safe_name = Path(orig_name).name
        ext = Path(safe_name).suffix.lower()
        size = len(raw_bytes)

        if size == 0:
            results.append(
                FileProcessResult(
                    file_name=safe_name,
                    format=ext.lstrip(".").upper() or "UNKNOWN",
                    size_bytes=0,
                    status="error",
                    message=f"File '{safe_name}' is empty (0 bytes).",
                )
            )
            continue

        if size > settings.max_upload_file_bytes:
            results.append(
                FileProcessResult(
                    file_name=safe_name,
                    format=ext.lstrip(".").upper() or "UNKNOWN",
                    size_bytes=size,
                    status="error",
                    message=f"File '{safe_name}' exceeds {settings.max_upload_file_bytes // (1024 * 1024)} MB limit.",
                )
            )
            continue

        if ext in UNSUPPORTED_CAD_EXTENSIONS:
            results.append(
                FileProcessResult(
                    file_name=safe_name,
                    format=ext.lstrip(".").upper(),
                    size_bytes=size,
                    status="unsupported",
                    message=(
                        f"{ext.upper()} engineering drawings are not directly parsed in Milestone 2; "
                        "convert to GeoJSON, Shapefile (.zip), GeoPackage, or EPANET (.inp) first."
                    ),
                )
            )
            continue

        if ext == ".zip":
            extract_dir = work_dir / f"zip_{Path(safe_name).stem}"
            extracted_files, zip_errors = safe_extract_zip(raw_bytes, extract_dir)
            results.extend(zip_errors)
            if not extracted_files and not zip_errors:
                results.append(
                    FileProcessResult(
                        file_name=safe_name,
                        format="ZIP",
                        size_bytes=size,
                        status="error",
                        message=f"Archive '{safe_name}' contains no files.",
                    )
                )
            for ep in extracted_files:
                standalone_paths.append((ep, f"{safe_name}:{ep.name}", ep.stat().st_size))
        else:
            dest = work_dir / safe_name
            dest.write_bytes(raw_bytes)
            standalone_paths.append((dest, safe_name, size))

    # Group Shapefile bundles (.shp + .shx + .dbf + optional .prj) by (parent, stem)
    shp_stems: dict[tuple[Path, str], dict[str, Path]] = {}
    consumed_paths: set[Path] = set()

    for path, _, _ in standalone_paths:
        ext = path.suffix.lower()
        if ext in (".shp", ".shx", ".dbf", ".prj", ".cpg"):
            key = (path.parent, path.stem.lower())
            shp_stems.setdefault(key, {})[ext] = path
            consumed_paths.add(path)

    for (parent, _), bundle in shp_stems.items():
        if ".shp" in bundle:
            shp_p = bundle[".shp"]
            if ".shx" not in bundle or ".dbf" not in bundle:
                results.append(
                    FileProcessResult(
                        file_name=shp_p.name,
                        format="Shapefile",
                        size_bytes=shp_p.stat().st_size,
                        status="error",
                        message=(
                            f"Incomplete Shapefile '{shp_p.name}': a valid Shapefile upload must include "
                            ".shp, .shx, and .dbf together inside a .zip archive."
                        ),
                    )
                )
                continue
            try:
                parsed = parse_shapefile_bundle(
                    shp_path=shp_p,
                    shx_path=bundle[".shx"],
                    dbf_path=bundle[".dbf"],
                    prj_path=bundle.get(".prj"),
                    display_name=shp_p.name,
                    declared_crs=declared_crs,
                )
                layers.extend(parsed)
                results.append(
                    FileProcessResult(
                        file_name=shp_p.name,
                        format="Shapefile",
                        size_bytes=shp_p.stat().st_size,
                        status="processed",
                        message="Shapefile bundle parsed successfully.",
                        layers_detected=[l.summary.layer_name for l in parsed],
                    )
                )
            except Exception as exc:
                results.append(
                    FileProcessResult(
                        file_name=shp_p.name,
                        format="Shapefile",
                        size_bytes=shp_p.stat().st_size,
                        status="error",
                        message=f"Failed to parse Shapefile '{shp_p.name}': {exc}",
                    )
                )

    for path, display_name, size in standalone_paths:
        if path in consumed_paths:
            continue
        ext = path.suffix.lower()
        if ext in UNSUPPORTED_CAD_EXTENSIONS:
            results.append(
                FileProcessResult(
                    file_name=display_name,
                    format=ext.lstrip(".").upper(),
                    size_bytes=size,
                    status="unsupported",
                    message=(
                        f"{ext.upper()} engineering drawings require CAD/GIS conversion and are unsupported in Milestone 2."
                    ),
                )
            )
            continue

        if ext not in SUPPORTED_EXTENSIONS:
            results.append(
                FileProcessResult(
                    file_name=display_name,
                    format=ext.lstrip(".").upper() or "UNKNOWN",
                    size_bytes=size,
                    status="error",
                    message=f"Unsupported file format '{ext or 'none'}' for '{display_name}'.",
                )
            )
            continue

        try:
            raw = path.read_bytes()
            if ext in (".geojson", ".json"):
                parsed = parse_geojson_bytes(raw, display_name, declared_crs=declared_crs)
                fmt = "GeoJSON"
            elif ext == ".kml":
                parsed = parse_kml_bytes(raw, display_name)
                fmt = "KML"
            elif ext == ".gpkg":
                parsed = parse_gpkg_file(path, display_name, declared_crs=declared_crs)
                fmt = "GeoPackage"
            elif ext == ".csv":
                parsed = parse_csv_bytes(raw, display_name, declared_crs=declared_crs)
                fmt = "CSV"
            elif ext == ".xlsx":
                parsed = parse_xlsx_bytes(raw, display_name, declared_crs=declared_crs)
                fmt = "XLSX"
            else:
                parsed = []
                fmt = ext.upper()

            layers.extend(parsed)
            results.append(
                FileProcessResult(
                    file_name=display_name,
                    format=fmt,
                    size_bytes=size,
                    status="processed",
                    message=f"{fmt} parsed successfully.",
                    layers_detected=[l.summary.layer_name for l in parsed],
                )
            )
        except Exception as exc:
            results.append(
                FileProcessResult(
                    file_name=display_name,
                    format=ext.lstrip(".").upper(),
                    size_bytes=size,
                    status="error",
                    message=f"Failed to parse '{display_name}': {exc}",
                )
            )

    return layers, results


def to_geo_feature_items(layers: list[ParsedLayerData]) -> list[GeoFeatureItem]:
    """Convert internal parsed features into serializable GeoFeatureItem schemas."""
    items: list[GeoFeatureItem] = []
    for layer in layers:
        for feat in layer.features:
            items.append(
                GeoFeatureItem(
                    feature_id=feat.feature_id,
                    layer_name=feat.layer_name,
                    source_file=feat.source_file,
                    role=feat.role,
                    geometry_type=feat.geometry_type,
                    is_valid=feat.is_valid,
                    invalid_reason=feat.invalid_reason,
                    coordinates_wgs84=_extract_coords_payload(feat.geom_wgs84),
                    raw_coordinates=_extract_coords_payload(feat.geom_raw),
                    crs_status=feat.crs_status,
                    attributes=feat.attributes,
                )
            )
    return items
