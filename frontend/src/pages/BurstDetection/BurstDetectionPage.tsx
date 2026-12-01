import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Info, Radar } from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import NetworkSchematic from "@/components/network/NetworkSchematic";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";

export default function BurstDetectionPage() {
  const { incidents, sensors, pipelines, selectedIncidentId, setSelectedIncidentId } =
    useAquaPilot();

  const incidentsWithCandidates = incidents.filter((i) => i.candidates.length > 0);
  const activeIncident =
    incidentsWithCandidates.find((i) => i.id === selectedIncidentId) ??
    incidentsWithCandidates[0];

  const [selectedCandidatePipeId, setSelectedCandidatePipeId] = useState<string>(
    activeIncident.candidates[0]?.pipeId ?? "P-104",
  );

  const selectedCandidate =
    activeIncident.candidates.find(
      (c) => c.pipeId === selectedCandidatePipeId,
    ) ?? activeIncident.candidates[0];

  const candidatePipe = pipelines.find((p) => p.id === selectedCandidate.pipeId);
  const relatedSensors = sensors.filter(
    (s) => s.zone === activeIncident.zone || s.status === "Critical",
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Intelligence · Prototype Anomaly Ranking"
        title="Burst Detection & Candidate Localization"
        description="Inspect simulated hydraulic deviations and ranked candidate burst pipelines. Designed for future connection to backend WNTR residual-localization APIs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge provenance="ESTIMATED" />
            <select
              aria-label="Select anomaly event"
              value={activeIncident.id}
              onChange={(e) => {
                const next = incidentsWithCandidates.find(
                  (i) => i.id === e.target.value,
                );
                setSelectedIncidentId(e.target.value);
                if (next?.candidates[0]) {
                  setSelectedCandidatePipeId(next.candidates[0].pipeId);
                }
              }}
              className="h-8 rounded-md border border-aqua-line bg-aqua-panel px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              {incidentsWithCandidates.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.id} · {inc.zone} ({inc.suspectedPipeId})
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* Explicit Prototype Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-lg border border-aqua-amber/35 bg-aqua-amber/10 p-3 text-xs text-aqua-ink">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-aqua-amber" />
        <p className="text-aqua-muted">
          <strong className="text-aqua-amber">Frontend Prototype Notice:</strong>{" "}
          Rankings and deviations below are illustrative demonstration data
          representing the future output contract of AquaPilot&rsquo;s hydraulic
          residual engine. No live burst-localization algorithm is running in
          this Phase 1 UI.
        </p>
      </div>

      {/* A. Anomaly Summary */}
      <Panel
        title="A. Anomaly Summary"
        subtitle="Simulated hydraulic residual flags triggering investigation"
        actions={
          <StatusPill tone="critical" dot>
            {activeIncident.severity} Anomaly
          </StatusPill>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
              Observation Time
            </p>
            <p className="mt-1 font-mono text-xs font-semibold text-aqua-ink">
              {activeIncident.detectedAt}
            </p>
          </div>
          <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
              Affected Zone
            </p>
            <p className="mt-1 text-xs font-semibold text-aqua-cyan">
              {activeIncident.zone}
            </p>
          </div>
          <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
              Pressure Deviation
            </p>
            <p className="numeric mt-1 font-mono text-sm font-bold text-aqua-critical">
              {selectedCandidate.pressureDeviationM} m
            </p>
          </div>
          <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
              Flow Deviation
            </p>
            <p className="numeric mt-1 font-mono text-sm font-bold text-aqua-amber">
              +{selectedCandidate.observedFlowDeltaLps} L/s
            </p>
          </div>
          <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
              Detection Status
            </p>
            <p className="mt-1 font-mono text-xs font-semibold text-aqua-ink">
              {activeIncident.status}
            </p>
          </div>
        </div>
      </Panel>

      {/* B. Candidate Ranking + C. Evidence Panel */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Panel
          title="B. Suspected Pipeline Ranking"
          subtitle="Select a candidate pipe to inspect hydraulic evidence and highlight on schematic"
          className="xl:col-span-6"
          actions={<Radar className="h-4 w-4 text-aqua-cyan" />}
        >
          <div className="space-y-3">
            {activeIncident.candidates.map((cand, index) => {
              const isSelected = cand.pipeId === selectedCandidate.pipeId;
              return (
                <button
                  key={cand.pipeId}
                  type="button"
                  onClick={() => setSelectedCandidatePipeId(cand.pipeId)}
                  className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                    isSelected
                      ? "border-aqua-cyan bg-aqua-cyan/10"
                      : "border-aqua-line bg-aqua-deep/60 hover:border-aqua-cyan/40"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="grid h-6 w-6 place-items-center rounded bg-aqua-elevated font-mono text-xs font-bold text-aqua-cyan">
                        #{index + 1}
                      </span>
                      <span className="font-mono text-sm font-bold text-aqua-ink">
                        {cand.pipeId}
                      </span>
                      <StatusPill
                        tone={
                          cand.investigationStatus === "Primary Suspect"
                            ? "critical"
                            : cand.investigationStatus === "Secondary Candidate"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {cand.investigationStatus}
                      </StatusPill>
                    </div>
                    <span className="numeric font-mono text-sm font-bold text-aqua-cyan">
                      {cand.confidencePct}% illus. conf.
                    </span>
                  </div>

                  {/* Confidence bar */}
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-aqua-bg">
                    <div
                      className="h-full rounded-full bg-aqua-cyan transition-all"
                      style={{ width: `${cand.confidencePct}%` }}
                    />
                  </div>

                  <p className="mt-2 text-xs font-medium text-aqua-ink">
                    {cand.location}
                  </p>
                  <p className="mt-1 text-[11.5px] text-aqua-muted">
                    {cand.estimatedImpact}
                  </p>
                  <ul className="mt-2 space-y-1 border-t border-aqua-line/60 pt-2 text-[11px] text-aqua-muted">
                    {cand.supportingEvidence.map((ev) => (
                      <li key={ev}>• {ev}</li>
                    ))}
                  </ul>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel
          title={`C. Evidence Panel — ${selectedCandidate.pipeId}`}
          subtitle="Observed vs baseline hydraulic evidence & ranking rationale"
          className="xl:col-span-6"
          actions={<ProvenanceBadge provenance="SIMULATED" compact />}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-aqua-line bg-aqua-deep/70 p-3">
                <p className="font-mono text-[10px] uppercase text-aqua-muted">
                  Expected Baseline
                </p>
                <p className="numeric mt-1 font-mono text-base font-bold text-aqua-blue">
                  {selectedCandidate.baselinePressureM} m
                </p>
              </div>
              <div className="rounded-md border border-aqua-line bg-aqua-deep/70 p-3">
                <p className="font-mono text-[10px] uppercase text-aqua-muted">
                  Observed Deviation
                </p>
                <p className="numeric mt-1 font-mono text-base font-bold text-aqua-critical">
                  {selectedCandidate.pressureDeviationM} m
                </p>
              </div>
              <div className="rounded-md border border-aqua-line bg-aqua-deep/70 p-3 col-span-2 sm:col-span-1">
                <p className="font-mono text-[10px] uppercase text-aqua-muted">
                  Pipe Spec
                </p>
                <p className="mt-1 font-mono text-xs font-semibold text-aqua-ink">
                  {candidatePipe
                    ? `${candidatePipe.diameterMm} mm · ${candidatePipe.material}`
                    : "250 mm DI"}
                </p>
              </div>
            </div>

            <div className="rounded-md border border-aqua-line/80 bg-aqua-deep/50 p-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
                Why Candidate {selectedCandidate.pipeId} Was Ranked Here
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-aqua-ink">
                {selectedCandidate.rankingRationale}
              </p>
            </div>

            <div>
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                Relevant Simulated Sensor Observations
              </p>
              <div className="space-y-1.5">
                {relatedSensors.slice(0, 4).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded border border-aqua-line/70 bg-aqua-deep/60 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-aqua-cyan">
                        {s.id}
                      </span>
                      <span className="ml-2 text-aqua-muted">
                        Node {s.connectedNodeId} ({s.parameter})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="numeric font-mono font-semibold text-aqua-ink">
                        {s.currentValue !== null ? `${s.currentValue} ${s.unit}` : "Offline"}
                      </span>
                      <StatusPill
                        tone={
                          s.status === "Critical"
                            ? "critical"
                            : s.status === "Warning"
                              ? "warning"
                              : "healthy"
                        }
                      >
                        {s.status}
                      </StatusPill>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Link
                to="/incident-analysis"
                className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-elevated px-3 py-2 text-xs font-medium text-aqua-ink hover:border-aqua-cyan/50"
              >
                Open Incident Analysis
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/decision-arena"
                className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-2 text-xs font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
              >
                Simulate Isolation in Decision Arena
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </Panel>
      </div>

      {/* D. Network Visualization */}
      <Panel
        title={`D. Suspected Area Highlight — ${selectedCandidate.pipeId}`}
        subtitle="Localized schematic view showing candidate segment and adjacent critical nodes"
      >
        <NetworkSchematic
          compact
          heightClassName="h-[360px]"
          highlightPipeIds={[selectedCandidate.pipeId]}
          highlightNodeIds={activeIncident.affectedNodeIds}
          selectedAsset={{ kind: "pipe", id: selectedCandidate.pipeId }}
        />
      </Panel>
    </div>
  );
}
