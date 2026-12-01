import { Layers, ShieldAlert, X } from "lucide-react";
import StatusPill from "@/components/aqua/StatusPill";
import type { ImportedSelectedItem } from "./ImportedNetworkMap";

interface ImportedAssetInspectorProps {
  selected: ImportedSelectedItem | null;
  onClose?: () => void;
}

export default function ImportedAssetInspector({
  selected,
  onClose,
}: ImportedAssetInspectorProps) {
  if (!selected) {
    return (
      <div className="flex h-full flex-col justify-between rounded-lg border border-aqua-line bg-aqua-panel p-4">
        <div>
          <div className="flex items-center gap-2 text-aqua-cyan">
            <Layers className="h-4 w-4" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
              Imported GIS Inspector
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-aqua-muted">
            Click any imported pipeline, junction, valve, pump, or tank/reservoir
            on the map to inspect extracted source attributes, geometry metrics,
            and connectivity provenance.
          </p>
        </div>

        <div className="mt-4 rounded-md border border-aqua-amber/35 bg-aqua-amber/10 p-3 text-[11.5px] text-aqua-muted">
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-amber">
            GIS Layer Scope
          </p>
          <p className="mt-1">
            Live pressure, flow, burst status, and operating valve state are not
            present in GIS files alone and remain unpopulated until telemetry /
            EPANET data are linked.
          </p>
        </div>
      </div>
    );
  }

  let title = "";
  let subtitle = "";
  let pillLabel = "";
  let pillTone: "healthy" | "warning" | "critical" | "info" | "neutral" = "info";
  let coreRows: { label: string; value: string }[] = [];
  let rawAttrs: Record<string, unknown> = {};

  if (selected.kind === "edge") {
    const e = selected.item;
    title = `Pipeline: ${e.id}`;
    subtitle = `Source layer: ${e.source_layer}`;
    pillLabel = e.connection_status.toUpperCase();
    pillTone =
      e.connection_status === "confirmed"
        ? "healthy"
        : e.connection_status === "inferred"
          ? "warning"
          : e.connection_status === "ambiguous"
            ? "critical"
            : "neutral";
    coreRows = [
      { label: "Source ID", value: e.source_id ?? "Missing in source" },
      { label: "Start Node", value: `${e.start_node_id ?? "Unconnected"} (${e.start_connection_method})` },
      { label: "End Node", value: `${e.end_node_id ?? "Unconnected"} (${e.end_connection_method})` },
      {
        label: "Length",
        value:
          e.length_m !== null
            ? `${e.length_m} m (${e.length_status === "computed_metric" ? "Computed" : "Source attr"})`
            : "Unavailable (Unknown CRS)",
      },
      {
        label: "Diameter",
        value: e.diameter_mm !== null ? `${e.diameter_mm} mm` : "Missing",
      },
      { label: "Material", value: e.material ?? "Missing" },
      {
        label: "Roughness",
        value: e.roughness !== null ? String(e.roughness) : "Missing",
      },
      { label: "Coordinate System", value: e.coordinate_system },
    ];
    rawAttrs = e.attributes;
  } else if (selected.kind === "node") {
    const n = selected.item;
    title = `${n.node_type.toUpperCase()}: ${n.id}`;
    subtitle = `Source layer: ${n.source_layer}`;
    pillLabel = n.provenance === "inferred" ? "INFERRED NODE" : "SOURCE NODE";
    pillTone = n.provenance === "inferred" ? "warning" : "healthy";
    coreRows = [
      { label: "Source ID", value: n.source_id ?? "None" },
      { label: "Node Type", value: n.node_type },
      {
        label: "Coordinates",
        value:
          n.lon !== null && n.lat !== null
            ? `${n.lon.toFixed(6)}, ${n.lat.toFixed(6)} (WGS84)`
            : n.raw_x !== null && n.raw_y !== null
              ? `${n.raw_x}, ${n.raw_y} (Raw)`
              : "None",
      },
      {
        label: "Elevation",
        value: n.elevation !== null ? `${n.elevation} m` : "Missing",
      },
    ];
    rawAttrs = n.attributes;
  } else {
    const a = selected.item;
    title = `${a.asset_type.toUpperCase()}: ${a.id}`;
    subtitle = `Source layer: ${a.source_layer}`;
    pillLabel = a.status ?? "SOURCE ASSET";
    pillTone = "info";
    coreRows = [
      { label: "Source ID", value: a.source_id ?? "Missing" },
      { label: "Attached Pipe", value: a.attached_edge_id ?? "Not snapped" },
      {
        label: "Diameter",
        value: a.diameter_mm !== null ? `${a.diameter_mm} mm` : "Not provided",
      },
      {
        label: "Coordinates",
        value:
          a.lon !== null && a.lat !== null
            ? `${a.lon.toFixed(6)}, ${a.lat.toFixed(6)} (WGS84)`
            : a.raw_x !== null && a.raw_y !== null
              ? `${a.raw_x}, ${a.raw_y} (Raw)`
              : "None",
      },
    ];
    rawAttrs = a.attributes;
  }

  const attrEntries = Object.entries(rawAttrs).slice(0, 10);

  return (
    <div className="flex h-full flex-col justify-between rounded-lg border border-aqua-line bg-aqua-panel p-4">
      <div>
        <div className="flex items-start justify-between gap-2 border-b border-aqua-line/80 pb-3">
          <div>
            <StatusPill tone={pillTone} dot>
              {pillLabel}
            </StatusPill>
            <h3 className="mt-2 font-mono text-sm font-bold text-aqua-ink">
              {title}
            </h3>
            <p className="text-xs text-aqua-muted">{subtitle}</p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Clear selected GIS asset"
              className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted hover:text-aqua-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <dl className="mt-3 divide-y divide-aqua-line/50 text-xs">
          {coreRows.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between gap-2 py-1.5"
            >
              <dt className="text-aqua-muted">{r.label}</dt>
              <dd className="numeric text-right font-mono font-medium text-aqua-ink">
                {r.value}
              </dd>
            </div>
          ))}
        </dl>

        {attrEntries.length > 0 && (
          <div className="mt-3 border-t border-aqua-line/70 pt-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
              Preserved Source Attributes
            </p>
            <dl className="mt-1.5 max-h-40 space-y-1 overflow-y-auto text-[11px]">
              {attrEntries.map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-2 rounded bg-aqua-deep/60 px-2 py-1"
                >
                  <dt className="truncate font-mono text-aqua-muted">{k}</dt>
                  <dd className="truncate font-mono text-aqua-ink">
                    {v === null || v === undefined ? "—" : String(v)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-md border border-aqua-line bg-aqua-deep/60 p-2.5 text-[11px] text-aqua-muted">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-aqua-amber" />
        <span>
          Extracted from uploaded GIS source. Live pressure/flow telemetry is
          not available from GIS files alone.
        </span>
      </div>
    </div>
  );
}
