import { useMemo, useRef, useState, type MouseEvent } from "react";
import { AlertTriangle, Maximize2, Minus, Plus } from "lucide-react";
import type {
  ComplaintNetworkContextResponse,
  ParsedNetworkModel,
  ScenarioResult,
} from "@/services/networkIntelligenceApi";

export type SelectedNetworkElement =
  | { kind: "pipe"; id: string }
  | { kind: "valve"; id: string }
  | { kind: "junction"; id: string }
  | { kind: "reservoir"; id: string };

interface HydraulicNetworkMapProps {
  model: ParsedNetworkModel;
  scenario: ScenarioResult | null;
  selectedElement: SelectedNetworkElement | null;
  onSelectElement: (sel: SelectedNetworkElement) => void;
  suspectedPipeId?: string | null;
  complaintContext?: ComplaintNetworkContextResponse | null;
  showLabels?: boolean;
}

const VIEW_W = 980;
const VIEW_H = 540;
const PAD = 60;

export default function HydraulicNetworkMap({
  model,
  scenario,
  selectedElement,
  onSelectElement,
  suspectedPipeId,
  complaintContext,
  showLabels = true,
}: HydraulicNetworkMapProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null,
  );

  const rawCoords = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const r of model.reservoirs) {
      if (r.x !== null && r.y !== null) map.set(r.id, { x: r.x, y: r.y });
    }
    for (const j of model.junctions) {
      if (j.x !== null && j.y !== null) map.set(j.id, { x: j.x, y: j.y });
    }
    return map;
  }, [model.reservoirs, model.junctions]);

  const projector = useMemo(() => {
    const pts = Array.from(rawCoords.values());
    if (pts.length === 0) return null;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1e-5);
    const spanY = Math.max(maxY - minY, 1e-5);
    const scale = Math.min(
      (VIEW_W - 2 * PAD) / spanX,
      (VIEW_H - 2 * PAD) / spanY,
    );
    const drawW = spanX * scale;
    const drawH = spanY * scale;
    const offX = (VIEW_W - drawW) / 2;
    const offY = (VIEW_H - drawH) / 2;

    return (x: number, y: number) => ({
      sx: offX + (x - minX) * scale,
      sy: VIEW_H - offY - (y - minY) * scale,
    });
  }, [rawCoords]);

  const nodePositions = useMemo(() => {
    const out = new Map<string, { sx: number; sy: number }>();
    if (!projector) return out;
    for (const [id, pt] of rawCoords.entries()) {
      out.set(id, projector(pt.x, pt.y));
    }
    return out;
  }, [rawCoords, projector]);

  const nodeResMap = useMemo(() => {
    const map = new Map<string, NonNullable<ScenarioResult["node_results"]>[number]>();
    if (!scenario) return map;
    for (const nr of scenario.node_results) map.set(nr.node_id, nr);
    return map;
  }, [scenario]);

  const pipeResMap = useMemo(() => {
    const map = new Map<string, NonNullable<ScenarioResult["pipe_results"]>[number]>();
    if (!scenario) return map;
    for (const pr of scenario.pipe_results) map.set(pr.pipe_id, pr);
    return map;
  }, [scenario]);

  const facilityMap = useMemo(() => {
    const map = new Map<string, (typeof model.facilities)[number]>();
    for (const f of model.facilities) map.set(f.node_id, f);
    return map;
  }, [model.facilities]);

  const complaintSvgPt = useMemo(() => {
    if (
      !projector ||
      !complaintContext ||
      complaintContext.coordinate_match_status !== "matched" ||
      complaintContext.complaint_latitude === null ||
      complaintContext.complaint_longitude === null
    ) {
      return null;
    }
    return projector(
      complaintContext.complaint_longitude,
      complaintContext.complaint_latitude,
    );
  }, [projector, complaintContext]);

  const handleMouseDown = (e: MouseEvent<SVGSVGElement>) => {
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };

  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!dragging || !dragOrigin.current) return;
    setPan({
      x: dragOrigin.current.px + (e.clientX - dragOrigin.current.x),
      y: dragOrigin.current.py + (e.clientY - dragOrigin.current.y),
    });
  };

  const stopDrag = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  if (!projector || nodePositions.size === 0) {
    return (
      <div className="flex h-[440px] flex-col items-center justify-center rounded-lg border border-aqua-amber/40 bg-aqua-deep/70 p-6 text-center text-xs text-aqua-amber">
        <AlertTriangle className="mb-2 h-6 w-6" />
        <p className="font-semibold">
          Map Coordinates Unavailable in Uploaded EPANET Model
        </p>
        <p className="mt-1 max-w-md text-aqua-muted">
          The active <code>.inp</code> file does not include a{" "}
          <code>[COORDINATES]</code> section. AquaPilot will not fabricate spatial
          coordinates. You can still inspect assets and run hydraulic simulations
          using the selector controls.
        </p>
      </div>
    );
  }

  const closedValves = new Set(scenario?.closed_valve_ids ?? []);
  const openedValves = new Set(scenario?.opened_valve_ids ?? []);

  return (
    <div className="relative overflow-hidden rounded-lg border border-aqua-line bg-[#060E1A]">
      {/* Map Zoom Controls */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-md border border-aqua-line bg-aqua-panel/90 p-1">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))}
          aria-label="Zoom in network map"
          className="grid h-7 w-7 place-items-center rounded text-aqua-muted hover:bg-aqua-deep hover:text-aqua-ink"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))}
          aria-label="Zoom out network map"
          className="grid h-7 w-7 place-items-center rounded text-aqua-muted hover:bg-aqua-deep hover:text-aqua-ink"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          aria-label="Reset network map view"
          className="grid h-7 w-7 place-items-center rounded text-aqua-muted hover:bg-aqua-deep hover:text-aqua-ink"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 border-b border-aqua-line/70 bg-aqua-panel/80 px-3 py-2 font-mono text-[10px] text-aqua-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
          Reservoir / Source
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
          Junction (Normal)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          Low Pressure
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
          Critical / Failed Pipe
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
          Unserved / Isolated
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rotate-45 border border-amber-300 bg-amber-400/30" />
          Valve (Closed / Bypass)
        </span>
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className={`h-[440px] w-full select-none ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDrag}
        onMouseLeave={stopDrag}
        role="img"
        aria-label="Interactive EPANET Water Network Map"
      >
        <defs>
          <pattern
            id="aqua-grid"
            width="40"
            height="40"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              stroke="rgba(34,211,238,0.06)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width={VIEW_W} height={VIEW_H} fill="url(#aqua-grid)" />

        <g
          transform={`translate(${pan.x} ${pan.y}) translate(${VIEW_W / 2} ${VIEW_H / 2}) scale(${zoom}) translate(${-VIEW_W / 2} ${-VIEW_H / 2})`}
        >
          {/* Pipes */}
          {model.pipes.map((pipe) => {
            const p1 = nodePositions.get(pipe.start_node);
            const p2 = nodePositions.get(pipe.end_node);
            if (!p1 || !p2) return null;

            const pres = pipeResMap.get(pipe.id);
            const effStatus = pres?.effective_status ?? pipe.status;
            const isSelected =
              selectedElement?.kind === "pipe" && selectedElement.id === pipe.id;
            const isSuspected = suspectedPipeId === pipe.id;

            let stroke = "#22D3EE";
            let dash = "";
            if (effStatus === "Failed" || isSuspected) {
              stroke = "#F43F5E";
              dash = "7 4";
            } else if (effStatus === "Isolated" || effStatus === "Closed") {
              stroke = "#64748B";
              dash = "4 4";
            } else if (
              pres?.flow_delta_lps !== null &&
              pres?.flow_delta_lps !== undefined &&
              Math.abs(pres.flow_delta_lps) > 4
            ) {
              stroke = "#F59E0B";
            }

            const mx = (p1.sx + p2.sx) / 2;
            const my = (p1.sy + p2.sy) / 2;

            return (
              <g
                key={pipe.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectElement({ kind: "pipe", id: pipe.id });
                }}
                className="cursor-pointer"
              >
                <line
                  x1={p1.sx}
                  y1={p1.sy}
                  x2={p2.sx}
                  y2={p2.sy}
                  stroke="transparent"
                  strokeWidth={16}
                />
                {isSelected && (
                  <line
                    x1={p1.sx}
                    y1={p1.sy}
                    x2={p2.sx}
                    y2={p2.sy}
                    stroke="#FFFFFF"
                    strokeWidth={7}
                    strokeOpacity={0.35}
                  />
                )}
                <line
                  x1={p1.sx}
                  y1={p1.sy}
                  x2={p2.sx}
                  y2={p2.sy}
                  stroke={stroke}
                  strokeWidth={isSuspected || isSelected ? 4.5 : 3}
                  strokeDasharray={dash || undefined}
                />
                {showLabels && (
                  <text
                    x={mx}
                    y={my - 7}
                    textAnchor="middle"
                    className="fill-slate-300 font-mono text-[10px]"
                  >
                    {pipe.id}
                    {pres?.flow_lps !== null && pres?.flow_lps !== undefined
                      ? ` (${Math.abs(pres.flow_lps).toFixed(1)} L/s)`
                      : ""}
                  </text>
                )}
              </g>
            );
          })}

          {/* Valves */}
          {model.valves.map((valve) => {
            const p1 = nodePositions.get(valve.start_node);
            const p2 = nodePositions.get(valve.end_node);
            if (!p1 || !p2) return null;

            const isClosed =
              closedValves.has(valve.id) ||
              (valve.status === "Closed" && !openedValves.has(valve.id));
            const isOpenedBypass = openedValves.has(valve.id);
            const isSelected =
              selectedElement?.kind === "valve" &&
              selectedElement.id === valve.id;

            const mx = (p1.sx + p2.sx) / 2;
            const my = (p1.sy + p2.sy) / 2;
            const fill = isClosed
              ? "#F43F5E"
              : isOpenedBypass
                ? "#10B981"
                : "#F59E0B";

            return (
              <g
                key={valve.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectElement({ kind: "valve", id: valve.id });
                }}
                className="cursor-pointer"
              >
                <line
                  x1={p1.sx}
                  y1={p1.sy}
                  x2={p2.sx}
                  y2={p2.sy}
                  stroke={fill}
                  strokeWidth={isOpenedBypass ? 3 : 2}
                  strokeDasharray={isClosed ? "3 3" : undefined}
                />
                <rect
                  x={mx - 6}
                  y={my - 6}
                  width={12}
                  height={12}
                  transform={`rotate(45 ${mx} ${my})`}
                  fill="#091526"
                  stroke={isSelected ? "#FFFFFF" : fill}
                  strokeWidth={isSelected ? 2.5 : 2}
                />
                {showLabels && (
                  <text
                    x={mx}
                    y={my + 18}
                    textAnchor="middle"
                    className="fill-amber-300 font-mono text-[9.5px]"
                  >
                    {valve.id}
                    {isClosed ? " [CLOSED]" : isOpenedBypass ? " [BYPASS OPEN]" : ""}
                  </text>
                )}
              </g>
            );
          })}

          {/* Junctions */}
          {model.junctions.map((j) => {
            const pt = nodePositions.get(j.id);
            if (!pt) return null;
            const nr = nodeResMap.get(j.id);
            const fac = facilityMap.get(j.id);
            const isSelected =
              selectedElement?.kind === "junction" &&
              selectedElement.id === j.id;

            let fill = "#22D3EE";
            if (nr) {
              if (!nr.supplied || nr.status === "Unserved") fill = "#64748B";
              else if (nr.status === "Critical") fill = "#F43F5E";
              else if (nr.status === "Low Pressure") fill = "#F59E0B";
              else fill = "#22D3EE";
            }

            const r = j.is_valve_chamber ? 4 : fac ? 8 : 6.5;
            return (
              <g
                key={j.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectElement({ kind: "junction", id: j.id });
                }}
                className="cursor-pointer"
              >
                {fac && (
                  <circle
                    cx={pt.sx}
                    cy={pt.sy}
                    r={13}
                    fill="none"
                    stroke={
                      nr && !nr.supplied
                        ? "#F43F5E"
                        : nr && nr.pressure_m !== null && nr.pressure_m < fac.min_pressure_m
                          ? "#F59E0B"
                          : "#10B981"
                    }
                    strokeWidth={2}
                    strokeDasharray="3 2"
                  />
                )}
                <circle
                  cx={pt.sx}
                  cy={pt.sy}
                  r={r}
                  fill={fill}
                  stroke={isSelected ? "#FFFFFF" : "#07111F"}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                />
                {showLabels && !j.is_valve_chamber && (
                  <text
                    x={pt.sx}
                    y={pt.sy - 11}
                    textAnchor="middle"
                    className="fill-slate-100 font-mono text-[10px] font-semibold"
                  >
                    {j.id}
                    {nr?.pressure_m !== null && nr?.pressure_m !== undefined
                      ? ` · ${nr.pressure_m.toFixed(1)}m`
                      : ""}
                  </text>
                )}
                {showLabels && fac && (
                  <text
                    x={pt.sx}
                    y={pt.sy + 23}
                    textAnchor="middle"
                    className="fill-emerald-300 font-mono text-[9.5px] font-semibold"
                  >
                    [{fac.name}]
                  </text>
                )}
              </g>
            );
          })}

          {/* Reservoirs / Sources */}
          {model.reservoirs.map((res) => {
            const pt = nodePositions.get(res.id);
            if (!pt) return null;
            const isSelected =
              selectedElement?.kind === "reservoir" &&
              selectedElement.id === res.id;
            return (
              <g
                key={res.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectElement({ kind: "reservoir", id: res.id });
                }}
                className="cursor-pointer"
              >
                <rect
                  x={pt.sx - 9}
                  y={pt.sy - 9}
                  width={18}
                  height={18}
                  rx={3}
                  fill="#10B981"
                  stroke={isSelected ? "#FFFFFF" : "#07111F"}
                  strokeWidth={isSelected ? 2.5 : 2}
                />
                {showLabels && (
                  <text
                    x={pt.sx}
                    y={pt.sy - 14}
                    textAnchor="middle"
                    className="fill-emerald-300 font-mono text-[10.5px] font-bold"
                  >
                    {res.id} ({res.head_m ?? "?"}m)
                  </text>
                )}
              </g>
            );
          })}

          {/* Complaint GPS Pin (when Authority opens a complaint on the network map) */}
          {complaintSvgPt && complaintContext && (
            <g>
              <circle
                cx={complaintSvgPt.sx}
                cy={complaintSvgPt.sy}
                r={16}
                fill="rgba(245, 158, 11, 0.16)"
                stroke="#F59E0B"
                strokeWidth={2}
                strokeDasharray="4 2"
              />
              <circle
                cx={complaintSvgPt.sx}
                cy={complaintSvgPt.sy}
                r={5.5}
                fill="#F59E0B"
                stroke="#07111F"
                strokeWidth={1.5}
              />
              <text
                x={complaintSvgPt.sx}
                y={complaintSvgPt.sy - 20}
                textAnchor="middle"
                className="fill-amber-300 font-mono text-[10.5px] font-bold"
              >
                Complaint {complaintContext.tracking_id}
              </text>
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}
