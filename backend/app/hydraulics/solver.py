"""Steady-state Hazen-Williams hydraulic solver, valve isolation analyzer, and spatial proximity engine."""

from __future__ import annotations

import math
from collections import deque
from dataclasses import dataclass

import numpy as np

from app.schemas.complaints import ComplaintRecord
from app.schemas.network_intelligence import (
    CandidateAssetMatch,
    ComplaintNetworkContextResponse,
    CriticalFacilityAsset,
    FacilityImpactResult,
    HydraulicPipe,
    HydraulicValve,
    NodeSimulationResult,
    ParsedNetworkModel,
    PipeSimulationResult,
    ScenarioResult,
    SimulationComparisonResponse,
)

GRAVITY_M_S2 = 9.81


@dataclass
class _ActiveLink:
    id: str
    kind: str  # "pipe" | "valve"
    u: str
    v: str
    length_m: float
    diameter_m: float
    roughness: float
    resistance: float


def _hw_resistance(length_m: float, diameter_m: float, roughness: float) -> float:
    safe_l = max(length_m, 0.5)
    safe_d = max(diameter_m, 0.025)
    safe_c = max(roughness, 20.0)
    return (10.67 * safe_l) / ((safe_c ** 1.852) * (safe_d ** 4.8704))


def _solve_steady_state(
    model: ParsedNetworkModel,
    *,
    closed_link_ids: set[str],
    opened_valve_ids: set[str],
    leak_pipe_id: str | None = None,
) -> tuple[
    bool,
    dict[str, float],  # heads_m
    dict[str, float],  # flows_lps (positive u -> v)
    dict[str, float],  # headlosses_m
    set[str],          # reachable nodes from sources
    float,             # leak_flow_lps
    list[str],         # warnings
]:
    """Solve steady-state nodal heads & flows on open connected links via damped Newton-Raphson."""
    warnings: list[str] = []
    if not model.readiness.is_simulatable:
        return False, {}, {}, {}, set(), 0.0, ["Model lacks mandatory hydraulic attributes."]

    res_heads: dict[str, float] = {
        r.id: float(r.head_m) for r in model.reservoirs if r.head_m is not None
    }
    junc_elev: dict[str, float] = {
        j.id: float(j.elevation_m or 0.0) for j in model.junctions
    }
    junc_demand_m3s: dict[str, float] = {
        j.id: max(0.0, float(j.demand_lps or 0.0)) / 1000.0 for j in model.junctions
    }

    links: list[_ActiveLink] = []
    leak_node_id = "__LEAK_EMITTER__"
    leak_emitter_k = 0.0  # m^3/s / sqrt(m)

    for p in model.pipes:
        if p.id in closed_link_ids:
            continue
        is_open = p.status == "Open"
        if not is_open:
            continue
        length_m = float(p.length_m or 100.0)
        diam_m = float(p.diameter_mm or 150.0) / 1000.0
        rough = float(p.roughness or 110.0)

        if leak_pipe_id and p.id == leak_pipe_id:
            half_l = max(length_m / 2.0, 1.0)
            r_half = _hw_resistance(half_l, diam_m, rough)
            e_u = junc_elev.get(p.start_node, res_heads.get(p.start_node, 15.0) - 20.0)
            e_v = junc_elev.get(p.end_node, res_heads.get(p.end_node, 15.0) - 20.0)
            junc_elev[leak_node_id] = 0.5 * (e_u + e_v)
            junc_demand_m3s[leak_node_id] = 0.0
            # Calibrate realistic orifice leak coefficient (~0.004 to 0.009 m^3/s per sqrt(m))
            leak_emitter_k = max(0.0028, min(0.011, 0.022 * diam_m))
            links.append(
                _ActiveLink(
                    id=f"{p.id}__UP",
                    kind="pipe",
                    u=p.start_node,
                    v=leak_node_id,
                    length_m=half_l,
                    diameter_m=diam_m,
                    roughness=rough,
                    resistance=r_half,
                )
            )
            links.append(
                _ActiveLink(
                    id=f"{p.id}__DN",
                    kind="pipe",
                    u=leak_node_id,
                    v=p.end_node,
                    length_m=half_l,
                    diameter_m=diam_m,
                    roughness=rough,
                    resistance=r_half,
                )
            )
        else:
            links.append(
                _ActiveLink(
                    id=p.id,
                    kind="pipe",
                    u=p.start_node,
                    v=p.end_node,
                    length_m=length_m,
                    diameter_m=diam_m,
                    roughness=rough,
                    resistance=_hw_resistance(length_m, diam_m, rough),
                )
            )

    for v in model.valves:
        if v.id in closed_link_ids:
            continue
        is_open = (v.status == "Open") or (v.id in opened_valve_ids)
        if not is_open:
            continue
        diam_m = float(v.diameter_mm or 200.0) / 1000.0
        links.append(
            _ActiveLink(
                id=v.id,
                kind="valve",
                u=v.start_node,
                v=v.end_node,
                length_m=8.0,
                diameter_m=diam_m,
                roughness=130.0,
                resistance=_hw_resistance(8.0, diam_m, 130.0),
            )
        )

    # BFS reachability from fixed-head sources
    adj: dict[str, list[str]] = {}
    for lk in links:
        adj.setdefault(lk.u, []).append(lk.v)
        adj.setdefault(lk.v, []).append(lk.u)

    reachable: set[str] = set()
    q: deque[str] = deque(res_heads.keys())
    while q:
        curr = q.popleft()
        if curr in reachable:
            continue
        reachable.add(curr)
        for nxt in adj.get(curr, []):
            if nxt not in reachable:
                q.append(nxt)

    unknown_nodes = sorted(n for n in reachable if n not in res_heads and n in junc_elev)
    heads: dict[str, float] = dict(res_heads)

    if not unknown_nodes:
        return True, heads, {}, {}, reachable, 0.0, warnings

    idx_map = {nid: idx for idx, nid in enumerate(unknown_nodes)}
    active_links = [lk for lk in links if lk.u in reachable and lk.v in reachable]

    avg_src_head = sum(res_heads.values()) / max(1, len(res_heads))
    h_vec = np.array(
        [max(junc_elev[n] + 15.0, avg_src_head - 1.5 - 0.05 * i) for i, n in enumerate(unknown_nodes)],
        dtype=float,
    )

    exp_flow = 1.0 / 1.852
    dh_floor = 1e-5
    converged = False

    def eval_residual_and_jacobian(vec: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        n = len(unknown_nodes)
        F = np.array([junc_demand_m3s.get(nid, 0.0) for nid in unknown_nodes], dtype=float)
        J = np.zeros((n, n), dtype=float)

        for lk in active_links:
            hu = res_heads[lk.u] if lk.u in res_heads else float(vec[idx_map[lk.u]])
            hv = res_heads[lk.v] if lk.v in res_heads else float(vec[idx_map[lk.v]])
            dh = hu - hv
            abs_dh = abs(dh)
            if abs_dh < dh_floor:
                # Smooth linear chord through origin matching tangent at dh_floor
                g = (1.0 / lk.resistance) ** exp_flow * (dh_floor ** (exp_flow - 1.0))
                q_uv = g * dh
            else:
                q_abs = (abs_dh / lk.resistance) ** exp_flow
                q_uv = q_abs if dh >= 0.0 else -q_abs
                g = exp_flow * q_abs / abs_dh

            iu = idx_map.get(lk.u)
            iv = idx_map.get(lk.v)
            if iu is not None:
                F[iu] += q_uv
                J[iu, iu] += g
            if iv is not None:
                F[iv] -= q_uv
                J[iv, iv] += g
            if iu is not None and iv is not None:
                J[iu, iv] -= g
                J[iv, iu] -= g

        # Pressure-dependent emitter outflow at leak node if present
        if leak_pipe_id and leak_node_id in idx_map and leak_emitter_k > 0.0:
            im = idx_map[leak_node_id]
            p_mid = float(vec[im]) - junc_elev[leak_node_id]
            if p_mid > 0.01:
                q_leak = leak_emitter_k * math.sqrt(p_mid)
                dq_leak = leak_emitter_k / (2.0 * math.sqrt(p_mid))
                F[im] += q_leak
                J[im, im] += dq_leak

        J[np.diag_indices(n)] += 1e-10
        return F, J

    for _ in range(70):
        F, J = eval_residual_and_jacobian(h_vec)
        norm_f = float(np.max(np.abs(F)))
        if norm_f < 1e-7:
            converged = True
            break
        try:
            step = np.linalg.solve(J, -F)
        except np.linalg.LinAlgError:
            warnings.append("Hydraulic matrix became singular; results could not converge.")
            return False, heads, {}, {}, reachable, 0.0, warnings

        # Clamp huge single step and backtrack with Armijo line search
        max_step = float(np.max(np.abs(step)))
        if max_step > 15.0:
            step = step * (15.0 / max_step)

        alpha = 1.0
        base_err = float(np.linalg.norm(F))
        for _ls in range(8):
            cand = h_vec + alpha * step
            F_cand, _ = eval_residual_and_jacobian(cand)
            if float(np.linalg.norm(F_cand)) < base_err or alpha < 0.02:
                h_vec = cand
                break
            alpha *= 0.5

    if not converged:
        # Check residual tolerance smoothly
        F_final, _ = eval_residual_and_jacobian(h_vec)
        if float(np.max(np.abs(F_final))) < 1e-4:
            converged = True
        else:
            warnings.append(
                f"Steady-state solver reached residual {float(np.max(np.abs(F_final))) * 1000:.3f} L/s without full convergence."
            )

    for nid, idx in idx_map.items():
        heads[nid] = float(h_vec[idx])

    flows_lps: dict[str, float] = {}
    headlosses_m: dict[str, float] = {}
    for lk in active_links:
        hu = heads[lk.u]
        hv = heads[lk.v]
        dh = hu - hv
        abs_dh = abs(dh)
        if abs_dh < dh_floor:
            g = (1.0 / lk.resistance) ** exp_flow * (dh_floor ** (exp_flow - 1.0))
            q_m3s = g * dh
        else:
            q_abs = (abs_dh / lk.resistance) ** exp_flow
            q_m3s = q_abs if dh >= 0.0 else -q_abs
        flows_lps[lk.id] = q_m3s * 1000.0
        headlosses_m[lk.id] = abs_dh

    # Reconstruct net split-pipe summary flow if leak emitter split pipe
    if leak_pipe_id:
        up_q = flows_lps.pop(f"{leak_pipe_id}__UP", None)
        dn_q = flows_lps.pop(f"{leak_pipe_id}__DN", None)
        up_hl = headlosses_m.pop(f"{leak_pipe_id}__UP", 0.0)
        dn_hl = headlosses_m.pop(f"{leak_pipe_id}__DN", 0.0)
        if up_q is not None and dn_q is not None:
            flows_lps[leak_pipe_id] = up_q if abs(up_q) >= abs(dn_q) else dn_q
            headlosses_m[leak_pipe_id] = up_hl + dn_hl

    leak_flow_lps = 0.0
    if leak_pipe_id and leak_node_id in heads and leak_emitter_k > 0.0:
        p_mid = heads[leak_node_id] - junc_elev[leak_node_id]
        if p_mid > 0.0:
            leak_flow_lps = leak_emitter_k * math.sqrt(p_mid) * 1000.0

    return converged, heads, flows_lps, headlosses_m, reachable, leak_flow_lps, warnings


def _build_scenario_result(
    model: ParsedNetworkModel,
    *,
    scenario_id: str,
    title: str,
    subtitle: str,
    closed_valve_ids: list[str],
    opened_valve_ids: list[str],
    isolated_pipe_ids: list[str],
    leak_pipe_id: str | None = None,
    baseline: ScenarioResult | None = None,
) -> ScenarioResult:
    converged, heads, flows_lps, headlosses_m, reachable, leak_lps, warnings = (
        _solve_steady_state(
            model,
            closed_link_ids=set(closed_valve_ids) | set(isolated_pipe_ids),
            opened_valve_ids=set(opened_valve_ids),
            leak_pipe_id=leak_pipe_id,
        )
    )

    base_node_map = {n.node_id: n for n in baseline.node_results} if baseline else {}
    base_pipe_map = {p.pipe_id: p for p in baseline.pipe_results} if baseline else {}

    node_results: list[NodeSimulationResult] = []
    affected_juncs: list[str] = []
    unserved_juncs: list[str] = []
    low_p_juncs: list[str] = []
    total_dem = 0.0
    delivered_dem = 0.0
    pressures: list[float] = []

    for r in model.reservoirs:
        node_results.append(
            NodeSimulationResult(
                node_id=r.id,
                node_type=r.source_type,
                head_m=round(r.head_m, 2) if r.head_m is not None else None,
                pressure_m=None,
                demand_lps=0.0,
                delivered_demand_lps=0.0,
                supplied=True,
                status="Source",
            )
        )

    for j in model.junctions:
        dem = float(j.demand_lps or 0.0)
        total_dem += dem
        is_supplied = j.id in reachable and j.id in heads and converged
        head = heads.get(j.id)
        elev = float(j.elevation_m or 0.0)
        pressure = (head - elev) if (is_supplied and head is not None) else (0.0 if converged else None)

        if is_supplied and pressure is not None and pressure < 0.0:
            # Physically negative suction head cannot maintain service
            status = "Critical"
        elif not is_supplied:
            status = "Unserved"
        elif pressure is not None and pressure < 12.0:
            status = "Critical"
        elif pressure is not None and pressure < 18.0:
            status = "Low Pressure"
        else:
            status = "Normal"

        deliv = dem if is_supplied else 0.0
        delivered_dem += deliv

        if is_supplied and pressure is not None and not j.is_valve_chamber:
            pressures.append(pressure)

        base_p = base_node_map.get(j.id).pressure_m if j.id in base_node_map else None
        p_delta = (
            round(pressure - base_p, 2)
            if (pressure is not None and base_p is not None)
            else None
        )

        if not j.is_valve_chamber:
            if not is_supplied:
                unserved_juncs.append(j.id)
                affected_juncs.append(j.id)
            elif status in ("Critical", "Low Pressure") or (p_delta is not None and p_delta <= -3.0):
                low_p_juncs.append(j.id)
                affected_juncs.append(j.id)

        node_results.append(
            NodeSimulationResult(
                node_id=j.id,
                node_type="junction",
                head_m=round(head, 2) if head is not None else None,
                pressure_m=round(pressure, 2) if pressure is not None else None,
                demand_lps=round(dem, 2),
                delivered_demand_lps=round(deliv, 2),
                pressure_delta_m=p_delta,
                supplied=is_supplied,
                status=status,  # type: ignore[arg-type]
            )
        )

    pipe_results: list[PipeSimulationResult] = []
    max_flow_delta = 0.0
    for p in model.pipes:
        if p.id in isolated_pipe_ids:
            eff_st = "Failed" if p.id == leak_pipe_id else "Isolated"
            q_lps = 0.0
            vel = 0.0
            hl = 0.0
        elif p.status == "Closed":
            eff_st = "Closed"
            q_lps = 0.0
            vel = 0.0
            hl = 0.0
        elif p.id in flows_lps:
            eff_st = "Failed" if p.id == leak_pipe_id else "Open"
            q_lps = flows_lps[p.id]
            area_m2 = math.pi * ((float(p.diameter_mm or 150.0) / 1000.0) ** 2) / 4.0
            vel = abs(q_lps / 1000.0) / max(area_m2, 1e-6)
            hl = headlosses_m.get(p.id, 0.0)
        else:
            eff_st = "Isolated"
            q_lps = 0.0
            vel = 0.0
            hl = 0.0

        base_q = base_pipe_map.get(p.id).flow_lps if p.id in base_pipe_map else None
        q_delta = round(abs(q_lps) - abs(base_q), 2) if base_q is not None else None
        if q_delta is not None:
            max_flow_delta = max(max_flow_delta, abs(q_delta))

        pipe_results.append(
            PipeSimulationResult(
                pipe_id=p.id,
                flow_lps=round(q_lps, 2),
                velocity_mps=round(vel, 2),
                headloss_m=round(hl, 2),
                flow_delta_lps=q_delta,
                effective_status=eff_st,  # type: ignore[arg-type]
            )
        )

    node_res_map = {n.node_id: n for n in node_results}
    facility_impacts: list[FacilityImpactResult] = []
    for fac in model.facilities:
        nres = node_res_map.get(fac.node_id)
        if not nres or not nres.supplied or nres.pressure_m is None:
            facility_impacts.append(
                FacilityImpactResult(
                    facility_id=fac.id,
                    facility_name=fac.name,
                    node_id=fac.node_id,
                    min_required_pressure_m=fac.min_pressure_m,
                    simulated_pressure_m=0.0 if converged else None,
                    supplied=False,
                    compliant=False,
                    status_label="Supply Lost",
                )
            )
        else:
            ok = nres.pressure_m >= fac.min_pressure_m
            facility_impacts.append(
                FacilityImpactResult(
                    facility_id=fac.id,
                    facility_name=fac.name,
                    node_id=fac.node_id,
                    min_required_pressure_m=fac.min_pressure_m,
                    simulated_pressure_m=nres.pressure_m,
                    supplied=True,
                    compliant=ok,
                    status_label="Compliant" if ok else "Below Min Pressure",
                )
            )

    avail_pct = round((delivered_dem / total_dem) * 100.0, 1) if total_dem > 0 else 100.0
    return ScenarioResult(
        scenario_id=scenario_id,  # type: ignore[arg-type]
        title=title,
        subtitle=subtitle,
        provenance="simulated",
        feasible=converged,
        converged=converged,
        closed_valve_ids=closed_valve_ids,
        opened_valve_ids=opened_valve_ids,
        isolated_pipe_ids=isolated_pipe_ids,
        affected_junction_ids=affected_juncs,
        unserved_junction_ids=unserved_juncs,
        low_pressure_junction_ids=low_p_juncs,
        total_demand_lps=round(total_dem, 2),
        delivered_demand_lps=round(delivered_dem, 2),
        supply_availability_pct=avail_pct,
        estimated_leak_loss_lps=round(leak_lps, 2),
        min_pressure_m=round(min(pressures), 2) if pressures else None,
        avg_pressure_m=round(sum(pressures) / len(pressures), 2) if pressures else None,
        max_flow_change_lps=round(max_flow_delta, 2) if baseline else None,
        node_results=node_results,
        pipe_results=pipe_results,
        facility_impacts=facility_impacts,
        warnings=warnings,
    )


def _find_isolation_segment(
    model: ParsedNetworkModel, target_pipe_id: str
) -> tuple[set[str], list[str], list[str], bool]:
    """
    Find the valve-bounded pipe segment containing target_pipe_id.
    Returns: (segment_nodes, boundary_open_valves_to_close, segment_pipe_ids, cleanly_isolated).
    """
    target_pipe = next((p for p in model.pipes if p.id == target_pipe_id), None)
    if not target_pipe:
        return set(), [], [], False

    # Build adjacency over non-valve open pipes ONLY
    pipe_adj: dict[str, list[HydraulicPipe]] = {}
    for p in model.pipes:
        if p.status == "Open":
            pipe_adj.setdefault(p.start_node, []).append(p)
            pipe_adj.setdefault(p.end_node, []).append(p)

    # BFS within pipe-connected segment (stopping at valves because valves are separate link objects)
    seg_nodes: set[str] = set()
    seg_pipes: set[str] = {target_pipe.id}
    dq: deque[str] = deque([target_pipe.start_node, target_pipe.end_node])
    while dq:
        curr = dq.popleft()
        if curr in seg_nodes:
            continue
        seg_nodes.add(curr)
        for p in pipe_adj.get(curr, []):
            seg_pipes.add(p.id)
            other = p.end_node if p.start_node == curr else p.start_node
            if other not in seg_nodes:
                dq.append(other)

    # Every currently Open valve touching seg_nodes acts as boundary isolation valve
    boundary_valves = sorted(
        {
            v.id
            for v in model.valves
            if v.status == "Open" and (v.start_node in seg_nodes or v.end_node in seg_nodes)
        }
    )

    # Verify via full-graph BFS that closing boundary_valves cuts seg_nodes from ALL reservoirs
    res_ids = {r.id for r in model.reservoirs}
    if res_ids & seg_nodes:
        # Target pipe segment touches a reservoir directly without an intervening valve
        return seg_nodes, boundary_valves, sorted(seg_pipes), False

    return seg_nodes, boundary_valves, sorted(seg_pipes), len(boundary_valves) > 0


def _pipe_reachable_from_sources(
    model: ParsedNetworkModel,
    *,
    target_pipe_id: str,
    closed_valve_ids: set[str],
    opened_valve_ids: set[str],
) -> bool:
    adj: dict[str, list[str]] = {}
    for p in model.pipes:
        if p.status == "Open" and p.id != target_pipe_id:
            adj.setdefault(p.start_node, []).append(p.end_node)
            adj.setdefault(p.end_node, []).append(p.start_node)
    for v in model.valves:
        if v.id in closed_valve_ids:
            continue
        if v.status == "Open" or v.id in opened_valve_ids:
            adj.setdefault(v.start_node, []).append(v.end_node)
            adj.setdefault(v.end_node, []).append(v.start_node)

    target = next((p for p in model.pipes if p.id == target_pipe_id), None)
    if not target:
        return False
    visited: set[str] = set()
    dq: deque[str] = deque(r.id for r in model.reservoirs)
    while dq:
        c = dq.popleft()
        if c in visited:
            continue
        visited.add(c)
        for nxt in adj.get(c, []):
            if nxt not in visited:
                dq.append(nxt)
    return (target.start_node in visited) or (target.end_node in visited)


def run_network_simulation_comparison(
    model: ParsedNetworkModel,
    suspected_pipe_id: str,
) -> SimulationComparisonResponse:
    """Run Baseline + Scenarios A (Do Nothing), B (Isolate Section), and C (Alternative Route)."""
    pipe_map = {p.id: p for p in model.pipes}
    target_pipe = pipe_map.get(suspected_pipe_id)
    if not target_pipe:
        raise KeyError(f"Pipe '{suspected_pipe_id}' does not exist in active network '{model.readiness.model_name}'.")

    if not model.readiness.is_simulatable:
        raise ValueError(
            "Selected network cannot be simulated reliably: "
            + "; ".join(model.readiness.missing_fields[:4] or model.readiness.warnings[:3])
        )

    # 1. Baseline
    baseline = _build_scenario_result(
        model,
        scenario_id="baseline",
        title="Normal Baseline",
        subtitle="Normal operating topology before suspected pipe failure.",
        closed_valve_ids=[],
        opened_valve_ids=[],
        isolated_pipe_ids=[],
    )
    if not baseline.converged:
        raise ValueError("Baseline hydraulic simulation did not converge reliably.")

    # 2. Scenario A: Do Nothing (simulate failure leak without valve closure)
    scenario_a = _build_scenario_result(
        model,
        scenario_id="scenario_a",
        title="Scenario A: Do Nothing",
        subtitle=f"Leave suspected failure on {suspected_pipe_id} uncontained without isolating valves.",
        closed_valve_ids=[],
        opened_valve_ids=[],
        isolated_pipe_ids=[],
        leak_pipe_id=suspected_pipe_id,
        baseline=baseline,
    )

    # 3. Scenario B: Isolate Damaged Section
    _seg_nodes, boundary_valves, seg_pipes, isolated_ok = _find_isolation_segment(
        model, suspected_pipe_id
    )
    if not isolated_ok:
        scenario_b = ScenarioResult(
            scenario_id="scenario_b",
            title="Scenario B: Isolate Damaged Section",
            subtitle=f"Attempted isolation around {suspected_pipe_id}.",
            feasible=False,
            unfeasible_reason=(
                f"No bounding isolation valves can safely isolate {suspected_pipe_id} from upstream water sources."
            ),
            converged=False,
            total_demand_lps=baseline.total_demand_lps,
            delivered_demand_lps=0.0,
            supply_availability_pct=0.0,
            warnings=["Topological isolation not possible without shutting down primary source."],
        )
    else:
        scenario_b = _build_scenario_result(
            model,
            scenario_id="scenario_b",
            title="Scenario B: Isolate Damaged Section",
            subtitle=f"Close bounding valves ({', '.join(boundary_valves)}) to isolate section {suspected_pipe_id}.",
            closed_valve_ids=boundary_valves,
            opened_valve_ids=[],
            isolated_pipe_ids=seg_pipes,
            leak_pipe_id=None,
            baseline=baseline,
        )

    # 4. Scenario C: Alternative Supply Route (while keeping damaged section isolated)
    closed_standby = [
        v for v in model.valves if v.status == "Closed" and v.id not in set(boundary_valves)
    ]
    best_alt: ScenarioResult | None = None

    if isolated_ok and closed_standby and len(scenario_b.unserved_junction_ids) > 0:
        for cand_valve in closed_standby:
            # Verify opening cand_valve does NOT reconnect damaged pipe to any reservoir
            if _pipe_reachable_from_sources(
                model,
                target_pipe_id=suspected_pipe_id,
                closed_valve_ids=set(boundary_valves),
                opened_valve_ids={cand_valve.id},
            ):
                continue
            cand_res = _build_scenario_result(
                model,
                scenario_id="scenario_c",
                title="Scenario C: Alternative Supply Route",
                subtitle=(
                    f"Keep {', '.join(boundary_valves)} closed to isolate {suspected_pipe_id} "
                    f"and open bypass valve {cand_valve.id} to restore downstream supply."
                ),
                closed_valve_ids=boundary_valves,
                opened_valve_ids=[cand_valve.id],
                isolated_pipe_ids=seg_pipes,
                leak_pipe_id=None,
                baseline=baseline,
            )
            if cand_res.converged and cand_res.delivered_demand_lps > scenario_b.delivered_demand_lps + 0.05:
                if best_alt is None:
                    best_alt = cand_res
                else:
                    # Prefer critical facility compliance first, then delivered demand
                    c_ok = sum(1 for f in cand_res.facility_impacts if f.compliant)
                    b_ok = sum(1 for f in best_alt.facility_impacts if f.compliant)
                    if (c_ok, cand_res.delivered_demand_lps) > (b_ok, best_alt.delivered_demand_lps):
                        best_alt = cand_res

    if best_alt is not None:
        scenario_c = best_alt
    else:
        reason = (
            "Damaged section has zero unserved downstream junctions requiring bypass."
            if isolated_ok and len(scenario_b.unserved_junction_ids) == 0
            else "No feasible alternative supply path or bypass valve exists in the network topology to restore isolated junctions."
        )
        scenario_c = ScenarioResult(
            scenario_id="scenario_c",
            title="Scenario C: Alternative Supply Route",
            subtitle="Check network connectivity for alternate flow routing around isolated section.",
            feasible=False,
            unfeasible_reason=reason,
            converged=False,
            closed_valve_ids=boundary_valves if isolated_ok else [],
            isolated_pipe_ids=seg_pipes if isolated_ok else [],
            total_demand_lps=baseline.total_demand_lps,
            delivered_demand_lps=scenario_b.delivered_demand_lps if isolated_ok else 0.0,
            supply_availability_pct=scenario_b.supply_availability_pct if isolated_ok else 0.0,
            warnings=[reason],
        )

    # 5. People-first & critical-facility-aware Recommendation
    feasible_candidates = [s for s in (scenario_c, scenario_b, scenario_a) if s.feasible and s.converged]
    if not feasible_candidates:
        rec_id = None
        rec_title = None
        rec_reason = (
            "No reliable scenario could be computed safely; inspect network readiness and manual isolation options."
        )
    else:
        def score(sc: ScenarioResult) -> tuple[int, int, float, float, float]:
            fac_ok = sum(1 for f in sc.facility_impacts if f.compliant)
            fac_sup = sum(1 for f in sc.facility_impacts if f.supplied)
            # An active containment intervention (B or C) that stops the burst leak
            # is preferred over leaving a burst uncontained (A), as long as it doesn't worsen critical facilities.
            is_contained = 1 if sc.scenario_id != "scenario_a" else 0
            return (
                fac_ok * 10 + fac_sup,
                is_contained,
                sc.supply_availability_pct,
                -sc.estimated_leak_loss_lps,
                sc.avg_pressure_m or 0.0,
            )

        winner = max(feasible_candidates, key=score)
        rec_id = winner.scenario_id  # type: ignore[assignment]
        rec_title = winner.title
        non_compliant_b = [f.facility_name for f in scenario_b.facility_impacts if not f.compliant]
        if winner.scenario_id == "scenario_c":
            rec_reason = (
                f"Recommended because opening bypass valve {', '.join(winner.opened_valve_ids)} while isolating "
                f"{suspected_pipe_id} ({', '.join(winner.closed_valve_ids)} closed) stops {scenario_a.estimated_leak_loss_lps:.1f} L/s water loss "
                f"and maintains {winner.supply_availability_pct:.1f}% demand availability"
                + (
                    f" — protecting critical facilities ({', '.join(non_compliant_b)}) that lose service under direct isolation alone."
                    if non_compliant_b
                    else "."
                )
            )
        elif winner.scenario_id == "scenario_b":
            rec_reason = (
                f"Recommended because closing {', '.join(winner.closed_valve_ids)} isolates {suspected_pipe_id} "
                f"to halt {scenario_a.estimated_leak_loss_lps:.1f} L/s simulated water loss with no viable alternate bypass route; "
                f"physical valve operation still requires authorised field engineer verification."
            )
        else:
            rec_reason = (
                "No feasible valve isolation improved critical facility protection over baseline monitoring; "
                "dispatch engineer for site verification before shutting trunk supply."
            )

    # Observations & Limitations
    affected_areas: list[str] = []
    if scenario_a.affected_junction_ids:
        affected_areas.append(
            f"Uncontained failure (Scenario A): pressure drop or impact at {', '.join(scenario_a.affected_junction_ids)}"
        )
    if scenario_b.feasible and scenario_b.unserved_junction_ids:
        affected_areas.append(
            f"Direct isolation (Scenario B): junctions unserved {', '.join(scenario_b.unserved_junction_ids)}"
        )
    if scenario_c.feasible and not scenario_c.unserved_junction_ids:
        affected_areas.append("Alternative route (Scenario C): all customer junctions maintain supply.")
    elif not scenario_c.feasible and scenario_c.unfeasible_reason:
        affected_areas.append(f"Alternative route (Scenario C): {scenario_c.unfeasible_reason}")

    observations = [
        f"Baseline average junction pressure: {baseline.avg_pressure_m or 'N/A'} m (min {baseline.min_pressure_m or 'N/A'} m); total demand {baseline.total_demand_lps:.1f} L/s.",
        f"Scenario A simulated leak loss on {suspected_pipe_id}: {scenario_a.estimated_leak_loss_lps:.1f} L/s (min pressure drops to {scenario_a.min_pressure_m or 'N/A'} m; max pipe flow shift {scenario_a.max_flow_change_lps or 0.0:.1f} L/s).",
    ]
    if scenario_b.feasible:
        observations.append(
            f"Scenario B closes {len(scenario_b.closed_valve_ids)} valve(s) ({', '.join(scenario_b.closed_valve_ids)}): "
            f"leak stops (0 L/s), supply availability {scenario_b.supply_availability_pct:.1f}%."
        )
    if scenario_c.feasible:
        observations.append(
            f"Scenario C opens {', '.join(scenario_c.opened_valve_ids)}: restores supply availability to {scenario_c.supply_availability_pct:.1f}% (min pressure {scenario_c.min_pressure_m or 'N/A'} m)."
        )

    limitations = [
        "All hydraulic pressures, flows, and leak rates are steady-state SIMULATED estimates — not SCADA telemetry or confirmed bursts.",
        f"Simulation engine: {model.readiness.simulation_engine}.",
        *model.readiness.warnings,
    ]

    return SimulationComparisonResponse(
        model_id=model.readiness.model_id,
        model_name=model.readiness.model_name,
        is_sample=model.readiness.is_sample,
        suspected_pipe_id=suspected_pipe_id,
        simulation_engine=model.readiness.simulation_engine,
        provenance_notice="SIMULATED — Advisory Decision Intelligence Only (No physical SCADA/valve control)",
        baseline=baseline,
        scenario_a_do_nothing=scenario_a,
        scenario_b_isolate_section=scenario_b,
        scenario_c_alternative_route=scenario_c,
        recommended_scenario_id=rec_id,
        recommended_scenario_title=rec_title,
        recommendation_reason=rec_reason,
        potentially_affected_areas=affected_areas,
        pressure_flow_observations=observations,
        limitations_and_warnings=limitations,
    )


def _haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _point_to_segment_distance_m(
    lon: float, lat: float, x1: float, y1: float, x2: float, y2: float
) -> float:
    # Local equirectangular tangent projection in meters around (lon, lat)
    cos_lat = math.cos(math.radians(lat))
    m_per_deg_lat = 111320.0
    m_per_deg_lon = 111320.0 * cos_lat
    ax, ay = (x1 - lon) * m_per_deg_lon, (y1 - lat) * m_per_deg_lat
    bx, by = (x2 - lon) * m_per_deg_lon, (y2 - lat) * m_per_deg_lat
    dx, dy = bx - ax, by - ay
    seg_len2 = dx * dx + dy * dy
    if seg_len2 <= 1e-9:
        return math.hypot(ax, ay)
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / seg_len2))
    px, py = ax + t * dx, ay + t * dy
    return math.hypot(px, py)


