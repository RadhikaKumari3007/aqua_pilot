"""EPANET .inp ASCII parser, readiness validator, and sample network loader."""

from __future__ import annotations

from collections import deque
from datetime import datetime, timezone
from pathlib import Path

from app.schemas.network_intelligence import (
    CriticalFacilityAsset,
    HydraulicJunction,
    HydraulicPipe,
    HydraulicReservoir,
    HydraulicValve,
    NetworkReadinessSummary,
    ParsedNetworkModel,
)

SAMPLE_INP_PATH = Path(__file__).with_name("sample_network.inp")
MAX_INP_BYTES = 2 * 1024 * 1024
MAX_INP_NODES = 600
MAX_INP_LINKS = 1200

# Flow conversion multipliers to Liters per Second (LPS)
FLOW_TO_LPS: dict[str, float] = {
    "LPS": 1.0,
    "LPM": 1.0 / 60.0,
    "MLD": 1000.0 / 86.4,
    "CMH": 1000.0 / 3600.0,
    "CMD": 1000.0 / 86400.0,
    "CFS": 28.3168,
    "GPM": 0.06309,
    "MGD": 43.8126,
    "IMGD": 52.6168,
    "AFD": 14.2764,
}


def _strip_comment(line: str) -> str:
    return line.split(";", 1)[0].strip()


def _safe_float(token: str | None) -> float | None:
    if token is None:
        return None
    try:
        return float(token)
    except ValueError:
        return None


def _check_wntr_available() -> bool:
    try:
        import wntr  # type: ignore # noqa: F401
        return True
    except ImportError:
        return False


def _detect_coordinate_hint(
    coords: dict[str, tuple[float, float]],
) -> str:
    if not coords:
        return "missing"
    xs = [pt[0] for pt in coords.values()]
    ys = [pt[1] for pt in coords.values()]
    if all(-180.0 <= x <= 180.0 for x in xs) and all(-90.0 <= y <= 90.0 for y in ys):
        # Differentiate genuine lon/lat bounds from typical 0..1000 local grids where small coordinates
        # could overlap; if range looks tiny (degree spread < 5 deg) and non-zero, treat as wgs84
        if (max(xs) - min(xs)) < 5.0 and (max(ys) - min(ys)) < 5.0 and any(abs(x) > 1.0 and abs(y) > 1.0 for x, y in coords.values()):
            return "wgs84"
    return "planar"


