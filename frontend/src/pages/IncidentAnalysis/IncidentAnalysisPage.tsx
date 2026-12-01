import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckSquare,
  Clock,
  GitCompare,
} from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import NetworkSchematic from "@/components/network/NetworkSchematic";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";

export default function IncidentAnalysisPage() {
  const { incidentId } = useParams<{ incidentId: string }>();
  const {
    incidents,
    facilities,
    junctions,
    selectedIncidentId,
    setSelectedIncidentId,
  } = useAquaPilot();

  useEffect(() => {
    if (incidentId && incidents.some((i) => i.id === incidentId)) {
      setSelectedIncidentId(incidentId);
    }
  }, [incidentId, incidents, setSelectedIncidentId]);

  const incident =
    incidents.find((i) => i.id === selectedIncidentId) ?? incidents[0];

  const affectedFacilities = facilities.filter((f) =>
    incident.affectedFacilityIds.includes(f.id),
  );
  const affectedJunctions = junctions.filter((j) =>
    incident.affectedNodeIds.includes(j.id),
  );

  const sevTone =
    incident.severity === "Critical"
      ? "critical"
      : incident.severity === "High"
        ? "warning"
        : incident.severity === "Medium"
          ? "info"
          : "healthy";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Intelligence · Engineering Investigation Workspace"
        title={`Incident Analysis — ${incident.id}`}
        description="Investigate suspected pipeline failure scope, affected network junctions, protected facility exposure, and recommended verification steps."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select incident for analysis"
              value={incident.id}
              onChange={(e) => setSelectedIncidentId(e.target.value)}
              className="h-9 rounded-md border border-aqua-line bg-aqua-panel px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.id} · {inc.suspectedPipeId} ({inc.severity})
                </option>
              ))}
            </select>
            <Link
              to="/decision-arena"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-aqua-cyan hover:bg-aqua-cyan/25"
            >
              <GitCompare className="h-3.5 w-3.5" />
              Open Decision Arena
            </Link>
          </div>
        }
      />

      {/* Main Incident Metadata Strip */}
      <Panel bodyClassName="p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-aqua-cyan">
                {incident.id}
              </span>
              <StatusPill tone={sevTone} dot>
                {incident.severity}
              </StatusPill>
              <StatusPill tone="neutral">{incident.status}</StatusPill>
              <ProvenanceBadge provenance={incident.provenance} compact />
            </div>
            <h2 className="mt-2 text-base font-semibold text-aqua-ink">
              {incident.title}
            </h2>
            <p className="mt-0.5 text-xs text-aqua-muted">{incident.location}</p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2">
              <p className="font-mono text-[9.5px] uppercase text-aqua-muted">
                Suspected Pipe
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-aqua-ink">
                {incident.suspectedPipeId}
              </p>
            </div>
            <div className="rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2">
              <p className="font-mono text-[9.5px] uppercase text-aqua-muted">
                Confidence (Demo)
              </p>
              <p className="numeric mt-0.5 font-mono text-sm font-bold text-aqua-cyan">
                {incident.confidencePct}%
              </p>
            </div>
            <div className="rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2">
              <p className="font-mono text-[9.5px] uppercase text-aqua-muted">
                Est. Water Loss
              </p>
              <p className="numeric mt-0.5 font-mono text-sm font-bold text-aqua-critical">
                {incident.estimatedWaterLossLps} L/s
              </p>
            </div>
            <div className="rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2">
              <p className="font-mono text-[9.5px] uppercase text-aqua-muted">
                Detected At
              </p>
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-aqua-ink">
                {incident.detectedAt}
              </p>
            </div>
          </div>
        </div>
      </Panel>

      {/* Network Visualisation + Evidence Panel */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Panel
          title="Localized Incident Network View"
          subtitle={`Suspected pipe ${incident.suspectedPipeId} and ${affectedJunctions.length} affected junctions`}
          className="xl:col-span-7"
        >
          <NetworkSchematic
            compact
            heightClassName="h-[380px]"
            highlightPipeIds={[incident.suspectedPipeId]}
            highlightNodeIds={incident.affectedNodeIds}
            selectedAsset={{ kind: "pipe", id: incident.suspectedPipeId }}
          />
        </Panel>

        <div className="space-y-5 xl:col-span-5">
          <Panel
            title="Supporting Hydraulic Evidence"
            subtitle="Simulated observations & anomaly indicators"
            actions={<AlertTriangle className="h-4 w-4 text-aqua-amber" />}
          >
            <ul className="space-y-2 text-xs leading-relaxed text-aqua-ink">
              {incident.supportingEvidence.map((ev) => (
                <li
                  key={ev}
                  className="rounded-md border border-aqua-line/70 bg-aqua-deep/60 p-2.5"
                >
                  {ev}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel
            title="Recommended Investigation Steps"
            subtitle="Advisory operator checklist (human approval required)"
            actions={<CheckSquare className="h-4 w-4 text-aqua-cyan" />}
          >
            <ol className="space-y-2 text-xs text-aqua-muted">
              {incident.recommendedSteps.map((step, i) => (
                <li key={step} className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded bg-aqua-elevated font-mono text-[10px] font-bold text-aqua-cyan">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed text-aqua-ink">{step}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>

      {/* Affected Nodes, Critical Facility Impact, and Timeline */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Panel
          title="Affected Network Nodes"
          subtitle="Junctions experiencing simulated head drop"
          className="lg:col-span-4"
        >
          <div className="space-y-2">
            {affectedJunctions.map((j) => {
              const delta = (j.pressureM - j.baselinePressureM).toFixed(1);
              return (
                <div
                  key={j.id}
                  className="flex items-center justify-between rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-aqua-cyan">
                      {j.id}
                    </span>
                    <span className="ml-2 text-aqua-muted">{j.label}</span>
                  </div>
                  <div className="text-right font-mono">
                    <span className="font-semibold text-aqua-ink">
                      {j.pressureM} m
                    </span>
                    <span className="ml-1.5 text-[11px] text-aqua-critical">
                      ({delta} m)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel
          title="Potentially Affected Critical Facilities"
          subtitle="Minimum service-pressure exposure check"
          className="lg:col-span-4"
          actions={<Building2 className="h-4 w-4 text-aqua-emerald" />}
        >
          {affectedFacilities.length > 0 ? (
            <div className="space-y-2.5">
              {affectedFacilities.map((fac) => (
                <div
                  key={fac.id}
                  className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-aqua-ink">
                      {fac.name}
                    </span>
                    <StatusPill
                      tone={
                        fac.protectionStatus === "Protected"
                          ? "healthy"
                          : "warning"
                      }
                    >
                      {fac.protectionStatus}
                    </StatusPill>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-aqua-muted">
                    Node {fac.connectedNodeId} · Current {fac.currentPressureM} m
                    / Min {fac.minRequiredPressureM} m
                  </p>
                </div>
              ))}
              <Link
                to="/decision-arena"
                className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-aqua-cyan/40 bg-aqua-cyan/10 py-2 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/20"
              >
                Compare Protective Strategies in Decision Arena
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <p className="text-xs text-aqua-muted">
              No tier-1 or tier-2 critical facilities mapped to the affected
              junctions of {incident.id}.
            </p>
          )}
        </Panel>

        <Panel
          title="Incident Timeline"
          subtitle="Audit progression in demonstration workspace"
          className="lg:col-span-4"
          actions={<Clock className="h-4 w-4 text-aqua-blue" />}
        >
          <ol className="space-y-3 border-l border-aqua-line pl-4">
            {incident.timeline.map((item) => (
              <li key={item.id} className="relative">
                <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-aqua-bg bg-aqua-cyan" />
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-aqua-cyan">
                    {item.timestamp}
                  </span>
                  <span className="font-mono text-[9.5px] text-aqua-muted">
                    {item.actor}
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-semibold text-aqua-ink">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[11px] text-aqua-muted">
                  {item.detail}
                </p>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  );
}
