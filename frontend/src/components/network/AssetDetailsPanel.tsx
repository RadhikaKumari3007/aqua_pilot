import { Link } from "react-router-dom";
import { ArrowRight, Layers, ShieldAlert, X } from "lucide-react";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import StatusPill from "@/components/aqua/StatusPill";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { SelectedAsset } from "./NetworkSchematic";

interface AssetDetailsPanelProps {
  selectedAsset: SelectedAsset | null;
  onClose?: () => void;
}

export default function AssetDetailsPanel({
  selectedAsset,
  onClose,
}: AssetDetailsPanelProps) {
  const { pipelines, junctions, valves, reservoirs, pumps, sensors, facilities } =
    useAquaPilot();

  if (!selectedAsset) {
    return (
      <div className="flex h-full flex-col justify-between rounded-lg border border-aqua-line bg-aqua-panel p-4">
        <div>
          <div className="flex items-center gap-2 text-aqua-cyan">
            <Layers className="h-4 w-4" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em]">
              Asset Inspector
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-aqua-muted">
            Select any pipeline, junction, isolation valve, reservoir, pump, or
            sensor on the schematic to inspect its hydraulic properties.
          </p>
        </div>

        <div className="mt-4 rounded-md border border-aqua-line/80 bg-aqua-deep/70 p-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-aqua-amber">
            Illustrative Demo Data
          </p>
          <p className="mt-1 text-[11.5px] text-aqua-muted">
            Tip: Click <strong className="text-aqua-ink">P-104</strong> (red
            highlighted central main) or{" "}
            <strong className="text-aqua-ink">J-210</strong> (City General
            Hospital node) to inspect active incident context.
          </p>
        </div>
      </div>
    );
  }

  let title = selectedAsset.id;
  let subtitle = "";
  let status = "Operational";
  let provenance: "SIMULATED" | "IMPORTED" = "IMPORTED";
  let rows: { label: string; value: string }[] = [];
  let facilityNote: string | null = null;

  if (selectedAsset.kind === "pipe") {
    const p = pipelines.find((x) => x.id === selectedAsset.id);
    if (p) {
      title = `Pipe ID: ${p.id}`;
      subtitle = p.name;
      status = p.status;
      provenance = p.provenance === "SIMULATED" ? "SIMULATED" : "IMPORTED";
      rows = [
        { label: "Start Node", value: p.startNodeId },
        { label: "End Node", value: p.endNodeId },
        { label: "Length", value: `${p.lengthM} m` },
        { label: "Diameter", value: `${p.diameterMm} mm` },
        { label: "Material", value: p.material },
        { label: "Zone", value: p.zone },
        { label: "Flow (Sim)", value: `${p.flowLps} L/s` },
        { label: "Velocity (Sim)", value: `${p.velocityMs} m/s` },
        { label: "Status", value: p.status },
      ];
    }
  } else if (selectedAsset.kind === "junction") {
    const j = junctions.find((x) => x.id === selectedAsset.id);
    const fac = facilities.find((f) => f.connectedNodeId === selectedAsset.id);
    if (j) {
      title = `Junction ID: ${j.id}`;
      subtitle = j.label;
      status = j.status;
      provenance = "SIMULATED";
      rows = [
        { label: "Zone", value: j.zone },
        { label: "Elevation", value: `${j.elevationM} m` },
        { label: "Base Demand", value: `${j.baseDemandLps} L/s` },
        { label: "Current Pressure (Sim)", value: `${j.pressureM} m` },
        { label: "Baseline Pressure", value: `${j.baselinePressureM} m` },
        { label: "Status", value: j.status },
      ];
      if (fac) {
        facilityNote = `Protected Critical Facility: ${fac.name} (Min threshold ${fac.minRequiredPressureM} m)`;
      }
    }
  } else if (selectedAsset.kind === "valve") {
    const v = valves.find((x) => x.id === selectedAsset.id);
    if (v) {
      title = `Valve ID: ${v.id}`;
      subtitle = v.name;
      status = v.state;
      provenance = "IMPORTED";
      rows = [
        { label: "Connected Pipe", value: v.pipeId },
        { label: "Valve Type", value: v.type },
        { label: "Diameter", value: `${v.diameterMm} mm` },
        { label: "Current State", value: v.state },
        { label: "Operability", value: v.operability },
        { label: "Zone", value: v.zone },
      ];
    }
  } else if (selectedAsset.kind === "reservoir") {
    const r = reservoirs.find((x) => x.id === selectedAsset.id);
    if (r) {
      title = `Reservoir ID: ${r.id}`;
      subtitle = r.name;
      status = r.status;
      provenance = "SIMULATED";
      rows = [
        { label: "Fixed Head", value: `${r.headM} m` },
        { label: "Capacity", value: `${r.capacityML} ML` },
        { label: "Simulated Outflow", value: `${r.outflowLps} L/s` },
        { label: "Status", value: r.status },
      ];
    }
  } else if (selectedAsset.kind === "pump") {
    const p = pumps.find((x) => x.id === selectedAsset.id);
    if (p) {
      title = `Pump ID: ${p.id}`;
      subtitle = p.name;
      status = p.status;
      provenance = "SIMULATED";
      rows = [
        { label: "From -> To", value: `${p.fromNodeId} -> ${p.toNodeId}` },
        { label: "Head Gain", value: `${p.headGainM} m` },
        { label: "Flow (Sim)", value: `${p.flowLps} L/s` },
        { label: "Power Draw (Sim)", value: `${p.powerKw} kW` },
        { label: "Status", value: p.status },
      ];
    }
  } else if (selectedAsset.kind === "sensor") {
    const s = sensors.find((x) => x.id === selectedAsset.id);
    if (s) {
      title = `Sensor ID: ${s.id}`;
      subtitle = `${s.parameter} monitor at ${s.connectedNodeId}`;
      status = s.status;
      provenance = "SIMULATED";
      rows = [
        { label: "Connected Node", value: s.connectedNodeId },
        { label: "Parameter", value: s.parameter },
        {
          label: "Current Value (Sim)",
          value: s.currentValue !== null ? `${s.currentValue} ${s.unit}` : "Offline",
        },
        { label: "Normal Range", value: `${s.normalMin}–${s.normalMax} ${s.unit}` },
        { label: "Last Observation", value: s.lastObservation },
      ];
    }
  }

  const tone =
    status === "Suspected Burst" || status === "Critical" || status === "Closed"
      ? "critical"
      : status === "Degraded" || status === "Warning" || status === "Throttled"
        ? "warning"
        : "healthy";

  return (
    <div className="flex h-full flex-col justify-between rounded-lg border border-aqua-line bg-aqua-panel p-4">
      <div>
        <div className="flex items-start justify-between gap-2 border-b border-aqua-line/80 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <ProvenanceBadge provenance={provenance} compact />
              <StatusPill tone={tone} dot>
                {status}
              </StatusPill>
            </div>
            <h3 className="mt-2 font-mono text-sm font-bold text-aqua-ink">
              {title}
            </h3>
            <p className="text-xs text-aqua-muted">{subtitle}</p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Clear selected asset"
              className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted hover:text-aqua-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <dl className="mt-3 divide-y divide-aqua-line/50 text-xs">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between gap-2 py-2"
            >
              <dt className="text-aqua-muted">{r.label}</dt>
              <dd className="numeric font-mono font-medium text-aqua-ink">
                {r.value}
              </dd>
            </div>
          ))}
        </dl>

        {facilityNote && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-aqua-emerald/35 bg-aqua-emerald/10 p-2.5 text-[11.5px] text-aqua-emerald">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{facilityNote}</span>
          </div>
        )}
      </div>

      <div className="mt-4 space-y-2 border-t border-aqua-line/80 pt-3">
        <p className="font-mono text-[10px] text-aqua-muted">
          Illustrative demo asset record — staged for EPANET/WNTR backend schema.
        </p>
        {selectedAsset.id === "P-104" && (
          <Link
            to="/decision-arena"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-aqua-cyan/40 bg-aqua-cyan/10 px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-aqua-cyan transition-colors hover:bg-aqua-cyan/20"
          >
            Evaluate Isolation in Decision Arena
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
