import { useMemo, useRef, useState, type MouseEvent } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { useAquaPilot } from "@/context/AquaPilotContext";
import { cn } from "@/lib/utils";

export type SelectedAsset =
  | { kind: "pipe"; id: string }
  | { kind: "junction"; id: string }
  | { kind: "valve"; id: string }
  | { kind: "reservoir"; id: string }
  | { kind: "pump"; id: string }
  | { kind: "sensor"; id: string };

export interface SchematicLayers {
  pipes: boolean;
  junctions: boolean;
  valves: boolean;
  sensors: boolean;
  facilities: boolean;
  labels: boolean;
  zones: boolean;
}

export const DEFAULT_LAYERS: SchematicLayers = {
  pipes: true,
  junctions: true,
  valves: true,
  sensors: true,
  facilities: true,
  labels: true,
  zones: true,
};

export interface ScenarioOverlay {
  closedValveIds: string[];
  isolatedPipeIds: string[];
  depressurizedNodeIds: string[];
  violatedFacilityNodeIds?: string[];
}

interface NetworkSchematicProps {
  compact?: boolean;
  layers?: SchematicLayers;
  selectedAsset?: SelectedAsset | null;
  onSelectAsset?: (asset: SelectedAsset) => void;
  highlightPipeIds?: string[];
  highlightNodeIds?: string[];
  scenarioOverlay?: ScenarioOverlay;
  heightClassName?: string;
  showControls?: boolean;
  showLegend?: boolean;
}

const ZONE_BOXES = [
  { name: "NORTH TRUNK", x: 245, y: 88, w: 425, h: 98 },
  { name: "CENTRAL MAIN", x: 245, y: 205, w: 425, h: 112 },
  { name: "CIVIC CORE", x: 245, y: 340, w: 260, h: 112 },
  { name: "HOSPITAL CORRIDOR", x: 560, y: 340, w: 245, h: 112 },
  { name: "SOUTH SECTOR", x: 245, y: 472, w: 560, h: 86 },
];

