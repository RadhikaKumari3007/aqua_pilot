import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, HardHat, ShieldCheck, Wrench } from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import DataTable, { type TableColumn } from "@/components/ui/DataTable";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { WORK_ORDER_STATUS_TONE } from "@/components/workorders/WorkOrderFieldSummary";
import { useAquaPilot } from "@/context/AquaPilotContext";
import { authorityApi, type WorkOrderRecord } from "@/services/authorityApi";
import type { Repair, RepairStatus } from "@/types/aquapilot";

const REPAIR_STATUSES: RepairStatus[] = [
  "Queued",
  "Crew Assigned",
  "Excavation & Isolation",
  "Pipe Repair Active",
  "Pressure Testing",
  "Completed",
];

export default function RepairManagementPage() {
  const {
    repairs,
    engineers,
    updateRepairStatus,
    assignRepairEngineer,
    setSelectedIncidentId,
  } = useAquaPilot();

  const [selectedRepairId, setSelectedRepairId] = useState<string>(
    repairs[0]?.id ?? "REP-312",
  );
  const [statusFilter, setStatusFilter] = useState<"All" | "Open" | "Completed">(
    "All",
  );
  const [liveWorkOrders, setLiveWorkOrders] = useState<WorkOrderRecord[]>([]);
  const authSession = authorityApi.getStoredSession();

  useEffect(() => {
    if (!authSession) return;
    authorityApi
      .listWorkOrders(authSession.token)
      .then((rows) => setLiveWorkOrders(rows))
      .catch(() => setLiveWorkOrders([]));
  }, [authSession?.token]);

  const filtered = repairs.filter((r) => {
    if (statusFilter === "Open") return r.status !== "Completed";
    if (statusFilter === "Completed") return r.status === "Completed";
    return true;
  });

  const selectedRepair =
    repairs.find((r) => r.id === selectedRepairId) ?? filtered[0] ?? repairs[0];

  const columns: TableColumn<Repair>[] = [
    {
      key: "id",
      header: "Repair ID",
      sortValue: (r) => r.id,
      render: (r) => (
        <span className="font-mono text-xs font-bold text-aqua-cyan">
          {r.id}
        </span>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      sortValue: (r) => r.priority,
      render: (r) => (
        <StatusPill
          tone={
            r.priority.startsWith("P1")
              ? "critical"
              : r.priority.startsWith("P2")
                ? "warning"
                : "info"
          }
        >
          {r.priority}
        </StatusPill>
      ),
    },
    {
      key: "pipe",
      header: "Pipeline / Incident",
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold text-aqua-ink">
            {r.pipelineId}
          </span>
          <span className="block font-mono text-[10.5px] text-aqua-muted">
            {r.incidentId}
          </span>
        </div>
      ),
    },
    {
      key: "engineer",
      header: "Assigned Engineer",
      render: (r) => (
        <div>
          <span className="text-xs font-medium text-aqua-ink">
            {r.assignedEngineer}
          </span>
          <span className="block text-[11px] text-aqua-muted">{r.crewName}</span>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      render: (r) => (
        <StatusPill
          tone={
            r.status === "Completed"
              ? "healthy"
              : r.status === "Pipe Repair Active"
                ? "warning"
                : "info"
          }
          dot
        >
          {r.status}
        </StatusPill>
      ),
    },
    {
      key: "eta",
      header: "Est. Completion",
      render: (r) => (
        <span className="font-mono text-[11px] text-aqua-muted">
          {r.estimatedCompletion}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Response · Field Engineering Queue"
        title="Work Orders & Repairs"
        description="Coordinate field work orders, assign engineers matching portal names (radhika, santhoshini, arjun), and track repair progress."
        actions={<ProvenanceBadge provenance="SIMULATED" />}
      />

      {/* Live SQLite Authority Dispatches */}
      <Panel
        title="Live Citizen Complaint Work Orders"
        subtitle={
          authSession
            ? `Connected as ${authSession.username} — assigning work orders immediately notifies the engineer`
            : "Sign in via Staff Portal to dispatch live work orders and notify engineers"
        }
        actions={
          <Link
            to={authSession ? "/authority" : "/portal?role=authority"}
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {authSession ? "Open Authority Assignment Desk" : "Authority Sign In"}
          </Link>
        }
      >
        {liveWorkOrders.length === 0 ? (
          <p className="text-xs text-aqua-muted">
            {authSession
              ? "No live citizen complaint work orders created yet. Assign a complaint in Authority Assignment Desk to notify a field engineer."
              : "Live SQLite work orders require an active Authority session."}
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {liveWorkOrders.map((wo) => (
              <div
                key={wo.work_order_id}
                className="rounded-lg border border-aqua-line bg-aqua-deep/70 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-aqua-cyan">
                    {wo.work_order_id}
                  </span>
                  <StatusPill tone={WORK_ORDER_STATUS_TONE[wo.status]} dot>
                    {wo.status}
                  </StatusPill>
                </div>
                <p className="mt-1 font-medium text-aqua-ink">
                  Assigned: {wo.engineer_name} ({wo.engineer_id})
                </p>
                <p className="mt-0.5 text-[11px] text-aqua-muted">
                  Complaint {wo.complaint_tracking_id} · {wo.engineer_zone}
                </p>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <div className="flex flex-wrap items-center gap-2">
        {(["All", "Open", "Completed"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`rounded-md border px-3 py-1.5 font-mono text-[11px] transition-colors ${
              statusFilter === tab
                ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            {tab} Repairs
          </button>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <Panel
            title="Engineering Work Orders (Demo Records)"
            subtitle="Select a repair row to update engineer assignment or progress"
            actions={<Wrench className="h-4 w-4 text-aqua-cyan" />}
          >
            <DataTable
              rows={filtered}
              columns={columns}
              rowKey={(r) => r.id}
              selectedRowKey={selectedRepair.id}
              onRowClick={(r) => setSelectedRepairId(r.id)}
            />
          </Panel>
        </div>

        <div className="xl:col-span-5">
          <Panel
            title={`Work Order — ${selectedRepair.id}`}
            subtitle={`Pipe ${selectedRepair.pipelineId} · ${selectedRepair.zone}`}
            actions={<HardHat className="h-4 w-4 text-aqua-amber" />}
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-2.5">
                  <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                    Reported Date
                  </span>
                  <p className="mt-0.5 font-mono text-[11px] text-aqua-ink">
                    {selectedRepair.reportedDate}
                  </p>
                </div>
                <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-2.5">
                  <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                    Est. Completion
                  </span>
                  <p className="mt-0.5 font-mono text-[11px] text-aqua-ink">
                    {selectedRepair.estimatedCompletion}
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border border-aqua-line bg-aqua-deep/60 p-3">
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                    Assigned Lead Engineer
                  </label>
                  <select
                    aria-label="Assign engineer to repair"
                    value={selectedRepair.assignedEngineer}
                    onChange={(e) =>
                      assignRepairEngineer(selectedRepair.id, e.target.value)
                    }
                    className="h-8 w-full rounded-md border border-aqua-line bg-aqua-panel px-2.5 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  >
                    {engineers.map((eng) => (
                      <option key={eng.id} value={eng.name}>
                        {eng.name} ({eng.role} · {eng.availability})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                    Update Repair Progress
                  </label>
                  <select
                    aria-label="Update repair status"
                    value={selectedRepair.status}
                    onChange={(e) =>
                      updateRepairStatus(
                        selectedRepair.id,
                        e.target.value as RepairStatus,
                      )
                    }
                    className="h-8 w-full rounded-md border border-aqua-line bg-aqua-panel px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  >
                    {REPAIR_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                  Field Notes
                </p>
                <p className="mt-1 rounded-md border border-aqua-line/70 bg-aqua-deep/50 p-2.5 leading-relaxed text-aqua-ink">
                  {selectedRepair.notes}
                </p>
              </div>

              <div>
                <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                  Repair Timeline
                </p>
                <ul className="space-y-2">
                  {selectedRepair.timeline.map((step) => (
                    <li
                      key={step.step}
                      className="flex items-center justify-between rounded border border-aqua-line/60 bg-aqua-deep/40 px-3 py-2"
                    >
                      <span className="inline-flex items-center gap-2 text-aqua-ink">
                        <CheckCircle2
                          className={`h-3.5 w-3.5 ${
                            step.completed
                              ? "text-aqua-emerald"
                              : "text-aqua-muted/40"
                          }`}
                        />
                        {step.step}
                      </span>
                      <span className="font-mono text-[10.5px] text-aqua-muted">
                        {step.timestamp}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-aqua-line/70 pt-2">
                <Link
                  to="/incident-analysis"
                  onClick={() =>
                    setSelectedIncidentId(selectedRepair.incidentId)
                  }
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:underline"
                >
                  Inspect Linked Incident {selectedRepair.incidentId}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
