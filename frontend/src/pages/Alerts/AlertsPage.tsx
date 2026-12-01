import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BellRing, Check, Info, ShieldAlert } from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { AlertStatus, Severity } from "@/types/aquapilot";

export default function AlertsPage() {
  const {
    alerts,
    facilities,
    acknowledgeAlert,
    updateAlertStatus,
    setSelectedIncidentId,
  } = useAquaPilot();

  const [severityFilter, setSeverityFilter] = useState<"All" | Severity>("All");
  const [statusFilter, setStatusFilter] = useState<"All" | AlertStatus>("All");
  const [selectedAlertId, setSelectedAlertId] = useState<string>(
    alerts[0]?.id ?? "ALT-904",
  );

  const filtered = useMemo(() => {
    return alerts.filter((a) => {
      if (severityFilter !== "All" && a.severity !== severityFilter)
        return false;
      if (statusFilter !== "All" && a.status !== statusFilter) return false;
      return true;
    });
  }, [alerts, severityFilter, statusFilter]);

  const selectedAlert =
    alerts.find((a) => a.id === selectedAlertId) ?? filtered[0] ?? alerts[0];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Response · Authority Advisory Dashboard"
        title="Alerts & Authority Response"
        description="Review simulated network alerts, inspect hydraulic evidence, and log acknowledgement actions in frontend prototype state."
        actions={<ProvenanceBadge provenance="SIMULATED" />}
      />

      <div className="flex items-start gap-2.5 rounded-lg border border-aqua-amber/35 bg-aqua-amber/10 p-3 text-xs">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-aqua-amber" />
        <p className="text-aqua-muted">
          <strong className="text-aqua-amber">Demo Interaction Notice:</strong>{" "}
          Acknowledging or updating alerts modifies local frontend prototype
          state only. AquaPilot does not send real municipal authority
          dispatches or automated SCADA alerts.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(["All", "Unacknowledged", "Acknowledged", "Dispatched", "Closed"] as const).map(
          (st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                statusFilter === st
                  ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                  : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink"
              }`}
            >
              {st}
            </button>
          ),
        )}

        <select
          aria-label="Filter alerts by severity"
          value={severityFilter}
          onChange={(e) =>
            setSeverityFilter(e.target.value as "All" | Severity)
          }
          className="ml-auto h-8 rounded-md border border-aqua-line bg-aqua-panel px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
        >
          <option value="All">All Severities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Alert List */}
        <div className="space-y-3 xl:col-span-5">
          {filtered.map((alert) => {
            const isSelected = alert.id === selectedAlert.id;
            const tone =
              alert.severity === "Critical"
                ? "critical"
                : alert.severity === "High"
                  ? "warning"
                  : "info";

            return (
              <button
                key={alert.id}
                type="button"
                onClick={() => setSelectedAlertId(alert.id)}
                className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                  isSelected
                    ? "border-aqua-cyan bg-aqua-cyan/10"
                    : "border-aqua-line bg-aqua-panel hover:border-aqua-cyan/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-aqua-cyan">
                      {alert.id}
                    </span>
                    <StatusPill tone={tone} dot>
                      {alert.severity}
                    </StatusPill>
                  </div>
                  <StatusPill
                    tone={
                      alert.status === "Unacknowledged" ? "critical" : "healthy"
                    }
                  >
                    {alert.status}
                  </StatusPill>
                </div>
                <p className="mt-2 text-[13px] font-semibold text-aqua-ink">
                  {alert.title}
                </p>
                <p className="mt-1 font-mono text-[11px] text-aqua-muted">
                  Incident {alert.incidentId} · Pipe {alert.suspectedPipeId} ·{" "}
                  {alert.createdAt}
                </p>
              </button>
            );
          })}
        </div>

        {/* Alert Details View */}
        <Panel
          title={`Alert Details — ${selectedAlert.id}`}
          subtitle={`Linked Incident: ${selectedAlert.incidentId} · Zone: ${selectedAlert.zone}`}
          className="xl:col-span-7"
          actions={<BellRing className="h-4 w-4 text-aqua-amber" />}
        >
          <div className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
                <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                  Suspected Pipe
                </span>
                <p className="mt-1 font-mono text-sm font-bold text-aqua-ink">
                  {selectedAlert.suspectedPipeId}
                </p>
              </div>
              <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
                <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                  Severity & Confidence
                </span>
                <p className="numeric mt-1 font-mono text-sm font-bold text-aqua-critical">
                  {selectedAlert.severity} ({selectedAlert.confidencePct}%)
                </p>
              </div>
              <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
                <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                  Acknowledgement
                </span>
                <p className="mt-1 font-mono text-xs font-semibold text-aqua-ink">
                  {selectedAlert.acknowledgedBy
                    ? `${selectedAlert.acknowledgedBy} (${selectedAlert.acknowledgedAt})`
                    : "Pending Operator Review"}
                </p>
              </div>
            </div>

            <div className="rounded-md border border-aqua-line/80 bg-aqua-deep/50 p-3.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
                Supporting Evidence
              </p>
              <p className="mt-1.5 leading-relaxed text-aqua-ink">
                {selectedAlert.evidenceSummary}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-aqua-line/80 bg-aqua-deep/50 p-3">
                <p className="font-mono text-[10px] uppercase text-aqua-muted">
                  Affected Area
                </p>
                <p className="mt-1 font-medium text-aqua-ink">
                  {selectedAlert.affectedArea}
                </p>
              </div>
              <div className="rounded-md border border-aqua-line/80 bg-aqua-deep/50 p-3">
                <p className="font-mono text-[10px] uppercase text-aqua-muted">
                  Potentially Affected Critical Facilities
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {selectedAlert.potentiallyAffectedFacilityIds.length > 0 ? (
                    selectedAlert.potentiallyAffectedFacilityIds.map((fid) => {
                      const fac = facilities.find((f) => f.id === fid);
                      return (
                        <StatusPill key={fid} tone="warning">
                          {fac?.name ?? fid}
                        </StatusPill>
                      );
                    })
                  ) : (
                    <span className="text-aqua-muted">None flagged</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-md border border-aqua-cyan/35 bg-aqua-cyan/10 p-3">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-aqua-cyan" />
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
                  Recommended Investigation Action
                </p>
                <p className="mt-1 leading-relaxed text-aqua-ink">
                  {selectedAlert.recommendedAction}
                </p>
              </div>
            </div>

            {/* Interactive Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-aqua-line/70 pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {selectedAlert.status === "Unacknowledged" && (
                  <button
                    type="button"
                    onClick={() => acknowledgeAlert(selectedAlert.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-aqua-emerald/45 bg-aqua-emerald/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-emerald hover:bg-aqua-emerald/25"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Acknowledge Alert (Demo)
                  </button>
                )}

                <select
                  aria-label="Update alert workflow status"
                  value={selectedAlert.status}
                  onChange={(e) =>
                    updateAlertStatus(
                      selectedAlert.id,
                      e.target.value as AlertStatus,
                    )
                  }
                  className="h-9 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                >
                  <option value="Unacknowledged">Unacknowledged</option>
                  <option value="Acknowledged">Acknowledged</option>
                  <option value="Dispatched">Dispatched (Demo Logged)</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>

              <Link
                to="/decision-arena"
                onClick={() => setSelectedIncidentId(selectedAlert.incidentId)}
                className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
              >
                Open Decision Arena
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