export default function NetworkSchematic({
  compact = false,
  layers = DEFAULT_LAYERS,
  selectedAsset = null,
  onSelectAsset,
  highlightPipeIds = ["P-104"],
  highlightNodeIds = [],
  scenarioOverlay,
  heightClassName = "h-[480px]",
  showControls = true,
  showLegend = true,
}: NetworkSchematicProps) {
  const { reservoirs, pumps, junctions, pipelines, valves, sensors, facilities } =
    useAquaPilot();

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null,
  );

  const nodePositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const r of reservoirs) map.set(r.id, { x: r.x, y: r.y });
    for (const j of junctions) map.set(j.id, { x: j.x, y: j.y });
    return map;
  }, [reservoirs, junctions]);

  const facilityByNode = useMemo(() => {
    const map = new Map<string, (typeof facilities)[number]>();
    for (const f of facilities) map.set(f.connectedNodeId, f);
    return map;
  }, [facilities]);

  const fitToNetwork = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleMouseDown = (e: MouseEvent<SVGSVGElement>) => {
    if ((e.target as SVGElement).dataset.interactive === "true") return;
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };

  const handleMouseMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!dragging || !dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.x;
    const dy = e.clientY - dragOrigin.current.y;
    setPan({ x: dragOrigin.current.px + dx, y: dragOrigin.current.py + dy });
  };

  const handleMouseUp = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  return (
    <div className="relative flex flex-col overflow-hidden rounded-lg border border-aqua-line bg-[#060E1A]">
      {/* Top Overlay Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-aqua-line/80 bg-aqua-panel/90 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-aqua-cyan">
            Hydraulic Schematic · Demo Zone 01
          </span>
          <span className="hidden rounded border border-aqua-amber/35 bg-aqua-amber/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-aqua-amber sm:inline-block">
            Illustrative Topology
          </span>
        </div>

        {showControls && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
              aria-label="Zoom out schematic"
              className="grid h-7 w-7 place-items-center rounded border border-aqua-line bg-aqua-deep text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="numeric w-11 text-center font-mono text-[10.5px] text-aqua-muted">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
              aria-label="Zoom in schematic"
              className="grid h-7 w-7 place-items-center rounded border border-aqua-line bg-aqua-deep text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={fitToNetwork}
              aria-label="Fit schematic to view"
              className="ml-1 inline-flex h-7 items-center gap-1 rounded border border-aqua-line bg-aqua-deep px-2 font-mono text-[10px] text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Fit</span>
            </button>
          </div>
        )}
      </div>

      {/* SVG Canvas */}
      <div className={cn("relative w-full overflow-hidden aqua-grid-bg", heightClassName)}>
        <svg
          viewBox="0 0 980 575"
          className={cn(
            "h-full w-full select-none",
            dragging ? "cursor-grabbing" : "cursor-grab",
          )}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          role="img"
          aria-label="AquaPilot urban water distribution network engineering schematic"
        >
          <defs>
            <marker
              id="flow-arrow"
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="4.5"
              markerHeight="4.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#328BFF" fillOpacity="0.65" />
            </marker>
          </defs>

          <g
            transform={`translate(${pan.x + (980 * (1 - zoom)) / 2}, ${
              pan.y + (575 * (1 - zoom)) / 2
            }) scale(${zoom})`}
          >
            {/* Zone Enclosures */}
            {layers.zones &&
              ZONE_BOXES.map((z) => (
                <g key={z.name}>
                  <rect
                    x={z.x}
                    y={z.y}
                    width={z.w}
                    height={z.h}
                    rx={8}
                    fill="#0D1B2A"
                    fillOpacity={0.28}
                    stroke="#1E334D"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                  />
                  <text
                    x={z.x + 10}
                    y={z.y + 14}
                    fill="#647B94"
                    fontSize={9}
                    fontFamily="JetBrains Mono, monospace"
                    letterSpacing="0.12em"
                  >
                    {z.name}
                  </text>
                </g>
              ))}

            {/* Pipelines */}
            {layers.pipes &&
              pipelines.map((pipe) => {
                const start = nodePositions.get(pipe.startNodeId);
                const end = nodePositions.get(pipe.endNodeId);
                if (!start || !end) return null;

                const isSelected =
                  selectedAsset?.kind === "pipe" && selectedAsset.id === pipe.id;
                const isHighlighted = highlightPipeIds.includes(pipe.id);
                const isIsolated =
                  scenarioOverlay?.isolatedPipeIds.includes(pipe.id) ?? false;
                const isBurst = pipe.status === "Suspected Burst" || isHighlighted;

                const strokeWidth =
                  pipe.diameterMm >= 350 ? 5.2 : pipe.diameterMm >= 300 ? 4.2 : 3.2;

                let stroke = "#328BFF";
                if (isIsolated) stroke = "#4B627D";
                else if (isBurst) stroke = "#F05D64";
                else if (pipe.status === "Degraded") stroke = "#F5B942";
                else if (pipe.diameterMm >= 300) stroke = "#16C7D9";

                const midX = (start.x + end.x) / 2;
                const midY = (start.y + end.y) / 2;

                return (
                  <g
                    key={pipe.id}
                    data-interactive="true"
                    className={onSelectAsset ? "cursor-pointer" : undefined}
                    onClick={() => onSelectAsset?.({ kind: "pipe", id: pipe.id })}
                  >
                    {/* Invisible hit area for easy clicking */}
                    <line
                      x1={start.x}
                      y1={start.y}
                      x2={end.x}
                      y2={end.y}
                      stroke="transparent"
                      strokeWidth={14}
                    />
                    {isSelected && (
                      <line
                        x1={start.x}
                        y1={start.y}
                        x2={end.x}
                        y2={end.y}
                        stroke="#F4F7FB"
                        strokeOpacity={0.35}
                        strokeWidth={strokeWidth + 6}
                        strokeLinecap="round"
                      />
                    )}
                    <line
                      x1={start.x}
                      y1={start.y}
                      x2={end.x}
                      y2={end.y}
                      stroke={stroke}
                      strokeWidth={isSelected ? strokeWidth + 1.2 : strokeWidth}
                      strokeDasharray={isIsolated ? "6 4" : undefined}
                      strokeLinecap="round"
                      markerMid="url(#flow-arrow)"
                    />

                    {/* Suspected Burst Pulse Marker */}
                    {pipe.status === "Suspected Burst" && !isIsolated && (
                      <g transform={`translate(${midX}, ${midY - 2})`}>
                        <circle
                          r={16}
                          fill="#F05D64"
                          fillOpacity={0.18}
                          stroke="#F05D64"
                          strokeWidth={1.5}
                          strokeDasharray="3 2"
                        />
                        <circle r={5.5} fill="#F05D64" />
                        <text
                          y={-21}
                          textAnchor="middle"
                          fill="#F05D64"
                          fontSize={9.5}
                          fontWeight={700}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          SUSPECTED BURST ({pipe.id})
                        </text>
                      </g>
                    )}

                    {layers.labels && !compact && (
                      <text
                        x={midX}
                        y={midY - 7}
                        textAnchor="middle"
                        fill={isSelected ? "#F4F7FB" : "#8FA3B8"}
                        fontSize={8.5}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {pipe.id}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Valves (Bowtie hydraulic symbol) */}
            {layers.valves &&
              valves.map((valve) => {
                const isSelected =
                  selectedAsset?.kind === "valve" && selectedAsset.id === valve.id;
                const isScenarioClosed =
                  scenarioOverlay?.closedValveIds.includes(valve.id) ?? false;
                const isClosed = isScenarioClosed || valve.state === "Closed";

                const fill = isClosed
                  ? "#F05D64"
                  : valve.state === "Throttled"
                    ? "#F5B942"
                    : "#16C7D9";

                return (
                  <g
                    key={valve.id}
                    data-interactive="true"
                    transform={`translate(${valve.x}, ${valve.y})`}
                    className={onSelectAsset ? "cursor-pointer" : undefined}
                    onClick={() => onSelectAsset?.({ kind: "valve", id: valve.id })}
                  >
                    {isSelected && (
                      <circle
                        r={14}
                        fill="none"
                        stroke="#F4F7FB"
                        strokeWidth={1.5}
                      />
                    )}
                    <rect
                      x={-11}
                      y={-11}
                      width={22}
                      height={22}
                      fill="transparent"
                    />
                    <polygon
                      points="-7,-5 0,0 -7,5"
                      fill={fill}
                      stroke="#07111F"
                      strokeWidth={1}
                    />
                    <polygon
                      points="7,-5 0,0 7,5"
                      fill={fill}
                      stroke="#07111F"
                      strokeWidth={1}
                    />
                    {isClosed && (
                      <line
                        x1={-7}
                        y1={-7}
                        x2={7}
                        y2={7}
                        stroke="#F4F7FB"
                        strokeWidth={1.8}
                      />
                    )}
                    {(layers.labels || isScenarioClosed) && (
                      <text
                        y={15}
                        textAnchor="middle"
                        fill={isClosed ? "#F05D64" : "#F5B942"}
                        fontSize={8.5}
                        fontWeight={isScenarioClosed ? 700 : 500}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {valve.id}
                        {isScenarioClosed ? " [CLOSED]" : ""}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Pumps */}
            {pumps.map((pump) => {
              const isSelected =
                selectedAsset?.kind === "pump" && selectedAsset.id === pump.id;
              return (
                <g
                  key={pump.id}
                  data-interactive="true"
                  transform={`translate(${pump.x}, ${pump.y})`}
                  className={onSelectAsset ? "cursor-pointer" : undefined}
                  onClick={() => onSelectAsset?.({ kind: "pump", id: pump.id })}
                >
                  <circle
                    r={12}
                    fill="#122438"
                    stroke={isSelected ? "#F4F7FB" : "#35C98A"}
                    strokeWidth={2}
                  />
                  <polygon
                    points="-4,-5 6,0 -4,5"
                    fill="#35C98A"
                  />
                  {layers.labels && (
                    <text
                      y={22}
                      textAnchor="middle"
                      fill="#35C98A"
                      fontSize={8.5}
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {pump.id}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Reservoirs */}
            {reservoirs.map((res) => {
              const isSelected =
                selectedAsset?.kind === "reservoir" && selectedAsset.id === res.id;
              return (
                <g
                  key={res.id}
                  data-interactive="true"
                  transform={`translate(${res.x}, ${res.y})`}
                  className={onSelectAsset ? "cursor-pointer" : undefined}
                  onClick={() =>
                    onSelectAsset?.({ kind: "reservoir", id: res.id })
                  }
                >
                  <rect
                    x={-22}
                    y={-16}
                    width={44}
                    height={32}
                    rx={4}
                    fill="#122438"
                    stroke={isSelected ? "#F4F7FB" : "#16C7D9"}
                    strokeWidth={2}
                  />
                  <line
                    x1={-16}
                    y1={-2}
                    x2={16}
                    y2={-2}
                    stroke="#16C7D9"
                    strokeWidth={1.5}
                  />
                  <line
                    x1={-16}
                    y1={5}
                    x2={16}
                    y2={5}
                    stroke="#328BFF"
                    strokeWidth={1.5}
                  />
                  <text
                    y={-22}
                    textAnchor="middle"
                    fill="#16C7D9"
                    fontSize={9.5}
                    fontWeight={700}
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {res.id}
                  </text>
                  {!compact && (
                    <text
                      y={28}
                      textAnchor="middle"
                      fill="#8FA3B8"
                      fontSize={8}
                      fontFamily="Inter, sans-serif"
                    >
                      {res.headM} m head
                    </text>
                  )}
                </g>
              );
            })}

            {/* Junctions & Critical Facility Markers */}
            {layers.junctions &&
              junctions.map((j) => {
                const isSelected =
                  selectedAsset?.kind === "junction" && selectedAsset.id === j.id;
                const facility = facilityByNode.get(j.id);
                const isHighlighted = highlightNodeIds.includes(j.id);
                const isDepressurized =
                  scenarioOverlay?.depressurizedNodeIds.includes(j.id) ?? false;
                const isViolated =
                  scenarioOverlay?.violatedFacilityNodeIds?.includes(j.id) ?? false;

                let fill = "#328BFF";
                if (isViolated || j.status === "Suspected Burst") fill = "#F05D64";
                else if (isDepressurized || j.status === "Degraded") fill = "#F5B942";
                else if (facility) fill = "#35C98A";

                return (
                  <g
                    key={j.id}
                    data-interactive="true"
                    transform={`translate(${j.x}, ${j.y})`}
                    className={onSelectAsset ? "cursor-pointer" : undefined}
                    onClick={() => onSelectAsset?.({ kind: "junction", id: j.id })}
                  >
                    <circle r={14} fill="transparent" />
                    {(isSelected || isHighlighted || isViolated) && (
                      <circle
                        r={12}
                        fill="none"
                        stroke={isViolated ? "#F05D64" : "#F4F7FB"}
                        strokeWidth={1.8}
                        strokeDasharray={isViolated ? "3 2" : undefined}
                      />
                    )}
                    {layers.facilities && facility && (
                      <rect
                        x={-9}
                        y={-9}
                        width={18}
                        height={18}
                        rx={4}
                        fill={isViolated ? "#F05D64" : "#35C98A"}
                        fillOpacity={0.18}
                        stroke={isViolated ? "#F05D64" : "#35C98A"}
                        strokeWidth={1.4}
                      />
                    )}
                    <circle
                      r={5.5}
                      fill={fill}
                      stroke="#07111F"
                      strokeWidth={1.8}
                    />
                    {layers.labels && (
                      <text
                        y={-13}
                        textAnchor="middle"
                        fill="#F4F7FB"
                        fontSize={9}
                        fontWeight={600}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {j.id}
                      </text>
                    )}
                    {layers.facilities && facility && !compact && (
                      <text
                        y={21}
                        textAnchor="middle"
                        fill={isViolated ? "#F05D64" : "#35C98A"}
                        fontSize={8}
                        fontWeight={600}
                        fontFamily="Inter, sans-serif"
                      >
                        {facility.name}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Sensors */}
            {layers.sensors &&
              sensors.map((s) => {
                const pos = nodePositions.get(s.connectedNodeId);
                if (!pos) return null;
                const isSelected =
                  selectedAsset?.kind === "sensor" && selectedAsset.id === s.id;
                const offsetX = s.parameter === "Flow" ? -18 : 16;
                const offsetY = s.parameter === "Flow" ? -14 : -14;
                const color =
                  s.status === "Critical"
                    ? "#F05D64"
                    : s.status === "Warning"
                      ? "#F5B942"
                      : s.status === "Offline"
                        ? "#8FA3B8"
                        : "#A78BFA";

                return (
                  <g
                    key={s.id}
                    data-interactive="true"
                    transform={`translate(${pos.x + offsetX}, ${pos.y + offsetY})`}
                    className={onSelectAsset ? "cursor-pointer" : undefined}
                    onClick={() => onSelectAsset?.({ kind: "sensor", id: s.id })}
                  >
                    <polygon
                      points="0,-5 5,0 0,5 -5,0"
                      fill={color}
                      stroke={isSelected ? "#F4F7FB" : "#07111F"}
                      strokeWidth={1.2}
                    />
                  </g>
                );
              })}
          </g>
        </svg>
      </div>

      {/* Legend */}
      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-aqua-line/80 bg-aqua-panel/90 px-3 py-2 text-[11px] text-aqua-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-aqua-cyan bg-aqua-elevated" />
            Reservoir
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-aqua-emerald" />
            Pump / Protected Facility
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-aqua-blue" />
            Junction / Main Pipe
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm bg-aqua-cyan" />
            Isolation Valve
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rotate-45 bg-aqua-sensor" />
            Simulated Sensor
          </span>
          <span className="inline-flex items-center gap-1.5 text-aqua-critical">
            <span className="h-2.5 w-2.5 rounded-full bg-aqua-critical" />
            Suspected Burst / Closed Valve
          </span>
        </div>
      )}
    </div>
  );
}
