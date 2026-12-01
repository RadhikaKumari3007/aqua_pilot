import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Building2, ShieldCheck } from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { FacilityCategory } from "@/types/aquapilot";

export default function CriticalFacilitiesPage() {
  const { facilities, scenarios } = useAquaPilot();
  const [categoryFilter, setCategoryFilter] = useState<"All" | FacilityCategory>(
    "All",
  );

  const filtered = useMemo(
    () =>
      categoryFilter === "All"
        ? facilities
        : facilities.filter((f) => f.category === categoryFilter),
    [facilities, categoryFilter],
  );

  const primaryScenarios = scenarios.filter(
    (s) => s.incidentId === "INC-2026-041",
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Assurance · Essential Service Protection"
        title="Critical Facilities & Pressure Constraints"
        description="Fictional demonstration facilities mapped to hydraulic network connection nodes for evaluating life-safety service continuity."
        actions={<ProvenanceBadge provenance="SIMULATED" />}
      />

      <div className="flex items-start gap-3 rounded-lg border border-aqua-cyan/30 bg-aqua-panel p-4 text-xs">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-aqua-cyan" />
        <div>
          <p className="font-semibold text-aqua-ink">
            Critical facilities are mapped to their network connection nodes.
            AquaPilot evaluates their hydraulic service conditions under
            alternative intervention scenarios.
          </p>
          <p className="mt-1 text-aqua-muted">
            All facilities listed below are fictional demonstration entities
            (not real Mysuru hospitals or schools) and do not imply ownership of
            municipal pipelines.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            "All",
            "Hospital",
            "School",
            "Emergency Facility",
            "Healthcare Clinic",
          ] as const
        ).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-md border px-3 py-1.5 font-mono text-[11px] transition-colors ${
              categoryFilter === cat
                ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {filtered.map((fac) => {
          const margin = (
            fac.currentPressureM - fac.minRequiredPressureM
          ).toFixed(1);
          const nearestScenarioImpact = primaryScenarios
            .find((s) => s.type === "NEAREST_VALVE")
            ?.facilityImpacts.find((i) => i.facilityId === fac.id);
          const aquaScenarioImpact = primaryScenarios
            .find((s) => s.type === "AQUAPILOT_RECOMMENDATION")
            ?.facilityImpacts.find((i) => i.facilityId === fac.id);

          return (
            <Panel
              key={fac.id}
              title={fac.name}
              subtitle={`${fac.category} · ${fac.priorityTier}`}
              actions={
                <StatusPill
                  tone={
                    fac.protectionStatus === "Protected"
                      ? "healthy"
                      : fac.protectionStatus === "At Risk"
                        ? "warning"
                        : "critical"
                  }
                  dot
                >
                  {fac.protectionStatus}
                </StatusPill>
              }
            >
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-2.5">
                    <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                      Connected Node
                    </span>
                    <p className="mt-0.5 font-mono text-sm font-bold text-aqua-cyan">
                      {fac.connectedNodeId}
                    </p>
                  </div>
                  <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-2.5">
                    <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                      Current (Sim)
                    </span>
                    <p className="numeric mt-0.5 font-mono text-sm font-bold text-aqua-ink">
                      {fac.currentPressureM} m
                    </p>
                  </div>
                  <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-2.5">
                    <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                      Min Required
                    </span>
                    <p className="numeric mt-0.5 font-mono text-sm font-bold text-aqua-amber">
                      {fac.minRequiredPressureM} m
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-md border border-aqua-line/70 bg-aqua-deep/40 px-3 py-2">
                  <span className="text-aqua-muted">
                    Current Hydraulic Safety Margin:
                  </span>
                  <span className="numeric font-mono font-bold text-aqua-emerald">
                    +{margin} m above threshold
                  </span>
                </div>

                {(nearestScenarioImpact || aquaScenarioImpact) && (
                  <div className="rounded-md border border-aqua-line/80 bg-aqua-deep/50 p-3">
                    <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
                      Strategy Impact Preview (INC-2026-041)
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {nearestScenarioImpact && (
                        <div className="rounded border border-aqua-line/70 bg-aqua-panel p-2">
                          <span className="text-[10.5px] text-aqua-muted">
                            Nearest Valve (V-108 + V-115)
                          </span>
                          <p
                            className={`numeric mt-0.5 font-mono text-xs font-bold ${
                              nearestScenarioImpact.compliant
                                ? "text-aqua-emerald"
                                : "text-aqua-critical"
                            }`}
                          >
                            {nearestScenarioImpact.predictedPressureM} m{" "}
                            {nearestScenarioImpact.compliant
                              ? "(OK)"
                              : "(VIOLATED)"}
                          </p>
                        </div>
                      )}
                      {aquaScenarioImpact && (
                        <div className="rounded border border-aqua-line/70 bg-aqua-panel p-2">
                          <span className="text-[10.5px] text-aqua-muted">
                            AquaPilot Plan (V-104A/B + V-112)
                          </span>
                          <p className="numeric mt-0.5 font-mono text-xs font-bold text-aqua-emerald">
                            {aquaScenarioImpact.predictedPressureM} m (Protected)
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <p className="text-[11.5px] text-aqua-muted">{fac.notes}</p>

                <div className="flex items-center justify-between border-t border-aqua-line/60 pt-2.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-aqua-muted">
                    <Building2 className="h-3.5 w-3.5" />
                    Zone: {fac.zone} · Est. {fac.populationServed.toLocaleString()}{" "}
                    served
                  </span>
                  <Link
                    to={`/network-map?asset=${encodeURIComponent(fac.connectedNodeId)}`}
                    className="inline-flex items-center gap-1 font-mono text-[10.5px] text-aqua-cyan hover:underline"
                  >
                    Locate {fac.connectedNodeId}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
