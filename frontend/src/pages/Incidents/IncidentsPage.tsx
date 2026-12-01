import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, ClipboardList, UserCheck } from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import DataTable, { type TableColumn } from "@/components/ui/DataTable";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { Incident, IncidentStatus, Severity } from "@/types/aquapilot";

const ALL_STATUSES: IncidentStatus[] = [
  "Alert Generated",
  "Authority Notified",
  "Acknowledged",
  "Inspection Required",
  "Repair Assigned",
  "Repair in Progress",
  "Resolved",
  "Verification Pending",
  "Verified",
];

export default function IncidentsPage() {
  const {
    incidents,
    engineers,
    facilities,
    selectedIncidentId,
    setSelectedIncidentId,
    updateIncidentStatus,
    assignIncidentEngineer,
  } = useAquaPilot();

  const [severityFilter, setSeverityFilter] = useState<"All" | Severity>("All");
  const [statusFilter, setStatusFilter] = useState<"All" | IncidentStatus>("All");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (severityFilter !== "All" && inc.severity !== severityFilter)
        return false;
      if (statusFilter !== "All" && inc.status !== statusFilter) return false;
      if (
        q &&
        !inc.id.toLowerCase().includes(q) &&
        !inc.suspectedPipeId.toLowerCase().includes(q) &&
        !inc.title.toLowerCase().includes(q) &&
        !inc.zone.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [incidents, severityFilter, statusFilter, query]);

  const selectedIncident =
    incidents.find((i) => i.id === selectedIncidentId) ??
    filtered[0] ??
    incidents[0];

  const columns: TableColumn<Incident>[] = [
    {
      key: "id",
      header: "Incident ID",
      sortValue: (i) => i.id,
      render: (i) => (
        <span className="font-mono text-xs font-bold text-aqua-cyan">
          {i.id}
        </span>
      ),
    },
    {
      key: "pipe",
      header: "Suspected Pipe",
      sortValue: (i) => i.suspectedPipeId,
      render: (i) => (
        <div>
          <span className="font-mono text-xs font-semibold text-aqua-ink">
            {i.suspectedPipeId}
          </span>
          <span className="block text-[11px] text-aqua-muted">{i.zone}</span>
        </div>
      ),
    },
    {
      key: "severity",
      header: "Severity",
      sortValue: (i) => i.severity,
      render: (i) => {
        const tone =
          i.severity === "Critical"
            ? "critical"
            : i.severity === "High"
              ? "warning"
              : i.severity === "Medium"
                ? "info"
                : "healthy";
        return (
          <StatusPill tone={tone} dot>
            {i.severity}
          </StatusPill>
        );
      },
    },
    {
      key: "confidence",
      header: "Confidence",
      align: "right",
      sortValue: (i) => i.confidencePct,
      render: (i) => (
        <span className="numeric font-mono text-xs font-semibold text-aqua-ink">
          {i.confidencePct}%
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (i) => i.status,
      render: (i) => <StatusPill tone="neutral">{i.status}</StatusPill>,
    },
    {
      key: "engineer",
      header: "Assigned Engineer",
      render: (i) => (
        <span className="text-xs text-aqua-muted">
          {i.assignedEngineer ?? "Unassigned"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Response · Authority & Lifecycle Register"
        title="Incidents Management"
        description="Track suspected pipeline bursts across the 9-stage response lifecycle. State updates operate on local demonstration workflow state."
        actions={<ProvenanceBadge provenance="SIMULATED" />}
      />

      {/* Filter Bar */}
      <Panel bodyClassName="p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter incidents by severity"
              value={severityFilter}
              onChange={(e) =>
                setSeverityFilter(e.target.value as "All" | Severity)
              }
              className="h-8 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              <option value="All">All Severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            <select
              aria-label="Filter incidents by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "All" | IncidentStatus)
              }
              className="h-8 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              <option value="All">All Lifecycle Statuses</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search incident ID, pipe, zone..."
            aria-label="Search incidents"
            className="h-8 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-xs text-aqua-ink placeholder:text-aqua-muted/70 focus:border-aqua-cyan focus:outline-none lg:w-64"
          />
        </div>
      </Panel>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <Panel
            title="Incident Register"
            subtitle="Click any row to inspect lifecycle details and update status"
            actions={<ClipboardList className="h-4 w-4 text-aqua-cyan" />}
          >
            <DataTable
              rows={filtered}
              columns={columns}
              rowKey={(i) => i.id}
              selectedRowKey={selectedIncident.id}
              onRowClick={(i) => setSelectedIncidentId(i.id)}
            />
          </Panel>
        </div>

        <div className="xl:col-span-5">
          <Panel
            title={`Incident Details — ${selectedIncident.id}`}
            subtitle={selectedIncident.location}
          >
            <div className="space-y-4 text-xs">
              <div>
                <p className="font-semibold text-aqua-ink">
                  {selectedIncident.title}
                </p>
                <p className="mt-1 text-aqua-muted">
                  {selectedIncident.estimatedImpactSummary} · Detected{" "}
                  {selectedIncident.detectedAt}
                </p>
              </div>

              {/* Demo Workflow Controls */}
              <div className="space-y-3 rounded-lg border border-aqua-line bg-aqua-deep/60 p-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-aqua-cyan">
                  Demo Lifecycle Controls (Local UI State)
                </p>

                <div>
                  <label className="mb-1 block font-mono text-[10px] text-aqua-muted">
                    Update Incident Status
                  </label>
                  <select
                    aria-label="Update incident status"
                    value={selectedIncident.status}
                    onChange={(e) =>
                      updateIncidentStatus(
                        selectedIncident.id,
                        e.target.value as IncidentStatus,
                      )
                    }
                    className="h-8 w-full rounded-md border border-aqua-line bg-aqua-panel px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] text-aqua-muted">
                    Assign Engineer
                  </label>
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 shrink-0 text-aqua-cyan" />
                    <select
                      aria-label="Assign engineer to incident"
                      value={selectedIncident.assignedEngineer ?? ""}
                      onChange={(e) =>
                        assignIncidentEngineer(
                          selectedIncident.id,
                          e.target.value,
                        )
                      }
                      className="h-8 w-full rounded-md border border-aqua-line bg-aqua-panel px-2.5 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                    >
                      <option value="">Select field engineer...</option>
                      {engineers.map((eng) => (
                        <option
                          key={eng.id}
                          value={`${eng.name} (${eng.role})`}
                        >
                          {eng.name} · {eng.role}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateIncidentStatus(
                        selectedIncident.id,
                        "Verification Pending",
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-aqua-emerald/40 bg-aqua-emerald/10 px-2.5 py-1.5 font-mono text-[10.5px] text-aqua-emerald hover:bg-aqua-emerald/20"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Open Recovery Verification
                  </button>
                  <Link
                    to="/incident-analysis"
                    className="inline-flex items-center gap-1 rounded-md border border-aqua-cyan/40 bg-aqua-cyan/10 px-2.5 py-1.5 font-mono text-[10.5px] text-aqua-cyan hover:bg-aqua-cyan/20"
                  >
                    Full Investigation
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>

              {/* Critical Facilities Exposed */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                  Potentially Affected Facilities
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedIncident.affectedFacilityIds.length > 0 ? (
                    selectedIncident.affectedFacilityIds.map((fid) => {
                      const fac = facilities.find((f) => f.id === fid);
                      return (
                        <StatusPill key={fid} tone="warning">
                          {fac?.name ?? fid}
                        </StatusPill>
                      );
                    })
                  ) : (
                    <span className="text-aqua-muted">
                      None mapped to affected nodes
                    </span>
                  )}
                </div>
              </div>

              {/* Timeline */}
              <div>
                <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                  Incident Timeline
                </p>
                <ol className="space-y-2.5 border-l border-aqua-line pl-3.5">
                  {selectedIncident.timeline.map((t) => (
                    <li key={t.id} className="relative">
                      <span className="absolute -left-[19px] top-1 h-2 w-2 rounded-full bg-aqua-cyan" />
                      <span className="font-mono text-[10px] text-aqua-cyan">
                        {t.timestamp} · {t.actor}
                      </span>
                      <p className="font-medium text-aqua-ink">{t.title}</p>
                      <p className="text-[11px] text-aqua-muted">{t.detail}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
