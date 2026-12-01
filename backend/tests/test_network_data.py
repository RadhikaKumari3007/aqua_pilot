"""Automated tests for GIS data ingestion, network reconstruction, and readiness reporting."""

from __future__ import annotations

import io
import json
import sqlite3
import struct
import zipfile
from pathlib import Path

import openpyxl
import pytest
import shapefile
from fastapi.testclient import TestClient
from shapely.geometry import LineString

from app.core.config import settings
from app.main import app
from app.storage.sqlite_store import dataset_store


@pytest.fixture(autouse=True)
def isolated_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Isolate SQLite DB and upload temp directory for each test."""
    db_path = tmp_path / "test_aquapilot.db"
    up_dir = tmp_path / "uploads"
    monkeypatch.setattr(settings, "database_path", str(db_path))
    monkeypatch.setattr(settings, "upload_dir", str(up_dir))
    dataset_store.db_path = db_path


client = TestClient(app)


def _make_shapefile_zip(include_prj: bool = True) -> bytes:
    buf_shp = io.BytesIO()
    buf_shx = io.BytesIO()
    buf_dbf = io.BytesIO()

    writer = shapefile.Writer(shp=buf_shp, shx=buf_shx, dbf=buf_dbf, shapeType=shapefile.POLYLINE)
    writer.field("pipe_id", "C", size=20)
    writer.field("diameter", "N", size=10)
    writer.field("material", "C", size=20)

    # Projected UTM 43N coordinates near Mysuru (meters)
    writer.line([[[681000.0, 1361000.0], [681250.0, 1361000.0]]])
    writer.record("SHP-P1", 250, "Ductile Iron")
    writer.line([[[681250.5, 1361000.2], [681250.5, 1361200.0]]])
    writer.record("SHP-P2", 200, "HDPE")
    writer.close()

    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("mains.shp", buf_shp.getvalue())
        zf.writestr("mains.shx", buf_shx.getvalue())
        zf.writestr("mains.dbf", buf_dbf.getvalue())
        if include_prj:
            # WGS 84 / UTM zone 43N WKT
            wkt = (
                'PROJCS["WGS 84 / UTM zone 43N",GEOGCS["WGS 84",DATUM["WGS_1984",'
                'SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],'
                'UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],'
                'PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",75],'
                'PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],'
                'PARAMETER["false_northing",0],UNIT["metre",1]]'
            )
            zf.writestr("mains.prj", wkt)
    return zip_buf.getvalue()


def _make_gpkg_bytes(tmp_path: Path) -> bytes:
    gpkg_path = tmp_path / "sample.gpkg"
    conn = sqlite3.connect(gpkg_path)
    conn.execute(
        "CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT, srs_id INTEGER PRIMARY KEY, organization TEXT, organization_coordsys_id INTEGER, definition TEXT, description TEXT)"
    )
    conn.execute(
        "INSERT INTO gpkg_spatial_ref_sys VALUES ('WGS 84', 4326, 'EPSG', 4326, 'GEOGCS[\"WGS 84\"]', '')"
    )
    conn.execute(
        "CREATE TABLE gpkg_contents (table_name TEXT PRIMARY KEY, data_type TEXT, identifier TEXT, description TEXT, last_change TEXT, min_x REAL, min_y REAL, max_x REAL, max_y REAL, srs_id INTEGER)"
    )
    conn.execute(
        "CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, geometry_type_name TEXT, srs_id INTEGER, z INTEGER, m INTEGER)"
    )
    conn.execute(
        "INSERT INTO gpkg_contents VALUES ('pipes_layer', 'features', 'pipes_layer', '', '', 76.6, 12.2, 76.7, 12.4, 4326)"
    )
    conn.execute(
        "INSERT INTO gpkg_geometry_columns VALUES ('pipes_layer', 'geom', 'LINESTRING', 4326, 0, 0)"
    )
    conn.execute(
        "CREATE TABLE pipes_layer (fid INTEGER PRIMARY KEY, geom BLOB, pipe_id TEXT, diameter_mm REAL, material TEXT)"
    )
    wkb = LineString([(76.64, 12.30), (76.65, 12.30)]).wkb
    gpb = b"GP" + struct.pack("<BBI", 0, 1, 4326) + wkb
    conn.execute("INSERT INTO pipes_layer VALUES (1, ?, 'GPKG-P1', 300, 'DI')", (gpb,))
    conn.commit()
    conn.close()
    return gpkg_path.read_bytes()


def test_1_valid_geojson_pipeline_lines_and_endpoints() -> None:
    """Test 1: Valid GeoJSON containing pipeline lines with explicit & spatial connectivity."""
    geojson = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "pipe_id": "P-01",
                    "start_node": "J-1",
                    "end_node": "J-2",
                    "diameter_mm": 250,
                    "material": "Ductile Iron",
                },
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[76.6400, 12.3000], [76.6420, 12.3000]],
                },
            },
            {
                "type": "Feature",
                "properties": {
                    "pipe_id": "P-02",
                    "start_node": "J-2",
                    "end_node": "J-3",
                    "diameter_mm": 200,
                    "material": "HDPE",
                },
                "geometry": {
                    "type": "LineString",
                    "coordinates": [[76.6420, 12.3000], [76.6420, 12.3020]],
                },
            },
        ],
    }

    resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("pipelines.geojson", json.dumps(geojson).encode(), "application/geo+json"))],
        data={"dataset_name": "GeoJSON Test"},
    )
    assert resp.status_code == 200
    body = resp.json()

    assert body["readiness"]["pipeline_count"] == 2
    assert body["readiness"]["confirmed_connections"] == 2
    assert body["readiness"]["disconnected_components"] == 1
    assert body["readiness"]["missing_diameters"] == 0
    assert body["topology"]["coordinate_system"] == "EPSG:4326"
    assert body["topology"]["edges"][0]["length_m"] > 200


def test_2_complete_zipped_shapefile_with_prj() -> None:
    """Test 2: Complete zipped Shapefile with .prj transforms to WGS84 and infers shared endpoint."""
    zip_bytes = _make_shapefile_zip(include_prj=True)
    resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("mains_utm.zip", zip_bytes, "application/zip"))],
        data={"spatial_tolerance_m": "1.5"},
    )
    assert resp.status_code == 200
    body = resp.json()

    assert body["readiness"]["pipeline_count"] == 2
    assert body["readiness"]["unknown_crs_layers"] == []
    assert body["topology"]["coordinate_system"] == "EPSG:4326"
    assert body["readiness"]["junction_count_inferred"] == 1
    assert body["readiness"]["inferred_connections"] >= 1
    assert body["topology"]["edges"][0]["length_m"] == pytest.approx(250.0, abs=1.0)


def test_3_dataset_with_valve_points_and_review() -> None:
    """Test 3: Multi-file upload with pipelines + valve points attaches valves and supports review."""
    pipes_gj = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"pipe_id": "P-10", "diameter_mm": 300, "material": "DI"},
                "geometry": {"type": "LineString", "coordinates": [[76.6400, 12.3000], [76.6420, 12.3000]]},
            },
            {
                "type": "Feature",
                "properties": {"pipe_id": "P-11", "diameter_mm": 250, "material": "DI"},
                "geometry": {"type": "LineString", "coordinates": [[76.642005, 12.300002], [76.6420, 12.3020]]},
            },
        ],
    }
    valves_gj = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"valve_id": "V-101", "status": "Open", "diameter_mm": 300},
                "geometry": {"type": "Point", "coordinates": [76.6410, 12.3000]},
            }
        ],
    }

    resp = client.post(
        "/api/network-data/upload",
        files=[
            ("files", ("pipes.geojson", json.dumps(pipes_gj).encode(), "application/geo+json")),
            ("files", ("valves.geojson", json.dumps(valves_gj).encode(), "application/geo+json")),
        ],
    )
    assert resp.status_code == 200
    body = resp.json()
    dataset_id = body["summary"]["dataset_id"]

    assert body["readiness"]["valve_count"] == 1
    assert body["topology"]["assets"][0]["id"] == "V-101"
    assert body["topology"]["assets"][0]["attached_edge_id"] == "P-10"
    assert len(body["topology"]["candidate_reviews"]) >= 1

    # Approve an inferred connection via API
    rev_id = body["topology"]["candidate_reviews"][0]["review_id"]
    rev_resp = client.post(
        f"/api/network-data/{dataset_id}/connections/review",
        json={"review_id": rev_id, "decision": "approve"},
    )
    assert rev_resp.status_code == 200
    rev_body = rev_resp.json()
    assert rev_body["topology"]["candidate_reviews"][0]["status"] == "approved"


def test_4_missing_pipe_attributes_not_invented() -> None:
    """Test 4: Missing pipe IDs, diameters, and materials are accurately reported, never invented."""
    gj = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"zone": "North"},
                "geometry": {"type": "LineString", "coordinates": [[76.64, 12.30], [76.641, 12.301]]},
            }
        ],
    }

    resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("pipes.geojson", json.dumps(gj).encode(), "application/geo+json"))],
    )
    assert resp.status_code == 200
    r = resp.json()["readiness"]
    edge = resp.json()["topology"]["edges"][0]

    assert r["missing_pipe_ids"] == 1
    assert r["missing_diameters"] == 1
    assert r["missing_materials"] == 1
    assert edge["diameter_mm"] is None
    assert edge["material"] is None
    assert "Pipe ID" in r["fields_requiring_manual_mapping"]
    assert "Diameter (mm)" in r["fields_requiring_manual_mapping"]


def test_5_disconnected_pipelines() -> None:
    """Test 5: Separate far-apart pipelines report disconnected ends and multiple components."""
    gj = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"pipe_id": "P-A"},
                "geometry": {"type": "LineString", "coordinates": [[76.60, 12.25], [76.61, 12.25]]},
            },
            {
                "type": "Feature",
                "properties": {"pipe_id": "P-B"},
                "geometry": {"type": "LineString", "coordinates": [[76.70, 12.35], [76.71, 12.35]]},
            },
        ],
    }

    resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("disconnected_pipes.geojson", json.dumps(gj).encode(), "application/geo+json"))],
    )
    assert resp.status_code == 200
    r = resp.json()["readiness"]
    assert r["disconnected_pipe_ends"] == 4
    assert r["disconnected_components"] == 2


def test_6_crossing_lines_must_not_connect() -> None:
    """Test 6: Crossing lines without shared endpoints or IDs must NOT connect."""
    gj = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"pipe_id": "CROSS-EW"},
                "geometry": {"type": "LineString", "coordinates": [[76.630, 12.300], [76.650, 12.300]]},
            },
            {
                "type": "Feature",
                "properties": {"pipe_id": "CROSS-NS"},
                "geometry": {"type": "LineString", "coordinates": [[76.640, 12.290], [76.640, 12.310]]},
            },
        ],
    }

    resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("crossing_pipes.geojson", json.dumps(gj).encode(), "application/geo+json"))],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["readiness"]["confirmed_connections"] == 0
    assert body["readiness"]["inferred_connections"] == 0
    assert body["readiness"]["junction_count_inferred"] == 0
    assert body["readiness"]["disconnected_components"] == 2


def test_7_invalid_and_unsupported_uploads_handled_safely() -> None:
    """Test 7: Invalid JSON, DWG CAD files, and zip path-traversal fail safely without 500."""
    bad_resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("corrupt.geojson", b"{not valid json", "application/geo+json"))],
    )
    assert bad_resp.status_code == 400

    dwg_resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("drawing.dwg", b"AC1027dummy", "application/acad"))],
    )
    assert dwg_resp.status_code == 400
    assert "DWG" in dwg_resp.json()["detail"]

    # Path traversal ZIP
    evil_zip = io.BytesIO()
    with zipfile.ZipFile(evil_zip, "w") as zf:
        zf.writestr("../../evil.geojson", b"{}")
    zip_resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("evil.zip", evil_zip.getvalue(), "application/zip"))],
    )
    assert zip_resp.status_code == 400
    assert "traversal" in zip_resp.json()["detail"].lower()


def test_8_missing_crs_never_silently_assumed() -> None:
    """Test 8: Shapefile missing .prj marks CRS missing and withholds WGS84 & metric length."""
    zip_no_prj = _make_shapefile_zip(include_prj=False)
    resp = client.post(
        "/api/network-data/upload",
        files=[("files", ("no_prj.zip", zip_no_prj, "application/zip"))],
    )
    assert resp.status_code == 200
    body = resp.json()

    assert body["readiness"]["unknown_crs_layers"] == ["mains"]
    assert body["topology"]["coordinate_system"] == "UNPROJECTED_LOCAL"
    assert body["topology"]["bounds_wgs84"] is None
    assert body["topology"]["edges"][0]["length_status"] == "unavailable_unknown_crs"
    assert body["topology"]["edges"][0]["length_m"] is None


def test_kml_gpkg_xlsx_and_dataset_isolation(tmp_path: Path) -> None:
    """Verify KML, GeoPackage, XLSX ingestion and separate dataset ID isolation."""
    kml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><Folder><name>pipes</name>'
        '<Placemark><name>K-1</name><LineString><coordinates>76.64,12.30,0 76.645,12.30,0</coordinates></LineString></Placemark>'
        '</Folder></Document></kml>'
    ).encode()
    r1 = client.post(
        "/api/network-data/upload",
        files=[("files", ("lines.kml", kml, "application/vnd.google-earth.kml+xml"))],
        data={"dataset_name": "KML Dataset"},
    )
    assert r1.status_code == 200
    id1 = r1.json()["summary"]["dataset_id"]

    gpkg_bytes = _make_gpkg_bytes(tmp_path)
    r2 = client.post(
        "/api/network-data/upload",
        files=[("files", ("net.gpkg", gpkg_bytes, "application/geopackage+sqlite3"))],
        data={"dataset_name": "GPKG Dataset"},
    )
    assert r2.status_code == 200
    id2 = r2.json()["summary"]["dataset_id"]
    assert id1 != id2

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "valves"
    ws.append(["valve_id", "lon", "lat", "status"])
    ws.append(["V-X1", 76.641, 12.301, "Closed"])
    xlsx_buf = io.BytesIO()
    wb.save(xlsx_buf)
    r3 = client.post(
        "/api/network-data/upload",
        files=[("files", ("valves.xlsx", xlsx_buf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))],
    )
    assert r3.status_code == 200
    assert r3.json()["readiness"]["valve_count"] == 1

    # Confirm all datasets remain isolated and retrievable
    list_resp = client.get("/api/network-data")
    assert list_resp.status_code == 200
    ids = {d["dataset_id"] for d in list_resp.json()}
    assert {id1, id2}.issubset(ids)
    assert client.get(f"/api/network-data/{id1}/summary").json()["dataset_name"] == "KML Dataset"
    assert client.get(f"/api/network-data/{id2}/readiness").json()["pipeline_count"] == 1
