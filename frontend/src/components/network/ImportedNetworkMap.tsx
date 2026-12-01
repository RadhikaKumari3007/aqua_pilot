import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { AlertTriangle, Maximize2, Minus, Plus, RotateCcw } from "lucide-react";
import type {
  CanonicalAsset,
  CanonicalEdge,
  CanonicalNode,
  NetworkTopologyResponse,
} from "@/types/networkData";
import { cn } from "@/lib/utils";

export interface ImportedMapLayers {
  pipelines: boolean;
  junctions: boolean;
  tanksAndReservoirs: boolean;
  valves: boolean;
  pumps: boolean;
  labels: boolean;
}

export const DEFAULT_IMPORTED_LAYERS: ImportedMapLayers = {
  pipelines: true,
  junctions: true,
  tanksAndReservoirs: true,
  valves: true,
  pumps: true,
  labels: true,
};

export type ImportedSelectedItem =
  | { kind: "edge"; item: CanonicalEdge }
  | { kind: "node"; item: CanonicalNode }
  | { kind: "asset"; item: CanonicalAsset };

interface ImportedNetworkMapProps {
  topology: NetworkTopologyResponse;
  layers?: ImportedMapLayers;
  selectedItem?: ImportedSelectedItem | null;
  onSelectItem?: (selected: ImportedSelectedItem) => void;
  heightClassName?: string;
}

const VIEW_W = 980;
const VIEW_H = 560;
const PAD = 54;

