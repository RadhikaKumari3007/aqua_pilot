import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Droplets,
  HardHat,
  LogOut,
  MapPin,
  RefreshCw,
  X,
  XCircle,
} from "lucide-react";
import Panel from "@/components/aqua/Panel";
import StatusPill, { type PillTone } from "@/components/aqua/StatusPill";
import FieldWorkflowPanel from "@/components/engineer/FieldWorkflowPanel";
import { WORK_ORDER_STATUS_TONE } from "@/components/workorders/WorkOrderFieldSummary";
import { EmptyState, LoadingState } from "@/components/ui/StateViews";
import type { WorkOrderRecord } from "@/services/authorityApi";
import type { ComplaintPriority } from "@/services/complaintsApi";
import {
  engineerApi,
  type DeclineReason,
  type EngineerDashboardResponse,
} from "@/services/engineerApi";
import { cn } from "@/lib/utils";

const DECLINE_REASONS: { value: DeclineReason; label: string }[] = [
  { value: "unavailable", label: "Unavailable" },
  { value: "incorrect specialisation", label: "Incorrect specialisation" },
  { value: "insufficient equipment", label: "Insufficient equipment" },
  { value: "outside assigned zone", label: "Outside assigned zone" },
  { value: "emergency workload", label: "Emergency workload" },
  { value: "other", label: "Other" },
];

const PRIO_TONE: Record<ComplaintPriority, PillTone> = {
  Critical: "critical",
  High: "warning",
  Medium: "info",
  Low: "neutral",
};

