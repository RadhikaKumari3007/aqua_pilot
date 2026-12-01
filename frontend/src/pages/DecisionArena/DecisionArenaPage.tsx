import { useMemo, useState } from "react";
import {
  AlertOctagon,
  Building2,
  CheckCircle2,
  GitCompare,
  Info,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import NetworkSchematic from "@/components/network/NetworkSchematic";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { EmptyState } from "@/components/ui/StateViews";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { Scenario } from "@/types/aquapilot";
import { cn } from "@/lib/utils";

export default function DecisionArenaPage() {
  const {
    incidents,
    scenarios,
    facilities,
    selectedIncidentId,
    setSelectedIncidentId,
    selectedScenarioId,
    setSelectedScenarioId,
  } = useAquaPilot();

  const [showRejectionModalFor, setShowRejectionModalFor] =
    useState<Scenario | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const activeIncident =
    incidents.find((i) => i.id === selectedIncidentId) ?? incidents[0];

  const incidentScenarios = useMemo(
    () => scenarios.filter((s) => s.incidentId === activeIncident.id),
    [scenarios, activeIncident.id],
  );

  const activeScenario =
    incidentScenarios.find((s) => s.id === selectedScenarioId) ??
    incidentScenarios.find((s) => s.type === "AQUAPILOT_RECOMMENDATION") ??
    incidentScenarios[0];

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const visibleComparisonRows =
    compareIds.length > 0
      ? incidentScenarios.filter((s) => compareIds.includes(s.id))
      : incidentScenarios;

  const violatedNodeIds = activeScenario
    ? activeScenario.facilityImpacts
        .filter((f) => !f.compliant)
        .map((f) => f.nodeId)
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Intelligence · People-First Strategy Comparison"
        title="Decision Arena"
        description="Evaluate alternative isolation strategies before field intervention."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge provenance="SIMULATED" />
            <select
              aria-label="Select incident for Decision Arena"
              value={activeIncident.id}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedIncidentId(nextId);
                setCompareIds([]);
                const nextPreferred = scenarios.find(
                  (s) =>
                    s.incidentId === nextId &&
                    s.type === "AQUAPILOT_RECOMMENDATION",
                );
                if (nextPreferred) setSelectedScenarioId(nextPreferred.id);
              }}
              className="h-9 rounded-md border border-aqua-line bg-aqua-panel px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              {incidents.map((inc) => (
                <option key={inc.id} value={inc.id}>
                  {inc.id} · {inc.suspectedPipeId} ({inc.severity})
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* Core Differentiator & Honest Prototype Banner */}
      <div className="flex flex-col gap-3 rounded-lg border border-aqua-cyan/30 bg-gradient-to-r from-[#0D1B2A] via-[#122438] to-[#0D1B2A] p-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-aqua-cyan">
            Constraint-Aware Hydraulic Evaluation · Advisory Only
          </p>
          <p className="mt-1 text-sm font-semibold text-aqua-ink">
            &ldquo;We don&rsquo;t just ask which valve is closest. We ask which
            decision protects the most people.&rdquo;
          </p>
          <p className="mt-0.5 text-xs text-aqua-muted">
            Evaluating <strong className="text-aqua-ink">{activeIncident.id}</strong>{" "}
            ({activeIncident.location}). Scenario outputs below are illustrative
            demo data structured for future WNTR/EPANET API responses.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-md border border-aqua-amber/35 bg-aqua-amber/10 px-3 py-2 text-[11px] text-aqua-amber">
          <Info className="h-4 w-4 shrink-0" />
          <span>Demo Simulation Contract · No Physical Valve Actuation</span>
        </div>
      </div>

      {incidentScenarios.length === 0 ? (
        <EmptyState
          title="Scenario Evaluation Unavailable for This Incident"
          description={`Incident ${activeIncident.id} (${activeIncident.status}) does not have active isolation scenarios staged. AquaPilot reports unavailable evaluations explicitly rather than fabricating results.`}
        />
      ) : (
        <>
          {/* Three Scenario Cards */}
          <div className="grid gap-4 lg:grid-cols-3">
            {incidentScenarios.map((sc) => {
              const isSelected = activeScenario?.id === sc.id;
              const isRecommended = sc.decisionBadge === "Recommended";
              const isRejected = sc.feasibility === "Rejected";

              return (
                <div
                  key={sc.id}
                  className={cn(
                    "flex flex-col justify-between rounded-lg border p-4 transition-all",
                    isSelected
                      ? "border-aqua-cyan bg-[#102338] shadow-[0_0_0_1px_rgba(22,199,217,0.35)]"
                      : isRejected
                        ? "border-aqua-critical/35 bg-aqua-panel/90"
                        : "border-aqua-line bg-aqua-panel/90 hover:border-aqua-cyan/40",
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-aqua-muted">
                          {sc.subtitle}
                        </span>
                        <h3 className="mt-0.5 text-[15px] font-bold tracking-tight text-aqua-ink">
                          {sc.label}
                        </h3>
                      </div>
                      <StatusPill
                        tone={
                          isRecommended
                            ? "healthy"
                            : isRejected
                              ? "critical"
                              : "warning"
                        }
                        dot
                      >
                        {sc.decisionBadge}
                      </StatusPill>
                    </div>

                    {isRejected && (
                      <div className="mt-3 flex items-start gap-2 rounded-md border border-aqua-critical/45 bg-aqua-critical/12 px-2.5 py-2 text-[11.5px] font-medium text-aqua-critical">
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Rejected — Critical facility pressure constraint
                          violated.
                        </span>
                      </div>
                    )}

                    {isRecommended && (
                      <div className="mt-3 flex items-start gap-2 rounded-md border border-aqua-emerald/40 bg-aqua-emerald/10 px-2.5 py-2 text-[11.5px] font-medium text-aqua-emerald">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Feasible — All critical facilities remain above
                          minimum head thresholds.
                        </span>
                      </div>
                    )}

                    <dl className="mt-3 space-y-2 border-t border-aqua-line/70 pt-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-aqua-muted">Valve Selection</dt>
                        <dd className="font-mono font-semibold text-aqua-ink">
                          {sc.valveSelectionLabel}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-aqua-muted">Est. Water Loss</dt>
                        <dd
                          className={cn(
                            "numeric font-mono font-bold",
                            sc.estimatedWaterLossLps === 0
                              ? "text-aqua-emerald"
                              : "text-aqua-critical",
                          )}
                        >
                          {sc.estimatedWaterLossLps.toFixed(1)} L/s
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-aqua-muted">Predicted Pressure Delta</dt>
                        <dd className="numeric font-mono text-aqua-ink">
                          {sc.predictedPressureDropM} m
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-aqua-muted">Affected Nodes</dt>
                        <dd className="font-mono text-aqua-ink">
                          {sc.affectedNodeIds.length} nodes (
                          {sc.affectedCustomersEstimate.toLocaleString()} est. pop.)
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-aqua-muted">Min Facility Head</dt>
                        <dd
                          className={cn(
                            "numeric font-mono font-bold",
                            isRejected ? "text-aqua-critical" : "text-aqua-emerald",
                          )}
                        >
                          {sc.criticalFacilityMinPressureM} m
                        </dd>
                      </div>
                    </dl>

                    <p className="mt-3 rounded-md bg-aqua-deep/70 p-2.5 text-[11.5px] leading-relaxed text-aqua-muted">
                      {sc.explanation}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-aqua-line/60 pt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedScenarioId(sc.id)}
                      className={cn(
                        "flex-1 rounded-md border px-3 py-1.5 font-mono text-[11px] font-semibold transition-colors",
                        isSelected
                          ? "border-aqua-cyan bg-aqua-cyan/20 text-aqua-cyan"
                          : "border-aqua-line bg-aqua-deep text-aqua-ink hover:border-aqua-cyan/50",
                      )}
                    >
                      {isSelected ? "Active on Schematic" : "Inspect Strategy"}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleCompare(sc.id)}
                      className={cn(
                        "rounded-md border px-2.5 py-1.5 font-mono text-[10.5px] transition-colors",
                        compareIds.includes(sc.id)
                          ? "border-aqua-blue bg-aqua-blue/20 text-aqua-blue"
                          : "border-aqua-line bg-aqua-deep text-aqua-muted hover:text-aqua-ink",
                      )}
                    >
                      {compareIds.includes(sc.id) ? "Pinned" : "Compare"}
                    </button>
                    {sc.rejectionReason && (
                      <button
                        type="button"
                        onClick={() => setShowRejectionModalFor(sc)}
                        className="rounded-md border border-aqua-critical/40 bg-aqua-critical/10 px-2.5 py-1.5 font-mono text-[10.5px] text-aqua-critical hover:bg-aqua-critical/20"
                      >
                        Rejection Reason
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Comparison Matrix Table */}
          <Panel
            title="Strategy Comparison Matrix"
            subtitle="Side-by-side comparison across water loss, affected nodes, critical facility pressure, and feasibility"
            actions={
              <div className="flex items-center gap-2">
                {compareIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCompareIds([])}
                    className="font-mono text-[10.5px] text-aqua-cyan hover:underline"
                  >
                    Show All ({incidentScenarios.length})
                  </button>
                )}
                <GitCompare className="h-4 w-4 text-aqua-cyan" />
              </div>
            }
          >
            <div className="overflow-x-auto rounded-lg border border-aqua-line bg-aqua-deep/40">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-aqua-line bg-aqua-elevated/60 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                    <th className="px-3.5 py-2.5">Strategy</th>
                    <th className="px-3.5 py-2.5">Valve Selection</th>
                    <th className="px-3.5 py-2.5 text-right">Est. Water Loss</th>
                    <th className="px-3.5 py-2.5">Affected Nodes</th>
                    <th className="px-3.5 py-2.5 text-right">Min Facility Head</th>
                    <th className="px-3.5 py-2.5">Feasibility</th>
                    <th className="px-3.5 py-2.5">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-aqua-line/60">
                  {visibleComparisonRows.map((sc) => (
                    <tr
                      key={sc.id}
                      onClick={() => setSelectedScenarioId(sc.id)}
                      className={cn(
                        "cursor-pointer transition-colors hover:bg-aqua-elevated/50",
                        activeScenario?.id === sc.id && "bg-aqua-cyan/10",
                      )}
                    >
                      <td className="px-3.5 py-3 font-semibold text-aqua-ink">
                        {sc.label}
                      </td>
                      <td className="px-3.5 py-3 font-mono text-aqua-cyan">
                        {sc.valveSelectionLabel}
                      </td>
                      <td className="numeric px-3.5 py-3 text-right font-mono font-semibold text-aqua-ink">
                        {sc.estimatedWaterLossLps.toFixed(1)} L/s
                      </td>
                      <td className="px-3.5 py-3 font-mono text-aqua-muted">
                        {sc.affectedNodeIds.join(", ")}
                      </td>
                      <td
                        className={cn(
                          "numeric px-3.5 py-3 text-right font-mono font-bold",
                          sc.feasibility === "Rejected"
                            ? "text-aqua-critical"
                            : "text-aqua-emerald",
                        )}
                      >
                        {sc.criticalFacilityMinPressureM} m
                      </td>
                      <td className="px-3.5 py-3">
                        <StatusPill
                          tone={
                            sc.feasibility === "Feasible"
                              ? "healthy"
                              : sc.feasibility === "Rejected"
                                ? "critical"
                                : "warning"
                          }
                        >
                          {sc.feasibility}
                        </StatusPill>
                      </td>
                      <td className="px-3.5 py-3 font-mono text-[11px] font-semibold text-aqua-ink">
                        {sc.decisionBadge}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Bottom Split: Schematic Impact + Critical Facility Constraints */}
          {activeScenario && (
            <div className="grid gap-5 xl:grid-cols-12">
              <Panel
                title={`Scenario Impact Schematic — ${activeScenario.label}`}
                subtitle={`Closed valves: ${activeScenario.valveIds.length > 0 ? activeScenario.valveIds.join(", ") : "None"} · Isolated pipes: ${activeScenario.isolatedPipeIds.length > 0 ? activeScenario.isolatedPipeIds.join(", ") : "None"}`}
                className="xl:col-span-7"
              >
                <NetworkSchematic
                  compact
                  heightClassName="h-[400px]"
                  highlightPipeIds={[activeIncident.suspectedPipeId]}
                  scenarioOverlay={{
                    closedValveIds: activeScenario.valveIds,
                    isolatedPipeIds: activeScenario.isolatedPipeIds,
                    depressurizedNodeIds: activeScenario.depressurizedNodeIds,
                    violatedFacilityNodeIds: violatedNodeIds,
                  }}
                />
              </Panel>

              <Panel
                title="Critical Facility Constraint Verification"
                subtitle="Configured minimum service-pressure thresholds evaluated for selected strategy"
                className="xl:col-span-5"
                actions={<Building2 className="h-4 w-4 text-aqua-emerald" />}
              >
                <div className="space-y-3">
                  {activeScenario.facilityImpacts.map((imp) => {
                    const facMeta = facilities.find(
                      (f) => f.id === imp.facilityId,
                    );
                    const delta = (
                      imp.predictedPressureM - imp.minRequiredM
                    ).toFixed(1);
                    return (
                      <div
                        key={imp.facilityId}
                        className={cn(
                          "rounded-lg border p-3",
                          imp.compliant
                            ? "border-aqua-line bg-aqua-deep/60"
                            : "border-aqua-critical/45 bg-aqua-critical/10",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[13px] font-semibold text-aqua-ink">
                              {imp.facilityName} — Protected Node {imp.nodeId}
                            </p>
                            <p className="font-mono text-[10.5px] text-aqua-muted">
                              {facMeta?.category ?? "Essential Facility"} · Min
                              Required: {imp.minRequiredM} m
                            </p>
                          </div>
                          <StatusPill
                            tone={imp.compliant ? "healthy" : "critical"}
                            dot
                          >
                            {imp.compliant ? "Compliant" : "Violated"}
                          </StatusPill>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-aqua-line/60 pt-2 font-mono text-xs">
                          <span className="text-aqua-muted">
                            Predicted Service Head:
                          </span>
                          <span
                            className={cn(
                              "numeric font-bold",
                              imp.compliant
                                ? "text-aqua-emerald"
                                : "text-aqua-critical",
                            )}
                          >
                            {imp.predictedPressureM} m (
                            {Number(delta) >= 0 ? `+${delta}` : delta} m)
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {activeScenario.rejectionReason ? (
                    <div className="flex items-start gap-2 rounded-lg border border-aqua-critical/45 bg-aqua-critical/12 p-3 text-xs text-aqua-critical">
                      <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-semibold">
                          Rejected — Critical facility pressure constraint
                          violated.
                        </p>
                        <p className="mt-1 text-aqua-ink/90">
                          {activeScenario.rejectionReason}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 rounded-lg border border-aqua-emerald/35 bg-aqua-emerald/10 p-3 text-xs text-aqua-emerald">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        Advisory Ready: Strategy satisfies all configured
                        protected facility head constraints in this demo
                        evaluation. Operator field verification required before
                        valve closure.
                      </span>
                    </div>
                  )}
                </div>
              </Panel>
            </div>
          )}
        </>
      )}

      {/* Rejection Reason Modal */}
      {showRejectionModalFor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Scenario rejection details"
        >
          <div className="w-full max-w-lg rounded-xl border border-aqua-critical/50 bg-aqua-panel p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <StatusPill tone="critical" dot>
                  Constraint Violation Details
                </StatusPill>
                <h3 className="mt-2 text-base font-bold text-aqua-ink">
                  {showRejectionModalFor.label} ({showRejectionModalFor.valveSelectionLabel})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRejectionModalFor(null)}
                className="rounded border border-aqua-line px-2 py-1 font-mono text-xs text-aqua-muted hover:text-aqua-ink"
              >
                Close
              </button>
            </div>
            <p className="mt-3 rounded-md border border-aqua-critical/40 bg-aqua-critical/10 p-3 text-xs leading-relaxed text-aqua-ink">
              {showRejectionModalFor.rejectionReason}
            </p>
            <p className="mt-3 text-xs text-aqua-muted">
              {showRejectionModalFor.explanation}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