export default function ImportedNetworkMap({
  topology,
  layers = DEFAULT_IMPORTED_LAYERS,
  selectedItem = null,
  onSelectItem,
  heightClassName = "h-[500px]",
}: ImportedNetworkMapProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null,
  );

  // Reset zoom/pan automatically when switching to a newly imported dataset
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [topology.dataset_id]);

  const projector = useMemo(() => {
    const pts: [number, number][] = [];
    for (const e of topology.edges) {
      for (const c of e.coordinates) {
        if (c.length >= 2) pts.push([c[0], c[1]]);
      }
    }
    for (const n of topology.nodes) {
      const x = n.lon ?? n.raw_x;
      const y = n.lat ?? n.raw_y;
      if (x !== null && y !== null) pts.push([x, y]);
    }
    for (const a of topology.assets) {
      const x = a.lon ?? a.raw_x;
      const y = a.lat ?? a.raw_y;
      if (x !== null && y !== null) pts.push([x, y]);
    }

    if (pts.length === 0) {
      return {
        hasGeometry: false,
        project: (x: number, y: number): [number, number] => [x, y],
      };
    }

    let minX = Math.min(...pts.map((p) => p[0]));
    let maxX = Math.max(...pts.map((p) => p[0]));
    let minY = Math.min(...pts.map((p) => p[1]));
    let maxY = Math.max(...pts.map((p) => p[1]));

    // Apply cosine-latitude aspect ratio correction for WGS84 coordinates
    const isWgs = topology.coordinate_system === "EPSG:4326";
    const avgLat = (minY + maxY) / 2;
    const xScaleFactor = isWgs ? Math.max(0.2, Math.cos((avgLat * Math.PI) / 180)) : 1;

    const spanX = Math.max((maxX - minX) * xScaleFactor, 1e-5);
    const spanY = Math.max(maxY - minY, 1e-5);

    const drawW = VIEW_W - PAD * 2;
    const drawH = VIEW_H - PAD * 2;
    const scale = Math.min(drawW / spanX, drawH / spanY);

    const contentW = spanX * scale;
    const contentH = spanY * scale;
    const offsetX = PAD + (drawW - contentW) / 2;
    const offsetY = PAD + (drawH - contentH) / 2;

    return {
      hasGeometry: true,
      project: (x: number, y: number): [number, number] => {
        const px = offsetX + (x - minX) * xScaleFactor * scale;
        // Invert Y because latitude / northing increases upward while SVG Y increases downward
        const py = offsetY + (maxY - y) * scale;
        return [px, py];
      },
    };
  }, [topology]);

  const resetView = () => {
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
    setPan({
      x: dragOrigin.current.px + (e.clientX - dragOrigin.current.x),
      y: dragOrigin.current.py + (e.clientY - dragOrigin.current.y),
    });
  };

  const handleMouseUp = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  const boundsLabel = topology.bounds_wgs84
    ? `WGS84 [${topology.bounds_wgs84.map((v) => v.toFixed(4)).join(", ")}]`
    : topology.bounds_raw
      ? `Unprojected [${topology.bounds_raw.map((v) => v.toFixed(1)).join(", ")}]`
      : "No coordinate bounds";

  return (
    <div className="relative flex flex-col overflow-hidden rounded-lg border border-aqua-line bg-[#060E1A]">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-aqua-line/80 bg-aqua-panel/90 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-aqua-cyan">
            Imported GIS Network · {topology.dataset_name}
          </span>
          <span className="rounded border border-aqua-blue/35 bg-aqua-blue/10 px-1.5 py-0.5 font-mono text-[9.5px] text-aqua-blue">
            {boundsLabel}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
            aria-label="Zoom out imported map"
            className="grid h-7 w-7 place-items-center rounded border border-aqua-line bg-aqua-deep text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="numeric w-11 text-center font-mono text-[10.5px] text-aqua-muted">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4.0, Number((z + 0.2).toFixed(2))))}
            aria-label="Zoom in imported map"
            className="grid h-7 w-7 place-items-center rounded border border-aqua-line bg-aqua-deep text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="ml-1 inline-flex h-7 items-center gap-1 rounded border border-aqua-line bg-aqua-deep px-2 font-mono text-[10px] text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset View</span>
          </button>
          <button
            type="button"
            onClick={resetView}
            title="Fit to dataset bounds"
            className="inline-flex h-7 items-center gap-1 rounded border border-aqua-line bg-aqua-deep px-2 font-mono text-[10px] text-aqua-cyan hover:border-aqua-cyan/40"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Fit Bounds</span>
          </button>
        </div>
      </div>

      {topology.coordinate_system === "UNPROJECTED_LOCAL" && (
        <div className="flex items-center gap-2 border-b border-aqua-amber/30 bg-aqua-amber/10 px-3 py-1.5 text-[11px] text-aqua-amber">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Unknown or missing CRS — displaying raw unprojected coordinates. Metric
            lengths and geographic WGS84 projection are withheld.
          </span>
        </div>
      )}

      {/* SVG Map Canvas */}
      <div className={cn("relative w-full overflow-hidden aqua-grid-bg", heightClassName)}>
        {!projector.hasGeometry ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-aqua-muted">
            <p className="font-semibold text-aqua-ink">
              No spatial geometries available in this uploaded dataset.
            </p>
            <p className="mt-1">
              Tabular asset records without coordinates are visible in the Network Data
              Intelligence readiness report.
            </p>
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            className={cn(
              "h-full w-full select-none",
              dragging ? "cursor-grabbing" : "cursor-grab",
            )}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            role="img"
            aria-label={`Imported GIS water network map for ${topology.dataset_name}`}
          >
            <g
              transform={`translate(${pan.x + (VIEW_W * (1 - zoom)) / 2}, ${
                pan.y + (VIEW_H * (1 - zoom)) / 2
              }) scale(${zoom})`}
            >
              {/* Pipelines */}
              {layers.pipelines &&
                topology.edges.map((edge) => {
                  if (edge.coordinates.length < 2) return null;
                  const ptsStr = edge.coordinates
                    .map((c) => projector.project(c[0], c[1]).join(","))
                    .join(" ");

                  const isSelected =
                    selectedItem?.kind === "edge" && selectedItem.item.id === edge.id;

                  const stroke =
                    edge.connection_status === "confirmed"
                      ? "#16C7D9"
                      : edge.connection_status === "inferred"
                        ? "#F5B942"
                        : edge.connection_status === "ambiguous"
                          ? "#F05D64"
                          : "#8FA3B8";

                  const dash =
                    edge.connection_status === "confirmed"
                      ? undefined
                      : edge.connection_status === "unconnected"
                        ? "3 4"
                        : "6 4";

                  const width =
                    edge.diameter_mm && edge.diameter_mm >= 300
                      ? 4.4
                      : edge.diameter_mm && edge.diameter_mm >= 200
                        ? 3.4
                        : 2.8;

                  const midIdx = Math.floor(edge.coordinates.length / 2);
                  const [mx, my] = projector.project(
                    edge.coordinates[midIdx][0],
                    edge.coordinates[midIdx][1],
                  );

                  return (
                    <g
                      key={edge.id}
                      data-interactive="true"
                      className="cursor-pointer"
                      onClick={() => onSelectItem?.({ kind: "edge", item: edge })}
                    >
                      <polyline
                        points={ptsStr}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                      />
                      {isSelected && (
                        <polyline
                          points={ptsStr}
                          fill="none"
                          stroke="#F4F7FB"
                          strokeOpacity={0.45}
                          strokeWidth={width + 6}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                      <polyline
                        points={ptsStr}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={isSelected ? width + 1.2 : width}
                        strokeDasharray={dash}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {layers.labels && (
                        <text
                          x={mx}
                          y={my - 7}
                          textAnchor="middle"
                          fill={isSelected ? "#F4F7FB" : "#8FA3B8"}
                          fontSize={8.5}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {edge.id}
                        </text>
                      )}
                    </g>
                  );
                })}

              {/* Nodes (Junctions + Tanks/Reservoirs) */}
              {topology.nodes.map((node) => {
                const isTankOrRes =
                  node.node_type === "reservoir" || node.node_type === "tank";
                if (isTankOrRes && !layers.tanksAndReservoirs) return null;
                if (!isTankOrRes && !layers.junctions) return null;

                const xRaw = node.lon ?? node.raw_x;
                const yRaw = node.lat ?? node.raw_y;
                if (xRaw === null || yRaw === null) return null;
                const [px, py] = projector.project(xRaw, yRaw);

                const isSelected =
                  selectedItem?.kind === "node" && selectedItem.item.id === node.id;

                return (
                  <g
                    key={node.id}
                    data-interactive="true"
                    transform={`translate(${px}, ${py})`}
                    className="cursor-pointer"
                    onClick={() => onSelectItem?.({ kind: "node", item: node })}
                  >
                    <circle r={12} fill="transparent" />
                    {isSelected && (
                      <circle
                        r={11}
                        fill="none"
                        stroke="#F4F7FB"
                        strokeWidth={1.6}
                      />
                    )}
                    {isTankOrRes ? (
                      <rect
                        x={-8}
                        y={-8}
                        width={16}
                        height={16}
                        rx={3}
                        fill="#122438"
                        stroke="#35C98A"
                        strokeWidth={2}
                      />
                    ) : (
                      <circle
                        r={4.8}
                        fill={node.provenance === "inferred" ? "#F5B942" : "#328BFF"}
                        stroke="#07111F"
                        strokeWidth={1.6}
                      />
                    )}
                    {layers.labels && (
                      <text
                        y={-11}
                        textAnchor="middle"
                        fill={node.provenance === "inferred" ? "#F5B942" : "#F4F7FB"}
                        fontSize={8.5}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {node.id}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Equipment Assets (Valves & Pumps) */}
              {topology.assets.map((asset) => {
                if (asset.asset_type === "valve" && !layers.valves) return null;
                if (asset.asset_type === "pump" && !layers.pumps) return null;

                const xRaw = asset.lon ?? asset.raw_x;
                const yRaw = asset.lat ?? asset.raw_y;
                if (xRaw === null || yRaw === null) return null;
                const [px, py] = projector.project(xRaw, yRaw);

                const isSelected =
                  selectedItem?.kind === "asset" && selectedItem.item.id === asset.id;

                return (
                  <g
                    key={asset.id}
                    data-interactive="true"
                    transform={`translate(${px}, ${py})`}
                    className="cursor-pointer"
                    onClick={() => onSelectItem?.({ kind: "asset", item: asset })}
                  >
                    <rect x={-11} y={-11} width={22} height={22} fill="transparent" />
                    {isSelected && (
                      <circle
                        r={12}
                        fill="none"
                        stroke="#F4F7FB"
                        strokeWidth={1.5}
                      />
                    )}
                    {asset.asset_type === "valve" ? (
                      <>
                        <polygon
                          points="-6,-5 0,0 -6,5"
                          fill="#F59E0B"
                          stroke="#07111F"
                          strokeWidth={1}
                        />
                        <polygon
                          points="6,-5 0,0 6,5"
                          fill="#F59E0B"
                          stroke="#07111F"
                          strokeWidth={1}
                        />
                      </>
                    ) : (
                      <>
                        <circle
                          r={8}
                          fill="#122438"
                          stroke="#35C98A"
                          strokeWidth={2}
                        />
                        <polygon points="-3,-4 5,0 -3,4" fill="#35C98A" />
                      </>
                    )}
                    {layers.labels && (
                      <text
                        y={15}
                        textAnchor="middle"
                        fill={asset.asset_type === "valve" ? "#F59E0B" : "#35C98A"}
                        fontSize={8.5}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {asset.id}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-aqua-line/80 bg-aqua-panel/90 px-3 py-2 text-[11px] text-aqua-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-aqua-cyan" />
          Confirmed Pipeline
        </span>
        <span className="inline-flex items-center gap-1.5 text-aqua-amber">
          <span className="h-0.5 w-4 border-b-2 border-dashed border-aqua-amber" />
          Inferred Connection
        </span>
        <span className="inline-flex items-center gap-1.5 text-aqua-critical">
          <span className="h-0.5 w-4 border-b-2 border-dashed border-aqua-critical" />
          Ambiguous
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-b-2 border-dotted border-aqua-muted" />
          Unconnected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-aqua-blue" />
          Source Junction
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-aqua-amber" />
          Inferred Junction
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-aqua-emerald bg-aqua-elevated" />
          Tank / Pump
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-sm bg-[#F59E0B]" />
          Valve
        </span>
      </div>
    </div>
  );
}