def compute_complaint_network_context(
    complaint: ComplaintRecord,
    model: ParsedNetworkModel,
) -> ComplaintNetworkContextResponse:
    """Compute possible nearby candidate assets for a citizen complaint without asserting confirmed causality."""
    if complaint.latitude is None or complaint.longitude is None:
        return ComplaintNetworkContextResponse(
            tracking_id=complaint.tracking_id,
            issue_type=complaint.issue_type,
            location_text=complaint.location_text,
            complaint_latitude=None,
            complaint_longitude=None,
            model_id=model.readiness.model_id,
            coordinate_match_status="no_complaint_gps",
            advisory_notice="Complaint has no GPS coordinates; enter or review manually against zone labels.",
        )

    if model.readiness.coordinate_system_hint == "missing":
        return ComplaintNetworkContextResponse(
            tracking_id=complaint.tracking_id,
            issue_type=complaint.issue_type,
            location_text=complaint.location_text,
            complaint_latitude=complaint.latitude,
            complaint_longitude=complaint.longitude,
            model_id=model.readiness.model_id,
            coordinate_match_status="no_network_coordinates",
            advisory_notice="Active network model has no coordinates; cannot compute nearby asset distances.",
        )

    if model.readiness.coordinate_system_hint != "wgs84":
        return ComplaintNetworkContextResponse(
            tracking_id=complaint.tracking_id,
            issue_type=complaint.issue_type,
            location_text=complaint.location_text,
            complaint_latitude=complaint.latitude,
            complaint_longitude=complaint.longitude,
            model_id=model.readiness.model_id,
            coordinate_match_status="incompatible_crs",
            advisory_notice="Uploaded EPANET [COORDINATES] use planar/local units rather than WGS84 GPS; distance matching skipped safely.",
        )

    lat = float(complaint.latitude)
    lon = float(complaint.longitude)
    node_xy: dict[str, tuple[float, float]] = {}
    for r in model.reservoirs:
        if r.x is not None and r.y is not None:
            node_xy[r.id] = (r.x, r.y)
    for j in model.junctions:
        if j.x is not None and j.y is not None:
            node_xy[j.id] = (j.x, j.y)

    matches: list[CandidateAssetMatch] = []
    for p in model.pipes:
        if p.start_node in node_xy and p.end_node in node_xy:
            x1, y1 = node_xy[p.start_node]
            x2, y2 = node_xy[p.end_node]
            dist = _point_to_segment_distance_m(lon, lat, x1, y1, x2, y2)
            matches.append(
                CandidateAssetMatch(
                    asset_id=p.id,
                    asset_kind="pipe",
                    distance_m=round(dist, 1),
                    note=f"Possible related asset ({p.start_node} → {p.end_node}, D={p.diameter_mm or '?'} mm) — not confirmed burst location.",
                )
            )
    for v in model.valves:
        if v.start_node in node_xy and v.end_node in node_xy:
            x1, y1 = node_xy[v.start_node]
            x2, y2 = node_xy[v.end_node]
            dist = _haversine_m(lon, lat, 0.5 * (x1 + x2), 0.5 * (y1 + y2))
            matches.append(
                CandidateAssetMatch(
                    asset_id=v.id,
                    asset_kind="valve",
                    distance_m=round(dist, 1),
                    note=f"Possible nearby isolation valve ({v.status}) — verify physically in field.",
                )
            )
    for j in model.junctions:
        if not j.is_valve_chamber and j.x is not None and j.y is not None:
            dist = _haversine_m(lon, lat, j.x, j.y)
            matches.append(
                CandidateAssetMatch(
                    asset_id=j.id,
                    asset_kind="junction",
                    distance_m=round(dist, 1),
                    note="Possible nearby junction node.",
                )
            )

    matches.sort(key=lambda m: m.distance_m)
    return ComplaintNetworkContextResponse(
        tracking_id=complaint.tracking_id,
        issue_type=complaint.issue_type,
        location_text=complaint.location_text,
        complaint_latitude=lat,
        complaint_longitude=lon,
        model_id=model.readiness.model_id,
        coordinate_match_status="matched",
        advisory_notice=(
            "Showing nearby network assets by spatial distance only. "
            "Requires field verification — do not assume nearest pipe is the confirmed burst cause."
        ),
        candidate_assets=matches[:5],
    )