def parse_epanet_inp(
    text: str,
    *,
    model_id: str,
    model_name: str,
    is_sample: bool = False,
    uploaded_by: str | None = None,
) -> ParsedNetworkModel:
    """Parse an EPANET .inp ASCII model and produce validation/readiness diagnostics."""
    now_iso = datetime.now(timezone.utc).isoformat()
    wntr_ok = _check_wntr_available()
    warnings: list[str] = []
    missing_fields: list[str] = []

    if not wntr_ok:
        warnings.append(
            "WNTR/EPANET C-library is not installed in the Python 3.14 environment; "
            "AquaPilot uses its built-in numpy steady-state Hazen-Williams Newton-Raphson solver."
        )

    sections: dict[str, list[str]] = {}
    facilities: list[CriticalFacilityAsset] = []
    current_section: str | None = None
    title_lines: list[str] = []

    for raw in text.splitlines():
        stripped = raw.strip()
        if not stripped:
            continue
        # Parse optional AquaPilot ;FACILITY metadata comments without violating EPANET format
        if stripped.upper().startswith(";FACILITY "):
            parts = [p.strip() for p in stripped[10:].split("|")]
            if len(parts) >= 4:
                facilities.append(
                    CriticalFacilityAsset(
                        id=parts[0],
                        name=parts[1],
                        category=parts[2],
                        node_id=parts[3],
                        min_pressure_m=_safe_float(parts[4]) if len(parts) > 4 and _safe_float(parts[4]) is not None else 15.0,
                    )
                )
            continue

        if stripped.startswith("[") and "]" in stripped:
            sec_name = stripped[1 : stripped.index("]")].strip().upper()
            current_section = sec_name
            sections.setdefault(sec_name, [])
            continue

        if current_section == "TITLE":
            clean = _strip_comment(stripped)
            if clean:
                title_lines.append(clean)
            continue

        clean = _strip_comment(stripped)
        if not clean:
            continue
        if current_section:
            sections.setdefault(current_section, []).append(clean)

    # Options
    flow_units = "LPS"
    headloss_formula = "H-W"
    for row in sections.get("OPTIONS", []):
        toks = row.split()
        if len(toks) >= 2:
            key = toks[0].upper()
            val = toks[1].upper()
            if key == "UNITS":
                flow_units = val
            elif key == "HEADLOSS":
                headloss_formula = val

    flow_scale = FLOW_TO_LPS.get(flow_units, 1.0)
    if flow_units not in FLOW_TO_LPS:
        warnings.append(f"Unrecognised flow units '{flow_units}'; treating values as LPS without scaling.")
    if headloss_formula != "H-W":
        warnings.append(
            f"Declared headloss formula '{headloss_formula}' is approximated using Hazen-Williams equivalent resistance in this checkpoint."
        )
    is_us_customary = flow_units in {"CFS", "GPM", "MGD", "IMGD", "AFD"}

    # Status overrides
    status_overrides: dict[str, str] = {}
    for row in sections.get("STATUS", []):
        toks = row.split()
        if len(toks) >= 2:
            status_overrides[toks[0]] = toks[1].capitalize()

    # Coordinates
    coords: dict[str, tuple[float, float]] = {}
    for row in sections.get("COORDINATES", []):
        toks = row.split()
        if len(toks) >= 3:
            xv, yv = _safe_float(toks[1]), _safe_float(toks[2])
            if xv is not None and yv is not None:
                coords[toks[0]] = (xv, yv)
    coord_hint = _detect_coordinate_hint(coords)
    if not coords:
        missing_fields.append("No [COORDINATES] section provided; spatial layout and complaint proximity unavailable.")

    # Extra demands
    extra_demands: dict[str, float] = {}
    for row in sections.get("DEMANDS", []):
        toks = row.split()
        if len(toks) >= 2:
            dv = _safe_float(toks[1])
            if dv is not None:
                extra_demands[toks[0]] = extra_demands.get(toks[0], 0.0) + dv * flow_scale

    # Reservoirs & Tanks
    reservoirs: list[HydraulicReservoir] = []
    known_node_ids: set[str] = set()

    for row in sections.get("RESERVOIRS", []):
        toks = row.split()
        rid = toks[0]
        raw_head = _safe_float(toks[1]) if len(toks) > 1 else None
        head_m = raw_head * 0.3048 if (raw_head is not None and is_us_customary) else raw_head
        if head_m is None:
            missing_fields.append(f"Reservoir '{rid}' is missing head value.")
        xy = coords.get(rid)
        reservoirs.append(
            HydraulicReservoir(
                id=rid,
                label=rid,
                source_type="reservoir",
                head_m=head_m,
                x=xy[0] if xy else None,
                y=xy[1] if xy else None,
            )
        )
        known_node_ids.add(rid)

    for row in sections.get("TANKS", []):
        toks = row.split()
        tid = toks[0]
        elev = _safe_float(toks[1]) if len(toks) > 1 else None
        init_lvl = _safe_float(toks[2]) if len(toks) > 2 else 0.0
        head_m = None
        if elev is not None and init_lvl is not None:
            head_m = (elev + init_lvl) * (0.3048 if is_us_customary else 1.0)
        else:
            missing_fields.append(f"Tank '{tid}' is missing elevation or initial level.")
        xy = coords.get(tid)
        reservoirs.append(
            HydraulicReservoir(
                id=tid,
                label=tid,
                source_type="tank",
                head_m=head_m,
                x=xy[0] if xy else None,
                y=xy[1] if xy else None,
            )
        )
        known_node_ids.add(tid)

    # Junctions
    junctions: list[HydraulicJunction] = []
    for row in sections.get("JUNCTIONS", []):
        toks = row.split()
        jid = toks[0]
        raw_elev = _safe_float(toks[1]) if len(toks) > 1 else None
        elev_m = raw_elev * 0.3048 if (raw_elev is not None and is_us_customary) else raw_elev
        raw_dem = _safe_float(toks[2]) if len(toks) > 2 else 0.0
        dem_lps = extra_demands[jid] if jid in extra_demands else (raw_dem * flow_scale if raw_dem is not None else None)
        missing: list[str] = []
        if elev_m is None:
            missing.append("elevation")
        if dem_lps is None:
            missing.append("demand")
        xy = coords.get(jid)
        if xy is None:
            missing.append("coordinates")
        if missing and len(missing_fields) < 12:
            missing_fields.append(f"Junction '{jid}' missing: {', '.join(missing)}")
        junctions.append(
            HydraulicJunction(
                id=jid,
                label=jid,
                elevation_m=elev_m,
                demand_lps=dem_lps if dem_lps is not None else 0.0,
                x=xy[0] if xy else None,
                y=xy[1] if xy else None,
                is_valve_chamber=jid.upper().startswith("JV-"),
                has_missing_attributes=missing,
            )
        )
        known_node_ids.add(jid)

    # Pipes
    pipes: list[HydraulicPipe] = []
    for row in sections.get("PIPES", []):
        toks = row.split()
        if len(toks) < 3:
            missing_fields.append(f"Malformed [PIPES] row: '{row}'")
            continue
        pid, n1, n2 = toks[0], toks[1], toks[2]
        raw_len = _safe_float(toks[3]) if len(toks) > 3 else None
        raw_dia = _safe_float(toks[4]) if len(toks) > 4 else None
        rough = _safe_float(toks[5]) if len(toks) > 5 else None
        raw_status = status_overrides.get(pid) or (toks[7].capitalize() if len(toks) > 7 else "Open")
        eff_status = "Closed" if raw_status.lower() == "closed" else "Open"

        len_m = raw_len * 0.3048 if (raw_len is not None and is_us_customary) else raw_len
        dia_mm = raw_dia * 25.4 if (raw_dia is not None and is_us_customary) else raw_dia
        missing_p: list[str] = []
        if n1 not in known_node_ids or n2 not in known_node_ids:
            missing_p.append("unknown endpoint node")
        if len_m is None or len_m <= 0:
            missing_p.append("length")
        if dia_mm is None or dia_mm <= 0:
            missing_p.append("diameter")
        if rough is None or rough <= 0:
            missing_p.append("roughness")
        if missing_p and len(missing_fields) < 16:
            missing_fields.append(f"Pipe '{pid}' invalid/missing: {', '.join(missing_p)}")
        pipes.append(
            HydraulicPipe(
                id=pid,
                start_node=n1,
                end_node=n2,
                length_m=len_m,
                diameter_mm=dia_mm,
                roughness=rough,
                status=eff_status,  # type: ignore[arg-type]
                has_missing_attributes=missing_p,
            )
        )

    # Valves
    valves: list[HydraulicValve] = []
    for row in sections.get("VALVES", []):
        toks = row.split()
        if len(toks) < 3:
            missing_fields.append(f"Malformed [VALVES] row: '{row}'")
            continue
        vid, n1, n2 = toks[0], toks[1], toks[2]
        raw_dia = _safe_float(toks[3]) if len(toks) > 3 else None
        dia_mm = raw_dia * 25.4 if (raw_dia is not None and is_us_customary) else raw_dia
        vtype = toks[4].upper() if len(toks) > 4 else "TCV"
        setting = _safe_float(toks[5]) if len(toks) > 5 else None
        st = status_overrides.get(vid, "Open")
        eff_st = "Closed" if st.lower() == "closed" else "Open"
        if n1 not in known_node_ids or n2 not in known_node_ids:
            missing_fields.append(f"Valve '{vid}' references unknown node.")
        valves.append(
            HydraulicValve(
                id=vid,
                start_node=n1,
                end_node=n2,
                diameter_mm=dia_mm or 200.0,
                valve_type=vtype,
                setting=setting,
                status=eff_st,  # type: ignore[arg-type]
                is_bypass=(eff_st == "Closed"),
            )
        )

    pump_count = len(sections.get("PUMPS", []))
    if pump_count > 0:
        warnings.append(
            f"{pump_count} [PUMPS] entry(s) detected; pump head curves are not evaluated by the simplified steady-state solver."
        )

    # Size & completeness checks
    if len(junctions) + len(reservoirs) > MAX_INP_NODES or len(pipes) + len(valves) > MAX_INP_LINKS:
        warnings.append("Network exceeds recommended prototype small-network bounds (600 nodes / 1200 links).")
    if len(reservoirs) == 0:
        missing_fields.append("No [RESERVOIRS] or [TANKS] fixed-head source found.")
    if len(pipes) == 0:
        missing_fields.append("No [PIPES] entries found.")
    if len(junctions) == 0:
        missing_fields.append("No [JUNCTIONS] entries found.")

    # Connectivity from open links
    adj: dict[str, list[str]] = {nid: [] for nid in known_node_ids}
    for p in pipes:
        if p.status == "Open" and p.start_node in adj and p.end_node in adj:
            adj[p.start_node].append(p.end_node)
            adj[p.end_node].append(p.start_node)
    for v in valves:
        if v.status == "Open" and v.start_node in adj and v.end_node in adj:
            adj[v.start_node].append(v.end_node)
            adj[v.end_node].append(v.start_node)

    visited: set[str] = set()
    q: deque[str] = deque(r.id for r in reservoirs if r.id in adj)
    while q:
        curr = q.popleft()
        if curr in visited:
            continue
        visited.add(curr)
        for nxt in adj.get(curr, []):
            if nxt not in visited:
                q.append(nxt)

    disconnected = [j.id for j in junctions if j.id not in visited]
    if disconnected:
        warnings.append(
            f"{len(disconnected)} junction(s) are currently disconnected from open water sources: {', '.join(disconnected[:6])}"
            + ("..." if len(disconnected) > 6 else "")
        )

    # Count full undirected components across all links
    all_adj: dict[str, list[str]] = {nid: [] for nid in known_node_ids}
    for p in pipes:
        if p.start_node in all_adj and p.end_node in all_adj:
            all_adj[p.start_node].append(p.end_node)
            all_adj[p.end_node].append(p.start_node)
    for v in valves:
        if v.start_node in all_adj and v.end_node in all_adj:
            all_adj[v.start_node].append(v.end_node)
            all_adj[v.end_node].append(v.start_node)
    seen_all: set[str] = set()
    comp_count = 0
    for nid in all_adj:
        if nid not in seen_all:
            comp_count += 1
            dq = deque([nid])
            while dq:
                c = dq.popleft()
                if c in seen_all:
                    continue
                seen_all.add(c)
                dq.extend(all_adj[c])

    fatal_pipe_errors = any(
        "unknown endpoint node" in p.has_missing_attributes
        or "length" in p.has_missing_attributes
        or "diameter" in p.has_missing_attributes
        or "roughness" in p.has_missing_attributes
        for p in pipes
    )
    fatal_junc_errors = any("elevation" in j.has_missing_attributes for j in junctions)
    fatal_res_errors = len(reservoirs) == 0 or any(r.head_m is None for r in reservoirs)

    is_simulatable = (
        len(junctions) > 0
        and len(pipes) > 0
        and not fatal_pipe_errors
        and not fatal_junc_errors
        and not fatal_res_errors
        and len(visited) > len(reservoirs)
    )
    if not is_simulatable:
        warnings.append(
            "Model cannot be simulated reliably due to missing hydraulic parameters (elevation, head, diameter, length, or roughness)."
        )

    display_name = title_lines[0] if title_lines and model_name == "sample" else model_name
    readiness = NetworkReadinessSummary(
        model_id=model_id,
        model_name=display_name,
        is_sample=is_sample,
        uploaded_at_utc=now_iso,
        uploaded_by=uploaded_by,
        flow_units=flow_units,
        headloss_formula=headloss_formula,
        coordinate_system_hint=coord_hint,  # type: ignore[arg-type]
        junction_count=len(junctions),
        pipe_count=len(pipes),
        valve_count=len(valves),
        reservoir_count=len(reservoirs),
        pump_count=pump_count,
        facility_count=len(facilities),
        simulation_engine="AquaPilot Steady-State Hazen-Williams Solver (numpy)"
        if not wntr_ok
        else "WNTR / Steady-State Solver",
        wntr_available=wntr_ok,
        is_simulatable=is_simulatable,
        connected_components=comp_count,
        disconnected_junctions=disconnected,
        missing_fields=missing_fields,
        warnings=warnings,
    )

    return ParsedNetworkModel(
        readiness=readiness,
        reservoirs=reservoirs,
        junctions=junctions,
        pipes=pipes,
        valves=valves,
        facilities=facilities,
    )


def load_sample_inp_text() -> str:
    return SAMPLE_INP_PATH.read_text(encoding="utf-8")


def load_sample_network_model() -> ParsedNetworkModel:
    return parse_epanet_inp(
        load_sample_inp_text(),
        model_id="sample_demo",
        model_name="Mysuru Sample Zone — Network Foundation (Simulated)",
        is_sample=True,
    )