export default function EngineerDashboardPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const viewTab: "dashboard" | "work-orders" | "notifications" =
    rawTab === "work-orders" || rawTab === "notifications" ? rawTab : "dashboard";
  const session = engineerApi.getStoredSession();
  const sessionToken = session?.token ?? null;

  const [data, setData] = useState<EngineerDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedWoId, setSelectedWoId] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  const [acceptConfirmOpen, setAcceptConfirmOpen] = useState(false);
  const [declineModalOpen, setDeclineModalOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState<DeclineReason>("unavailable");
  const [declineExplanation, setDeclineExplanation] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    const active = engineerApi.getStoredSession();
    if (!active) {
      navigate("/portal?role=engineer", { replace: true });
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const resp = await engineerApi.getDashboard(active.token);
      setData(resp);
      if (resp.work_orders.length > 0) {
        setSelectedWoId((prev) =>
          prev && resp.work_orders.some((w) => w.work_order_id === prev)
            ? prev
            : resp.work_orders[0].work_order_id,
        );
      } else {
        setSelectedWoId(null);
      }
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        navigate("/portal?role=engineer", { replace: true });
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load engineer dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    if (!sessionToken) {
      navigate("/portal?role=engineer", { replace: true });
      return;
    }
    void loadDashboard();
    const timer = window.setInterval(() => {
      void loadDashboard();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [navigate, loadDashboard, sessionToken]);

  const selectedWo: WorkOrderRecord | null =
    data?.work_orders.find((w) => w.work_order_id === selectedWoId) ?? null;

  useEffect(() => {
    let activeObjUrl: string | null = null;
    const active = engineerApi.getStoredSession();
    if (!active || !selectedWo?.has_photo) {
      setPhotoUrl(null);
      return;
    }
    engineerApi
      .fetchPhotoObjectUrl(active.token, selectedWo.work_order_id)
      .then((url) => {
        activeObjUrl = url;
        setPhotoUrl(url);
      })
      .catch(() => setPhotoUrl(null));

    return () => {
      if (activeObjUrl) URL.revokeObjectURL(activeObjUrl);
    };
  }, [selectedWo?.work_order_id, selectedWo?.has_photo]);

  const handleConfirmAccept = async () => {
    const active = engineerApi.getStoredSession();
    if (!active || !selectedWo || actionBusy) return;
    setActionBusy(true);
    setErrorMsg(null);
    setActionNotice(null);
    try {
      await engineerApi.acceptWorkOrder(active.token, selectedWo.work_order_id);
      setAcceptConfirmOpen(false);
      await loadDashboard();
      setActionNotice(
        `Work Order ${selectedWo.work_order_id} accepted and authority notified.`,
      );
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        navigate("/portal?role=engineer", { replace: true });
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "Failed to accept work order.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmDecline = async (e: FormEvent) => {
    e.preventDefault();
    const active = engineerApi.getStoredSession();
    if (!active || !selectedWo || actionBusy) return;
    setActionBusy(true);
    setErrorMsg(null);
    setActionNotice(null);
    try {
      await engineerApi.declineWorkOrder(
        active.token,
        selectedWo.work_order_id,
        declineReason,
        declineExplanation,
      );
      setDeclineModalOpen(false);
      setDeclineExplanation("");
      await loadDashboard();
      setActionNotice(
        `Work Order ${selectedWo.work_order_id} declined. Authority notified for reassignment.`,
      );
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        navigate("/portal?role=engineer", { replace: true });
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "Failed to decline work order.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleLogout = () => {
    engineerApi.clearSession();
    navigate("/portal?role=engineer", { replace: true });
  };

  if (!session) return null;

  return (
    <div className="min-h-screen bg-aqua-bg text-aqua-ink">
      <header className="sticky top-0 z-20 border-b border-aqua-line bg-[#07111F]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-aqua-cyan/35 bg-aqua-cyan/10 text-aqua-cyan">
              <Droplets className="h-4 w-4" />
            </span>
            <div>
              <span className="block text-sm font-bold text-aqua-ink">
                AquaPilot · Engineer Work Order Portal
              </span>
              <span className="block font-mono text-[10px] uppercase tracking-[0.1em] text-aqua-cyan">
                {data?.engineer.full_name ?? session.name} ({session.engineerId})
                {data ? ` · ${data.engineer.specialisation} · ${data.engineer.working_zone}` : ""}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-1.5 font-mono text-[11px] text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-critical/40 bg-aqua-critical/10 px-3 py-1.5 font-mono text-[11px] text-aqua-critical hover:bg-aqua-critical/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] space-y-5 px-4 py-6 sm:px-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-aqua-critical/45 bg-aqua-critical/10 p-3.5 text-xs text-aqua-critical"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {actionNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-aqua-emerald/45 bg-aqua-emerald/10 p-3.5 text-xs text-aqua-emerald">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{actionNotice}</span>
          </div>
        )}

        {/* Engineer Section View Switcher */}
        <div className="flex flex-wrap items-center gap-2 border-b border-aqua-line/70 pb-3">
          {(
            [
              { id: "dashboard", label: "My Dashboard" },
              {
                id: "work-orders",
                label: `My Work Orders (${data?.work_orders.length ?? 0})`,
              },
              {
                id: "notifications",
                label: `Notifications (${data?.notifications?.filter((n) => !n.is_read).length ?? 0} unread)`,
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() =>
                setSearchParams(
                  t.id === "dashboard" ? {} : { tab: t.id },
                  { replace: true },
                )
              }
              className={cn(
                "rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors",
                viewTab === t.id
                  ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                  : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Unread Work Order Assignment & Rework Notifications for Engineer */}
        {viewTab !== "notifications" &&
          data?.notifications &&
          data.notifications.some((n) => !n.is_read) && (
          <div className="space-y-2 rounded-lg border border-aqua-cyan/45 bg-aqua-panel p-3.5 text-xs">
            <div className="flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-aqua-cyan">
              <Bell className="h-3.5 w-3.5" />
              <span>
                Work Order Notifications (
                {data.notifications.filter((n) => !n.is_read).length} unread)
              </span>
            </div>
            <div className="space-y-1.5">
              {data.notifications
                .filter((n) => !n.is_read)
                .map((n) => {
                  const isRework = n.event_type === "WORK_ORDER_REWORK_REQUESTED";
                  return (
                    <div
                      key={n.notification_id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 ${
                        isRework
                          ? "border-aqua-critical/40 bg-aqua-critical/10"
                          : "border-aqua-emerald/40 bg-aqua-emerald/10"
                      }`}
                    >
                      <div>
                        <p className="font-semibold text-aqua-ink">{n.title}</p>
                        <p className="text-aqua-muted">{n.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await engineerApi.markNotificationRead(
                            session.token,
                            n.notification_id,
                          );
                          await loadDashboard();
                        }}
                        className="rounded border border-aqua-line bg-aqua-deep px-2.5 py-1 font-mono text-[10px] text-aqua-ink hover:border-aqua-cyan"
                      >
                        Acknowledge
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* 5 Real Summary Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              label: "Total Assigned",
              value: data?.summary.total_assigned ?? 0,
              tone: "text-aqua-ink",
            },
            {
              label: "Pending Acceptance",
              value: data?.summary.pending_acceptance ?? 0,
              tone: "text-aqua-amber",
            },
            {
              label: "Accepted Work Orders",
              value: data?.summary.accepted ?? 0,
              tone: "text-aqua-emerald",
            },
            {
              label: "Work in Progress",
              value: data?.summary.in_progress ?? 0,
              tone: "text-aqua-blue",
            },
            {
              label: "Completed Awaiting Verif.",
              value: data?.summary.completed_awaiting_verification ?? 0,
              tone: "text-aqua-cyan",
            },
          ].map((c) => (
            <div
              key={c.label}
              className="rounded-lg border border-aqua-line bg-aqua-panel p-4"
            >
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                {c.label}
              </p>
              <p className={`numeric mt-1.5 font-mono text-2xl font-bold ${c.tone}`}>
                {c.value}
              </p>
            </div>
          ))}
        </div>

        {viewTab === "notifications" ? (
          <Panel
            title="Engineer Notification Inbox"
            subtitle="All work order assignments and rework instructions pushed from municipal authority"
            actions={<Bell className="h-4 w-4 text-aqua-cyan" />}
          >
            {!data?.notifications || data.notifications.length === 0 ? (
              <EmptyState
                title="No Notifications Yet"
                description="When Authority assigns a work order to your account, you will be notified here automatically."
              />
            ) : (
              <div className="space-y-2.5 text-xs">
                {data.notifications.map((n) => {
                  const isRework = n.event_type === "WORK_ORDER_REWORK_REQUESTED";
                  return (
                    <div
                      key={n.notification_id}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5",
                        !n.is_read
                          ? isRework
                            ? "border-aqua-critical/45 bg-aqua-critical/10"
                            : "border-aqua-cyan/45 bg-aqua-cyan/10"
                          : "border-aqua-line/70 bg-aqua-deep/50 opacity-80",
                      )}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusPill tone={!n.is_read ? "warning" : "neutral"}>
                            {!n.is_read ? "Unread" : "Acknowledged"}
                          </StatusPill>
                          <span className="font-mono text-[11px] text-aqua-cyan">
                            {n.work_order_id} · {n.complaint_tracking_id}
                          </span>
                          <span className="font-mono text-[10px] text-aqua-muted">
                            {new Date(n.created_at_utc).toLocaleString()}
                          </span>
                        </div>
                        <p className="font-semibold text-aqua-ink">{n.title}</p>
                        <p className="text-aqua-muted">{n.message}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedWoId(n.work_order_id);
                            setSearchParams({ tab: "work-orders" }, { replace: true });
                          }}
                          className="rounded border border-aqua-cyan/40 bg-aqua-cyan/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
                        >
                          Open Work Order
                        </button>
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={async () => {
                              await engineerApi.markNotificationRead(
                                session.token,
                                n.notification_id,
                              );
                              await loadDashboard();
                            }}
                            className="rounded border border-aqua-line bg-aqua-deep px-3 py-1.5 font-mono text-[11px] text-aqua-ink hover:border-aqua-cyan"
                          >
                            Acknowledge
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        ) : loading && !data ? (
          <LoadingState label="Loading your assigned work orders..." />
        ) : !data || data.work_orders.length === 0 ? (
          <EmptyState
            title="No Work Orders Assigned"
            description="Work orders assigned to your Engineer ID by the municipal authority will appear here."
          />
        ) : (
          <div className="grid gap-5 xl:grid-cols-12">
            {/* Assigned Work Orders List */}
            <div className="space-y-3 xl:col-span-6">
              {data.work_orders.map((wo) => {
                const isSelected = wo.work_order_id === selectedWo?.work_order_id;
                return (
                  <button
                    key={wo.work_order_id}
                    type="button"
                    onClick={() => {
                      setSelectedWoId(wo.work_order_id);
                      setActionNotice(null);
                    }}
                    className={cn(
                      "w-full rounded-lg border p-4 text-left transition-colors",
                      isSelected
                        ? "border-aqua-cyan bg-aqua-cyan/10"
                        : "border-aqua-line bg-aqua-panel hover:border-aqua-cyan/40",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-aqua-cyan">
                          {wo.work_order_id}
                        </span>
                        <span className="font-mono text-xs text-aqua-muted">
                          ({wo.complaint_tracking_id})
                        </span>
                        <StatusPill tone={PRIO_TONE[wo.priority]}>
                          {wo.priority}
                        </StatusPill>
                      </div>
                      <StatusPill tone={WORK_ORDER_STATUS_TONE[wo.status]} dot>
                        {wo.status}
                      </StatusPill>
                    </div>

                    <p className="mt-2 text-sm font-semibold text-aqua-ink">
                      {wo.issue_type ?? "Water Infrastructure Issue"}
                    </p>
                    <p className="mt-0.5 text-xs text-aqua-muted">
                      {wo.location_text ?? "Location attached"}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-aqua-line/60 pt-2 font-mono text-[11px] text-aqua-muted">
                      <span>
                        Assigned:{" "}
                        {new Date(wo.assigned_at_utc).toLocaleDateString()}
                      </span>
                      <span>Deadline: {wo.deadline_utc}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Work Order Detail Panel */}
            <div className="xl:col-span-6">
              {selectedWo && (
                <Panel
                  title={`Work Order — ${selectedWo.work_order_id}`}
                  subtitle={`Complaint ${selectedWo.complaint_tracking_id} · ${selectedWo.issue_type ?? ""}`}
                  actions={
                    <StatusPill tone={WORK_ORDER_STATUS_TONE[selectedWo.status]} dot>
                      {selectedWo.status}
                    </StatusPill>
                  }
                >
                  <div className="space-y-4 text-xs">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
                        <span className="font-mono text-[10px] uppercase text-aqua-muted">
                          Priority
                        </span>
                        <div className="mt-1">
                          <StatusPill tone={PRIO_TONE[selectedWo.priority]}>
                            {selectedWo.priority}
                          </StatusPill>
                        </div>
                      </div>
                      <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3">
                        <span className="font-mono text-[10px] uppercase text-aqua-muted">
                          Target Deadline
                        </span>
                        <p className="mt-1 flex items-center gap-1 font-mono font-semibold text-aqua-ink">
                          <Clock className="h-3.5 w-3.5 text-aqua-cyan" />
                          {selectedWo.deadline_utc}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 rounded-lg border border-aqua-line bg-aqua-deep/60 p-3">
                      <div className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-aqua-cyan" />
                        <div>
                          <span className="font-mono text-[10px] uppercase text-aqua-muted">
                            Reported Location
                          </span>
                          <p className="font-medium text-aqua-ink">
                            {selectedWo.location_text}
                          </p>
                          {selectedWo.latitude !== null &&
                            selectedWo.longitude !== null &&
                            selectedWo.latitude !== undefined &&
                            selectedWo.longitude !== undefined && (
                              <p className="font-mono text-[10.5px] text-aqua-muted">
                                GPS: {selectedWo.latitude}, {selectedWo.longitude}
                              </p>
                            )}
                        </div>
                      </div>

                      <div className="border-t border-aqua-line/60 pt-2">
                        <span className="font-mono text-[10px] uppercase text-aqua-muted">
                          Citizen Description
                        </span>
                        <p className="mt-0.5 leading-relaxed text-aqua-ink">
                          {selectedWo.complaint_description}
                        </p>
                      </div>
                    </div>

                    {selectedWo.has_photo && photoUrl && (
                      <div className="rounded-lg border border-aqua-line bg-aqua-deep/60 p-3">
                        <p className="mb-2 font-mono text-[10px] uppercase text-aqua-muted">
                          Citizen Photograph
                        </p>
                        <img
                          src={photoUrl}
                          alt={`Complaint ${selectedWo.complaint_tracking_id}`}
                          className="max-h-52 w-full rounded object-contain"
                        />
                      </div>
                    )}

                    <div className="rounded-lg border border-aqua-cyan/30 bg-aqua-cyan/5 p-3">
                      <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
                        Authority Assignment Instructions
                      </p>
                      <p className="mt-1 leading-relaxed text-aqua-ink">
                        {selectedWo.instructions}
                      </p>
                    </div>

                    <div className="flex items-center justify-between rounded-md border border-aqua-line/70 bg-aqua-deep/50 px-3 py-2 text-[11px] text-aqua-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <HardHat className="h-3.5 w-3.5 text-aqua-cyan" />
                        {selectedWo.engineer_name} ·{" "}
                        {selectedWo.engineer_specialisation} (
                        {selectedWo.engineer_zone})
                      </span>
                      <span className="font-mono">
                        Assigned{" "}
                        {new Date(selectedWo.assigned_at_utc).toLocaleString()}
                      </span>
                    </div>

                    {/* Accept / Decline Status or Actions */}
                    {selectedWo.status === "Pending Acceptance" ? (
                      <div className="flex flex-wrap gap-3 border-t border-aqua-line/70 pt-3">
                        <button
                          type="button"
                          onClick={() => setAcceptConfirmOpen(true)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-aqua-emerald/50 bg-aqua-emerald/15 px-4 py-2.5 font-mono text-xs font-semibold text-aqua-emerald hover:bg-aqua-emerald/25"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Accept Work Order
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeclineModalOpen(true)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-aqua-critical/50 bg-aqua-critical/15 px-4 py-2.5 font-mono text-xs font-semibold text-aqua-critical hover:bg-aqua-critical/25"
                        >
                          <XCircle className="h-4 w-4" />
                          Decline Work Order
                        </button>
                      </div>
                    ) : selectedWo.status === "Declined" ||
                      selectedWo.status === "Cancelled" ? (
                      <div className="rounded-md border border-aqua-critical/40 bg-aqua-critical/10 p-3 text-aqua-critical">
                        <p className="font-semibold">
                          {selectedWo.status}
                          {selectedWo.decline_reason
                            ? ` (${selectedWo.decline_reason})`
                            : ""}
                        </p>
                        {selectedWo.decline_explanation && (
                          <p className="mt-1 text-aqua-ink">
                            {selectedWo.decline_explanation}
                          </p>
                        )}
                        {selectedWo.declined_at_utc && (
                          <p className="mt-1 font-mono text-[10.5px] text-aqua-muted">
                            Recorded{" "}
                            {new Date(
                              selectedWo.declined_at_utc,
                            ).toLocaleString()}
                          </p>
                        )}
                      </div>
                    ) : (
                      <FieldWorkflowPanel
                        token={session.token}
                        workOrder={selectedWo}
                        busy={actionBusy}
                        setBusy={setActionBusy}
                        onUpdated={async (_updated, notice) => {
                          await loadDashboard();
                          setActionNotice(notice);
                        }}
                        onError={(msg) => setErrorMsg(msg || null)}
                        onUnauthorized={() =>
                          navigate("/portal?role=engineer", { replace: true })
                        }
                      />
                    )}
                  </div>
                </Panel>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Accept Confirmation Modal */}
      {acceptConfirmOpen && selectedWo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Work Order Acceptance"
        >
          <div className="w-full max-w-md rounded-xl border border-aqua-line bg-aqua-panel p-5 shadow-2xl text-xs">
            <h2 className="text-base font-bold text-aqua-ink">
              Confirm Acceptance — {selectedWo.work_order_id}
            </h2>
            <p className="mt-2 leading-relaxed text-aqua-muted">
              Confirm that you accept responsibility for complaint{" "}
              <strong className="font-mono text-aqua-cyan">
                {selectedWo.complaint_tracking_id}
              </strong>{" "}
              ({selectedWo.issue_type}) at {selectedWo.location_text}. The
              municipal authority will be notified immediately.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setAcceptConfirmOpen(false)}
                className="rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleConfirmAccept()}
                className="rounded-md border border-aqua-emerald/50 bg-aqua-emerald/20 px-4 py-1.5 font-semibold text-aqua-emerald hover:bg-aqua-emerald/30 disabled:opacity-50"
              >
                {actionBusy ? "Accepting..." : "Confirm Accept"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Decline Reason Modal */}
      {declineModalOpen && selectedWo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Decline Work Order"
        >
          <div className="w-full max-w-md rounded-xl border border-aqua-line bg-aqua-panel p-5 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-aqua-line/80 pb-3">
              <h2 className="text-base font-bold text-aqua-ink">
                Decline Work Order — {selectedWo.work_order_id}
              </h2>
              <button
                type="button"
                onClick={() => setDeclineModalOpen(false)}
                className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleConfirmDecline(e)}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Reason for Declining *
                </label>
                <select
                  value={declineReason}
                  onChange={(e) =>
                    setDeclineReason(e.target.value as DeclineReason)
                  }
                  className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                >
                  {DECLINE_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Additional Explanation (Optional)
                </label>
                <textarea
                  rows={3}
                  value={declineExplanation}
                  onChange={(e) => setDeclineExplanation(e.target.value)}
                  placeholder="Provide helpful context so the authority can reassign appropriately..."
                  className="w-full rounded-md border border-aqua-line bg-aqua-deep p-2.5 text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-aqua-line/70 pt-3">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setDeclineModalOpen(false)}
                  className="rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="rounded-md border border-aqua-critical/50 bg-aqua-critical/20 px-4 py-1.5 font-semibold text-aqua-critical hover:bg-aqua-critical/30 disabled:opacity-50"
                >
                  {actionBusy ? "Submitting..." : "Confirm Decline"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
