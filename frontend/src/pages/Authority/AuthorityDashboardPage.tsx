import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  Edit3,
  FileText,
  HardHat,
  Info,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import Panel from "@/components/aqua/Panel";
import StatusPill, { type PillTone } from "@/components/aqua/StatusPill";
import VerificationPanel from "@/components/authority/VerificationPanel";
import DataTable, { type TableColumn } from "@/components/ui/DataTable";
import { EmptyState, LoadingState } from "@/components/ui/StateViews";
import WorkOrderFieldSummary, {
  WORK_ORDER_STATUS_TONE,
} from "@/components/workorders/WorkOrderFieldSummary";
import {
  authorityApi,
  type AuthorityComplaintsResponse,
  type EngineerAvailability,
  type EngineerRecord,
  type EngineerSpecialisation,
  type WorkOrderRecord,
} from "@/services/authorityApi";
import {
  complaintsApi,
  type ComplaintPriority,
  type ComplaintRecord,
  type ComplaintStatus,
} from "@/services/complaintsApi";

const PRIORITY_OPTIONS: ComplaintPriority[] = ["Critical", "High", "Medium", "Low"];

const SPECIALISATIONS: EngineerSpecialisation[] = [
  "Pipeline Repair",
  "Valve Operations",
  "Leakage Inspection",
  "Electrical and Pump Maintenance",
  "General Maintenance",
];

const AVAILABILITIES: EngineerAvailability[] = [
  "Available",
  "Assigned",
  "Busy",
  "Inactive",
];

const PRIORITY_TONE: Record<ComplaintPriority, PillTone> = {
  Critical: "critical",
  High: "warning",
  Medium: "info",
  Low: "neutral",
};

const STATUS_TONE: Record<ComplaintStatus, PillTone> = {
  Submitted: "info",
  "Under Review": "warning",
  Assigned: "blue",
  Resolved: "healthy",
};

const AVAIL_TONE: Record<EngineerAvailability, PillTone> = {
  Available: "healthy",
  Assigned: "blue",
  Busy: "warning",
  Inactive: "neutral",
};

export default function AuthorityDashboardPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const session = authorityApi.getStoredSession();
  const sessionToken = session?.token ?? null;

  const paramTab = searchParams.get("tab");
  const activeTab: "complaints" | "engineers" | "verification" =
    paramTab === "engineers" || paramTab === "verification"
      ? paramTab
      : "complaints";
  const setActiveTab = (nextTab: "complaints" | "engineers" | "verification") => {
    setSearchParams(
      nextTab === "complaints" ? {} : { tab: nextTab },
      { replace: true },
    );
  };
  const [data, setData] = useState<AuthorityComplaintsResponse | null>(null);
  const [engineers, setEngineers] = useState<EngineerRecord[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRecord[]>([]);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [priorityDraft, setPriorityDraft] = useState<ComplaintPriority>("Medium");
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Engineer Form state (Add or Edit)
  const [engModalOpen, setEngModalOpen] = useState(false);
  const [editingEngineer, setEditingEngineer] = useState<EngineerRecord | null>(null);
  const [engName, setEngName] = useState("");
  const [engContact, setEngContact] = useState("");
  const [engSpec, setEngSpec] = useState<EngineerSpecialisation>("Pipeline Repair");
  const [engZone, setEngZone] = useState("");
  const [engAvail, setEngAvail] = useState<EngineerAvailability>("Available");
  const [engPassword, setEngPassword] = useState("");
  const [engError, setEngError] = useState<string | null>(null);
  const [engSaving, setEngSaving] = useState(false);

  // Assignment Modal state
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignEngineerId, setAssignEngineerId] = useState("");
  const [assignPriority, setAssignPriority] = useState<ComplaintPriority>("High");
  const [assignInstructions, setAssignInstructions] = useState("");
  const [assignDeadline, setAssignDeadline] = useState("");
  const [assignConfirmStep, setAssignConfirmStep] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignSubmitting, setAssignSubmitting] = useState(false);

  // Work Order Detail Modal
  const [viewingWorkOrder, setViewingWorkOrder] = useState<WorkOrderRecord | null>(null);
  const [authorisingRepair, setAuthorisingRepair] = useState(false);

  const handleAuthoriseRepair = async (workOrderId: string) => {
    const active = authorityApi.getStoredSession();
    if (!active || authorisingRepair) return;
    setAuthorisingRepair(true);
    setErrorMsg(null);
    try {
      const updated = await authorityApi.authoriseRepair(active.token, workOrderId);
      setViewingWorkOrder((prev) =>
        prev?.work_order_id === workOrderId ? updated : prev,
      );
      await loadAll();
      setSaveNotice(`Repair & valve-isolation authorisation granted for ${workOrderId}.`);
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        navigate("/portal?role=authority", { replace: true });
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to authorise repair.",
      );
    } finally {
      setAuthorisingRepair(false);
    }
  };

  const loadAll = useCallback(async () => {
    const active = authorityApi.getStoredSession();
    if (!active) {
      navigate("/portal?role=authority", { replace: true });
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const [compResp, engList, woList] = await Promise.all([
        authorityApi.listComplaints(active.token),
        authorityApi.listEngineers(active.token),
        authorityApi.listWorkOrders(active.token).catch(() => [] as WorkOrderRecord[]),
      ]);
      setData(compResp);
      setEngineers(Array.isArray(engList) ? engList : []);
      setWorkOrders(Array.isArray(woList) ? woList : []);
      if (compResp.complaints.length > 0) {
        setSelectedId((prev) =>
          prev && compResp.complaints.some((c) => c.tracking_id === prev)
            ? prev
            : compResp.complaints[0].tracking_id,
        );
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        navigate("/portal?role=authority", { replace: true });
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load authority data.",
      );
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    if (!sessionToken) {
      navigate("/portal?role=authority", { replace: true });
      return;
    }
    void loadAll();
  }, [navigate, loadAll, sessionToken]);

  const selectedComplaint =
    data?.complaints.find((c) => c.tracking_id === selectedId) ?? null;

  useEffect(() => {
    if (selectedComplaint) {
      setPriorityDraft(
        selectedComplaint.priority ?? selectedComplaint.recommended_priority,
      );
      setSaveNotice(null);
    }
  }, [selectedComplaint]);

  const handleUpdateComplaint = async (patch: {
    priority?: ComplaintPriority;
    status?: "Submitted" | "Under Review";
  }) => {
    const active = authorityApi.getStoredSession();
    if (!active || !selectedComplaint) return;

    setSaving(true);
    setSaveNotice(null);
    setErrorMsg(null);
    try {
      await authorityApi.updateComplaint(
        active.token,
        selectedComplaint.tracking_id,
        patch,
      );
      await loadAll();
      setSaveNotice("Saved to SQLite database and synchronised with citizen tracking.");
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        navigate("/portal?role=authority", { replace: true });
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "Failed to save update.");
    } finally {
      setSaving(false);
    }
  };

  // --- Engineer Handlers ---
  const openAddEngineer = () => {
    setEditingEngineer(null);
    setEngName("");
    setEngContact("");
    setEngSpec("Pipeline Repair");
    setEngZone("");
    setEngAvail("Available");
    setEngPassword("");
    setEngError(null);
    setEngModalOpen(true);
  };

  const openEditEngineer = (eng: EngineerRecord) => {
    setEditingEngineer(eng);
    setEngName(eng.full_name);
    setEngContact(eng.contact_number);
    setEngSpec(eng.specialisation);
    setEngZone(eng.working_zone);
    setEngAvail(eng.availability);
    setEngPassword("");
    setEngError(null);
    setEngModalOpen(true);
  };

  const handleSaveEngineer = async (e: FormEvent) => {
    e.preventDefault();
    const active = authorityApi.getStoredSession();
    if (!active) return;

    if (!engName.trim() || !engContact.trim() || !engZone.trim()) {
      setEngError("Full name, contact number, and working zone are required.");
      return;
    }

    setEngSaving(true);
    setEngError(null);
    try {
      if (editingEngineer) {
        await authorityApi.updateEngineer(
          active.token,
          editingEngineer.engineer_id,
          {
            full_name: engName.trim(),
            contact_number: engContact.trim(),
            specialisation: engSpec,
            working_zone: engZone.trim(),
            availability: engAvail,
          },
        );
      } else {
        await authorityApi.createEngineer(active.token, {
          full_name: engName.trim(),
          contact_number: engContact.trim(),
          specialisation: engSpec,
          working_zone: engZone.trim(),
          availability: engAvail,
          password: engPassword.trim() || undefined,
        });
      }
      setEngModalOpen(false);
      await loadAll();
    } catch (err) {
      setEngError(err instanceof Error ? err.message : "Failed to save engineer.");
    } finally {
      setEngSaving(false);
    }
  };

  const handleQuickAvailability = async (
    eng: EngineerRecord,
    availability: EngineerAvailability,
  ) => {
    const active = authorityApi.getStoredSession();
    if (!active) return;
    try {
      await authorityApi.updateEngineer(active.token, eng.engineer_id, {
        availability,
      });
      await loadAll();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update availability.",
      );
    }
  };

  const handleToggleActive = async (eng: EngineerRecord) => {
    const active = authorityApi.getStoredSession();
    if (!active) return;
    try {
      await authorityApi.updateEngineer(active.token, eng.engineer_id, {
        is_active: !eng.is_active,
      });
      await loadAll();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to toggle engineer status.",
      );
    }
  };

  // --- Assignment Handlers ---
  const openAssignModal = () => {
    if (!selectedComplaint) return;
    const activeEngineers = engineers.filter(
      (e) => e.is_active && e.availability !== "Inactive",
    );
    setAssignEngineerId(activeEngineers[0]?.engineer_id ?? "");
    setAssignPriority(
      selectedComplaint.priority ?? selectedComplaint.recommended_priority,
    );
    setAssignInstructions("");
    setAssignDeadline("");
    setAssignConfirmStep(false);
    setAssignError(null);
    setAssignModalOpen(true);
  };

  const handleProceedAssignConfirm = (e: FormEvent) => {
    e.preventDefault();
    setAssignError(null);
    if (!assignEngineerId) {
      setAssignError("Please select an active engineer.");
      return;
    }
    if (!assignInstructions.trim()) {
      setAssignError("Please enter assignment instructions.");
      return;
    }
    if (!assignDeadline.trim()) {
      setAssignError("Please set a target deadline.");
      return;
    }
    setAssignConfirmStep(true);
  };

  const handleConfirmAssignment = async () => {
    const active = authorityApi.getStoredSession();
    if (!active || !selectedComplaint || assignSubmitting) return;

    setAssignSubmitting(true);
    setAssignError(null);
    try {
      const resp = await authorityApi.assignWorkOrder(
        active.token,
        selectedComplaint.tracking_id,
        {
          engineer_id: assignEngineerId,
          priority: assignPriority,
          instructions: assignInstructions.trim(),
          deadline_utc: assignDeadline.trim(),
        },
      );
      setAssignModalOpen(false);
      await loadAll();
      setSaveNotice(
        `Work Order ${resp.work_order.work_order_id} assigned to ${resp.work_order.engineer_name} (${resp.work_order.engineer_id}). Engineer notified immediately.`,
      );
    } catch (err) {
      setAssignError(
        err instanceof Error ? err.message : "Failed to assign work order.",
      );
      setAssignConfirmStep(false);
    } finally {
      setAssignSubmitting(false);
    }
  };

  const handleOpenWorkOrder = async (workOrderId: string) => {
    const active = authorityApi.getStoredSession();
    if (!active) return;
    try {
      const wo = await authorityApi.getWorkOrder(active.token, workOrderId);
      setViewingWorkOrder(wo);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load work order.",
      );
    }
  };

  const handleLogout = () => {
    authorityApi.clearSession();
    navigate("/portal?role=authority", { replace: true });
  };

  const handleMarkNotifRead = async (notificationId: string) => {
    const active = authorityApi.getStoredSession();
    if (!active) return;
    try {
      await authorityApi.markNotificationRead(active.token, notificationId);
      await loadAll();
    } catch {
      // ignore non-critical notification read failure
    }
  };

  if (!session) return null;

  const activeEngineers = engineers.filter(
    (e) => e.is_active && e.availability !== "Inactive",
  );
  const selectedAssignEng = activeEngineers.find(
    (e) => e.engineer_id === assignEngineerId,
  );

  const complaintColumns: TableColumn<ComplaintRecord>[] = [
    {
      key: "id",
      header: "Complaint ID",
      sortValue: (c) => c.tracking_id,
      render: (c) => (
        <span className="font-mono text-xs font-bold text-aqua-cyan">
          {c.tracking_id}
        </span>
      ),
    },
    {
      key: "issue",
      header: "Issue Type",
      sortValue: (c) => c.issue_type,
      render: (c) => <span className="text-xs text-aqua-ink">{c.issue_type}</span>,
    },
    {
      key: "location",
      header: "Location",
      render: (c) => (
        <span className="block max-w-[170px] truncate text-xs text-aqua-muted">
          {c.location_text}
        </span>
      ),
    },
    {
      key: "date",
      header: "Submitted",
      sortValue: (c) => c.created_at_utc,
      render: (c) => (
        <span className="font-mono text-[11px] text-aqua-muted">
          {new Date(c.created_at_utc).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (c) => c.status,
      render: (c) => (
        <div>
          <StatusPill tone={STATUS_TONE[c.status]} dot>
            {c.status}
          </StatusPill>
          {c.work_order_id && (
            <span className="mt-0.5 block font-mono text-[10px] text-aqua-cyan">
              {c.work_order_id}
              {c.work_order_status ? ` · ${c.work_order_status}` : ""}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      render: (c) =>
        c.priority ? (
          <StatusPill tone={PRIORITY_TONE[c.priority]}>{c.priority}</StatusPill>
        ) : (
          <span className="font-mono text-[11px] text-aqua-muted">
            Sug: {c.recommended_priority}
          </span>
        ),
    },
    {
      key: "photo",
      header: "Photo",
      align: "center",
      render: (c) =>
        c.has_photo ? (
          <Camera className="mx-auto h-3.5 w-3.5 text-aqua-cyan" />
        ) : (
          <span className="font-mono text-[11px] text-aqua-muted">—</span>
        ),
    },
  ];

  const engineerColumns: TableColumn<EngineerRecord>[] = [
    {
      key: "id",
      header: "Engineer ID",
      sortValue: (e) => e.engineer_id,
      render: (e) => (
        <span className="font-mono text-xs font-bold text-aqua-cyan">
          {e.engineer_id}
        </span>
      ),
    },
    {
      key: "name",
      header: "Full Name & Contact",
      sortValue: (e) => e.full_name,
      render: (e) => (
        <div>
          <span className="text-xs font-semibold text-aqua-ink">
            {e.full_name}
          </span>
          <span className="block font-mono text-[11px] text-aqua-muted">
            {e.contact_number}
          </span>
        </div>
      ),
    },
    {
      key: "spec",
      header: "Specialisation",
      sortValue: (e) => e.specialisation,
      render: (e) => <span className="text-xs text-aqua-ink">{e.specialisation}</span>,
    },
    {
      key: "zone",
      header: "Working Zone",
      sortValue: (e) => e.working_zone,
      render: (e) => <span className="text-xs text-aqua-muted">{e.working_zone}</span>,
    },
    {
      key: "workload",
      header: "Active Workload",
      align: "center",
      sortValue: (e) => e.active_workload,
      render: (e) => (
        <span className="numeric font-mono text-xs font-bold text-aqua-ink">
          {e.active_workload}
        </span>
      ),
    },
    {
      key: "avail",
      header: "Availability",
      render: (e) => (
        <select
          aria-label={`Availability for ${e.full_name}`}
          value={e.availability}
          onChange={(ev) =>
            void handleQuickAvailability(
              e,
              ev.target.value as EngineerAvailability,
            )
          }
          className="h-7 rounded border border-aqua-line bg-aqua-deep px-2 font-mono text-[11px] text-aqua-ink focus:border-aqua-cyan focus:outline-none"
        >
          {AVAILABILITIES.map((av) => (
            <option key={av} value={av}>
              {av}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (e) => (
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openEditEngineer(e)}
            className="inline-flex items-center gap-1 rounded border border-aqua-line bg-aqua-deep px-2 py-1 font-mono text-[10.5px] text-aqua-ink hover:border-aqua-cyan/40"
          >
            <Edit3 className="h-3 w-3" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => void handleToggleActive(e)}
            className={`rounded border px-2 py-1 font-mono text-[10.5px] ${
              e.is_active
                ? "border-aqua-amber/40 bg-aqua-amber/10 text-aqua-amber hover:bg-aqua-amber/20"
                : "border-aqua-emerald/40 bg-aqua-emerald/10 text-aqua-emerald hover:bg-aqua-emerald/20"
            }`}
          >
            {e.is_active ? "Deactivate" : "Activate"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-aqua-bg text-aqua-ink">
      {/* Authority Top Bar */}
      <header className="sticky top-0 z-20 border-b border-aqua-line bg-[#07111F]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-aqua-cyan/35 bg-aqua-cyan/10 text-aqua-cyan">
              <Droplets className="h-4 w-4" />
            </span>
            <div>
              <span className="block text-sm font-bold text-aqua-ink">
                AquaPilot · Municipal Authority Dashboard
              </span>
              <span className="block font-mono text-[10px] uppercase tracking-[0.1em] text-aqua-cyan">
                Signed in as {session.username}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-1.5 font-mono text-[11px] text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <Link
              to="/"
              className="rounded-md border border-aqua-line bg-aqua-panel px-3 py-1.5 font-mono text-[11px] text-aqua-muted hover:text-aqua-ink"
            >
              Engineering Console
            </Link>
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

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-aqua-critical/45 bg-aqua-critical/10 p-3.5 text-xs text-aqua-critical"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* In-App Authority Notifications */}
        {data?.notifications && data.notifications.some((n) => !n.is_read) && (
          <div className="space-y-2 rounded-lg border border-aqua-cyan/35 bg-aqua-panel p-3.5 text-xs">
            <div className="flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-aqua-cyan">
              <Bell className="h-3.5 w-3.5" />
              <span>
                Engineer Notifications (
                {data.notifications.filter((n) => !n.is_read).length} unread)
              </span>
            </div>
            <div className="space-y-1.5">
              {data.notifications
                .filter((n) => !n.is_read)
                .slice(0, 4)
                .map((n) => (
                  <div
                    key={n.notification_id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 ${
                      n.event_type === "WORK_ORDER_DECLINED" ||
                      n.event_type === "WORK_ORDER_BLOCKER_RAISED"
                        ? "border-aqua-critical/40 bg-aqua-critical/10"
                        : n.event_type === "WORK_ORDER_FINDINGS_SUBMITTED"
                          ? "border-aqua-amber/40 bg-aqua-amber/10"
                          : "border-aqua-emerald/40 bg-aqua-emerald/10"
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-aqua-ink">{n.title}</p>
                      <p className="text-aqua-muted">{n.message}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleMarkNotifRead(n.notification_id)}
                      className="rounded border border-aqua-line bg-aqua-deep px-2.5 py-1 font-mono text-[10px] text-aqua-ink hover:border-aqua-cyan"
                    >
                      Mark Read
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 5 Summary Cards */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: "Total Complaints", value: data?.summary.total_complaints ?? 0, tone: "text-aqua-ink" },
            { label: "Newly Submitted", value: data?.summary.newly_submitted ?? 0, tone: "text-aqua-cyan" },
            { label: "Under Review", value: data?.summary.under_review ?? 0, tone: "text-aqua-amber" },
            { label: "Assigned Work Orders", value: data?.summary.assigned_work_orders ?? 0, tone: "text-aqua-blue" },
            { label: "Resolved Complaints", value: data?.summary.resolved_complaints ?? 0, tone: "text-aqua-emerald" },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-lg border border-aqua-line bg-aqua-panel p-4"
            >
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                {card.label}
              </p>
              <p className={`numeric mt-1.5 font-mono text-2xl font-bold ${card.tone}`}>
                {card.value}
              </p>
            </div>
          ))}
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-aqua-line/70 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab("complaints")}
            className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "complaints"
                ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            <ClipboardCheck className="h-4 w-4" />
            <span>Complaints & Work Order Assignment ({data?.summary.total_complaints ?? 0})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("engineers")}
            className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "engineers"
                ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Engineer Management ({engineers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("verification")}
            className={`inline-flex items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors ${
              activeTab === "verification"
                ? "border-aqua-emerald/45 bg-aqua-emerald/15 text-aqua-emerald"
                : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>
              Verification & Closure (
              {
                workOrders.filter(
                  (w) =>
                    w.status === "Repair Submitted" ||
                    w.status === "Awaiting Verification",
                ).length
              }{" "}
              pending)
            </span>
          </button>
        </div>

        {verifyNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-aqua-emerald/45 bg-aqua-emerald/10 p-3 text-xs text-aqua-emerald">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{verifyNotice}</span>
          </div>
        )}

        {loading && !data ? (
          <LoadingState label="Loading authority records..." />
        ) : activeTab === "verification" ? (
          <VerificationPanel
            token={session.token}
            workOrders={workOrders}
            onRefresh={loadAll}
            onNotice={(msg) => setVerifyNotice(msg || null)}
            onError={(msg) => setErrorMsg(msg || null)}
            onUnauthorized={() =>
              navigate("/portal?role=authority", { replace: true })
            }
          />
        ) : activeTab === "engineers" ? (
          <Panel
            title="Registered Municipal Engineers"
            subtitle="Manage field engineers, specialisations, working zones, and availability in SQLite"
            actions={
              <button
                type="button"
                onClick={openAddEngineer}
                className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Engineer
              </button>
            }
          >
            <DataTable
              rows={engineers}
              columns={engineerColumns}
              rowKey={(e) => e.engineer_id}
              emptyTitle="No Engineers Registered Yet"
              emptyDescription="Click 'Add Engineer' above to register a municipal field engineer for work order assignment."
            />
          </Panel>
        ) : !data || data.complaints.length === 0 ? (
          <EmptyState
            title="No Citizen Complaints Stored Yet"
            description="Submitted citizen complaints from /report will appear here automatically from the SQLite database."
          />
        ) : (
          <div className="grid gap-5 xl:grid-cols-12">
            {/* Complaint Table */}
            <div className="xl:col-span-7">
              <Panel
                title="Submitted Citizen Complaints"
                subtitle="Select a complaint to review details, set priority, or assign an engineer"
                actions={<ClipboardCheck className="h-4 w-4 text-aqua-cyan" />}
              >
                <DataTable
                  rows={data.complaints}
                  columns={complaintColumns}
                  rowKey={(c) => c.tracking_id}
                  selectedRowKey={selectedComplaint?.tracking_id}
                  onRowClick={(c) => setSelectedId(c.tracking_id)}
                />
              </Panel>
            </div>

            {/* Complaint Inspection Panel */}
            <div className="xl:col-span-5">
              {selectedComplaint && (
                <Panel
                  title={`Inspect Complaint — ${selectedComplaint.tracking_id}`}
                  subtitle={`${selectedComplaint.issue_type} · ${new Date(selectedComplaint.created_at_utc).toLocaleString()}`}
                  actions={
                    <StatusPill tone={STATUS_TONE[selectedComplaint.status]} dot>
                      {selectedComplaint.status}
                    </StatusPill>
                  }
                >
                  <div className="space-y-4 text-xs">
                    <div className="space-y-2 rounded-lg border border-aqua-line bg-aqua-deep/60 p-3">
                      <div className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-aqua-cyan" />
                        <div>
                          <span className="font-mono text-[10px] uppercase text-aqua-muted">
                            Reported Location
                          </span>
                          <p className="font-medium text-aqua-ink">
                            {selectedComplaint.location_text}
                          </p>
                          {selectedComplaint.latitude !== null &&
                            selectedComplaint.longitude !== null && (
                              <p className="font-mono text-[10.5px] text-aqua-muted">
                                GPS: {selectedComplaint.latitude},{" "}
                                {selectedComplaint.longitude}
                              </p>
                            )}
                          <Link
                            to={`/network?complaint=${encodeURIComponent(selectedComplaint.tracking_id)}`}
                            className="mt-1.5 inline-flex items-center gap-1 font-mono text-[10.5px] text-aqua-cyan hover:underline"
                          >
                            View on Network Map →
                          </Link>
                        </div>
                      </div>

                      <div className="border-t border-aqua-line/60 pt-2">
                        <span className="font-mono text-[10px] uppercase text-aqua-muted">
                          Citizen Description
                        </span>
                        <p className="mt-0.5 leading-relaxed text-aqua-ink">
                          {selectedComplaint.description}
                        </p>
                      </div>

                      {selectedComplaint.contact_number && (
                        <div className="border-t border-aqua-line/60 pt-2">
                          <span className="font-mono text-[10px] uppercase text-aqua-muted">
                            Contact Number:{" "}
                          </span>
                          <span className="font-mono text-aqua-ink">
                            {selectedComplaint.contact_number}
                          </span>
                        </div>
                      )}
                    </div>

                    {selectedComplaint.has_photo && (
                      <div className="rounded-lg border border-aqua-line bg-aqua-deep/60 p-3">
                        <p className="mb-2 font-mono text-[10px] uppercase text-aqua-muted">
                          Uploaded Photograph
                        </p>
                        <img
                          src={complaintsApi.photoUrl(selectedComplaint.tracking_id)}
                          alt={`Complaint ${selectedComplaint.tracking_id}`}
                          className="max-h-48 w-full rounded object-contain"
                        />
                      </div>
                    )}

                    {/* Assigned Work Order Summary (if linked) */}
                    {selectedComplaint.work_order_id && (
                      <div
                        className={`space-y-2 rounded-lg border p-3 ${
                          selectedComplaint.work_order_status === "Declined"
                            ? "border-aqua-critical/45 bg-aqua-critical/10"
                            : selectedComplaint.work_order_status === "Accepted"
                              ? "border-aqua-emerald/45 bg-aqua-emerald/10"
                              : "border-aqua-blue/45 bg-aqua-blue/10"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[10.5px] font-bold uppercase text-aqua-ink">
                            Work Order: {selectedComplaint.work_order_id} (
                            {selectedComplaint.work_order_status ?? "Assigned"})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenWorkOrder(
                                selectedComplaint.work_order_id!,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-aqua-blue/50 bg-aqua-panel px-2 py-1 font-mono text-[10.5px] text-aqua-cyan hover:border-aqua-cyan"
                          >
                            <FileText className="h-3 w-3" />
                            View Work Order
                          </button>
                        </div>
                        <p className="text-aqua-ink">
                          Engineer:{" "}
                          <strong>
                            {selectedComplaint.assigned_engineer_name}
                          </strong>{" "}
                          ({selectedComplaint.assigned_engineer_id})
                        </p>
                        {selectedComplaint.assigned_at_utc && (
                          <p className="font-mono text-[10.5px] text-aqua-muted">
                            Assigned:{" "}
                            {new Date(
                              selectedComplaint.assigned_at_utc,
                            ).toLocaleString()}
                          </p>
                        )}
                        {(selectedComplaint.work_order_status ===
                          "Findings Submitted" ||
                          selectedComplaint.work_order_status ===
                            "Awaiting Repair Approval") &&
                          workOrders.find(
                            (w) =>
                              w.work_order_id ===
                              selectedComplaint.work_order_id,
                          )?.repair_authorisation_status !== "Granted" && (
                          <div className="pt-2">
                            <button
                              type="button"
                              disabled={authorisingRepair}
                              onClick={() =>
                                void handleAuthoriseRepair(
                                  selectedComplaint.work_order_id!,
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded border border-aqua-emerald/50 bg-aqua-emerald/20 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-emerald hover:bg-aqua-emerald/30 disabled:opacity-50"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              {authorisingRepair
                                ? "Authorising..."
                                : "Grant Repair Authorisation"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Priority Recommendation */}
                    <div className="rounded-lg border border-aqua-amber/35 bg-aqua-amber/10 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-aqua-amber">
                          <Info className="h-3.5 w-3.5" />
                          Suggested Priority (Advisory Hint)
                        </span>
                        <StatusPill tone={PRIORITY_TONE[selectedComplaint.recommended_priority]}>
                          {selectedComplaint.recommended_priority}
                        </StatusPill>
                      </div>
                      <p className="mt-1.5 leading-relaxed text-aqua-ink/90">
                        {selectedComplaint.recommendation_reason}
                      </p>
                    </div>

                    {/* Authority Actions */}
                    <div className="space-y-3 rounded-lg border border-aqua-line bg-aqua-deep/60 p-3">
                      <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
                        Authority Review & Assignment
                      </p>

                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-[140px] flex-1">
                          <label
                            htmlFor="authority-priority-select"
                            className="mb-1 block font-mono text-[10px] text-aqua-muted"
                          >
                            Priority
                          </label>
                          <select
                            id="authority-priority-select"
                            value={priorityDraft}
                            onChange={(e) =>
                              setPriorityDraft(e.target.value as ComplaintPriority)
                            }
                            className="h-9 w-full rounded-md border border-aqua-line bg-aqua-panel px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                          >
                            {PRIORITY_OPTIONS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void handleUpdateComplaint({ priority: priorityDraft })
                          }
                          className="h-9 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25 disabled:opacity-50"
                        >
                          {saving ? "Saving..." : "Save Priority"}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {selectedComplaint.status === "Submitted" && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              void handleUpdateComplaint({
                                status: "Under Review",
                                priority:
                                  selectedComplaint.priority ?? priorityDraft,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-amber/45 bg-aqua-amber/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-amber hover:bg-aqua-amber/25 disabled:opacity-50"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Mark Under Review
                          </button>
                        )}

                        {(!selectedComplaint.work_order_id ||
                          selectedComplaint.work_order_status === "Declined") && (
                          <button
                            type="button"
                            onClick={openAssignModal}
                            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-blue/45 bg-aqua-blue/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-blue hover:bg-aqua-blue/25"
                          >
                            <HardHat className="h-3.5 w-3.5" />
                            {selectedComplaint.work_order_status === "Declined"
                              ? "Reassign Engineer"
                              : "Assign Engineer"}
                          </button>
                        )}
                      </div>

                      {saveNotice && (
                        <p className="flex items-center gap-1.5 text-[11px] text-aqua-emerald">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{saveNotice}</span>
                        </p>
                      )}
                    </div>
                  </div>
                </Panel>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Add / Edit Engineer Modal */}
      {engModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={editingEngineer ? "Edit Engineer" : "Add Engineer"}
        >
          <div className="w-full max-w-md rounded-xl border border-aqua-line bg-aqua-panel p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-aqua-line/80 pb-3">
              <h2 className="text-base font-bold text-aqua-ink">
                {editingEngineer
                  ? `Edit Engineer (${editingEngineer.engineer_id})`
                  : "Register New Engineer"}
              </h2>
              <button
                type="button"
                onClick={() => setEngModalOpen(false)}
                className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted hover:text-aqua-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveEngineer(e)}
              className="mt-4 space-y-3 text-xs"
            >
              {!editingEngineer && (
                <div>
                  <label className="mb-1 block font-semibold text-aqua-cyan">
                    Suggested Field Engineer Profiles (Optional Quick-Fill)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const presets: Record<
                        string,
                        {
                          name: string;
                          contact: string;
                          spec: EngineerSpecialisation;
                          zone: string;
                        }
                      > = {
                        radhika: {
                          name: "radhika",
                          contact: "9845000001",
                          spec: "Pipeline Repair",
                          zone: "Central Zone",
                        },
                        santhoshini: {
                          name: "santhoshini",
                          contact: "9845000002",
                          spec: "Valve Operations",
                          zone: "North Zone",
                        },
                        arjun: {
                          name: "arjun",
                          contact: "9845000003",
                          spec: "Leakage Inspection",
                          zone: "South Zone",
                        },
                      };
                      const chosen = presets[e.target.value];
                      if (chosen) {
                        setEngName(chosen.name);
                        setEngContact(chosen.contact);
                        setEngSpec(chosen.spec);
                        setEngZone(chosen.zone);
                        setEngAvail("Available");
                        setEngPassword("aquapilot-eng");
                      }
                    }}
                    className="h-9 w-full rounded-md border border-aqua-cyan/40 bg-aqua-deep px-3 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  >
                    <option value="">-- Choose a suggested engineer profile --</option>
                    <option value="radhika">radhika — Pipeline Repair (Central Zone)</option>
                    <option value="santhoshini">santhoshini — Valve Operations (North Zone)</option>
                    <option value="arjun">arjun — Leakage Inspection (South Zone)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={engName}
                  onChange={(e) => setEngName(e.target.value)}
                  placeholder="e.g. radhika, santhoshini, or arjun"
                  className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Contact Number *
                </label>
                <input
                  type="tel"
                  value={engContact}
                  onChange={(e) => setEngContact(e.target.value)}
                  placeholder="e.g. 9845011223"
                  className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Specialisation *
                </label>
                <select
                  value={engSpec}
                  onChange={(e) =>
                    setEngSpec(e.target.value as EngineerSpecialisation)
                  }
                  className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                >
                  {SPECIALISATIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    Working Zone *
                  </label>
                  <input
                    type="text"
                    value={engZone}
                    onChange={(e) => setEngZone(e.target.value)}
                    placeholder="e.g. Central Zone"
                    className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    Availability
                  </label>
                  <select
                    value={engAvail}
                    onChange={(e) =>
                      setEngAvail(e.target.value as EngineerAvailability)
                    }
                    className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  >
                    {AVAILABILITIES.map((av) => (
                      <option key={av} value={av}>
                        {av}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!editingEngineer && (
                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    Portal Password (Optional)
                  </label>
                  <input
                    type="password"
                    value={engPassword}
                    onChange={(e) => setEngPassword(e.target.value)}
                    placeholder="Defaults to aquapilot-eng if left blank"
                    className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  />
                </div>
              )}

              {engError && (
                <p className="rounded border border-aqua-critical/45 bg-aqua-critical/10 p-2 text-aqua-critical">
                  {engError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-aqua-line/70 pt-3">
                <button
                  type="button"
                  onClick={() => setEngModalOpen(false)}
                  className="rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted hover:text-aqua-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={engSaving}
                  className="rounded-md border border-aqua-cyan/45 bg-aqua-cyan/20 px-4 py-1.5 font-semibold text-aqua-cyan hover:bg-aqua-cyan/30 disabled:opacity-50"
                >
                  {engSaving ? "Saving..." : editingEngineer ? "Save Changes" : "Register Engineer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Engineer & Create Work Order Modal */}
      {assignModalOpen && selectedComplaint && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Assign Engineer and Create Work Order"
        >
          <div className="w-full max-w-lg rounded-xl border border-aqua-line bg-aqua-panel p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-aqua-line/80 pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-aqua-cyan">
                  Work Order Assignment
                </p>
                <h2 className="mt-1 text-base font-bold text-aqua-ink">
                  Assign Engineer — {selectedComplaint.tracking_id}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAssignModalOpen(false)}
                className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted hover:text-aqua-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeEngineers.length === 0 ? (
              <div className="mt-4 space-y-4 text-xs">
                <div className="rounded-md border border-aqua-amber/40 bg-aqua-amber/10 p-3 text-aqua-amber">
                  No active engineers are registered in the database yet. Add an
                  engineer under <strong>Engineer Management</strong> before
                  creating a work order.
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignModalOpen(false)}
                    className="rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAssignModalOpen(false);
                      setActiveTab("engineers");
                      openAddEngineer();
                    }}
                    className="rounded-md border border-aqua-cyan/45 bg-aqua-cyan/20 px-3 py-1.5 font-semibold text-aqua-cyan"
                  >
                    Register an Engineer
                  </button>
                </div>
              </div>
            ) : assignConfirmStep ? (
              <div className="mt-4 space-y-4 text-xs">
                <div className="rounded-lg border border-aqua-cyan/35 bg-aqua-deep/80 p-3.5 space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-aqua-cyan">
                    Final Assignment Confirmation
                  </p>
                  <p>
                    <span className="text-aqua-muted">Complaint:</span>{" "}
                    <strong className="font-mono text-aqua-ink">
                      {selectedComplaint.tracking_id}
                    </strong>{" "}
                    ({selectedComplaint.issue_type})
                  </p>
                  <p>
                    <span className="text-aqua-muted">Engineer:</span>{" "}
                    <strong className="text-aqua-ink">
                      {selectedAssignEng?.full_name}
                    </strong>{" "}
                    · {selectedAssignEng?.specialisation} ({selectedAssignEng?.working_zone})
                  </p>
                  <p>
                    <span className="text-aqua-muted">Priority & Deadline:</span>{" "}
                    <strong className="text-aqua-amber">{assignPriority}</strong> ·{" "}
                    <span className="font-mono">{assignDeadline}</span>
                  </p>
                  <p>
                    <span className="text-aqua-muted">Instructions:</span>{" "}
                    <span className="text-aqua-ink">{assignInstructions}</span>
                  </p>
                  <p className="text-[11px] text-aqua-muted">
                    Initial work order status will be set to{" "}
                    <strong className="text-aqua-ink">Pending Acceptance</strong>.
                  </p>
                </div>

                {assignError && (
                  <p className="rounded border border-aqua-critical/45 bg-aqua-critical/10 p-2 text-aqua-critical">
                    {assignError}
                  </p>
                )}

                <div className="flex justify-end gap-2 border-t border-aqua-line/70 pt-3">
                  <button
                    type="button"
                    disabled={assignSubmitting}
                    onClick={() => setAssignConfirmStep(false)}
                    className="rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted hover:text-aqua-ink"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={assignSubmitting}
                    onClick={() => void handleConfirmAssignment()}
                    className="rounded-md border border-aqua-emerald/45 bg-aqua-emerald/20 px-4 py-1.5 font-semibold text-aqua-emerald hover:bg-aqua-emerald/30 disabled:opacity-50"
                  >
                    {assignSubmitting ? "Assigning..." : "Confirm & Create Work Order"}
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleProceedAssignConfirm}
                className="mt-4 space-y-3 text-xs"
              >
                <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-2.5">
                  <span className="text-aqua-muted">Complaint:</span>{" "}
                  <strong className="text-aqua-ink">
                    {selectedComplaint.issue_type}
                  </strong>{" "}
                  at {selectedComplaint.location_text}
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    Select Engineer *
                  </label>
                  <select
                    value={assignEngineerId}
                    onChange={(e) => setAssignEngineerId(e.target.value)}
                    className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                  >
                    {activeEngineers.map((eng) => (
                      <option key={eng.engineer_id} value={eng.engineer_id}>
                        {eng.full_name} — {eng.specialisation} · {eng.working_zone} ·{" "}
                        {eng.availability} (Workload: {eng.active_workload})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedAssignEng && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-aqua-line/80 bg-aqua-deep/40 px-3 py-2">
                    <span>
                      Zone: <strong>{selectedAssignEng.working_zone}</strong> ·
                      Workload:{" "}
                      <strong className="font-mono">
                        {selectedAssignEng.active_workload}
                      </strong>
                    </span>
                    <StatusPill tone={AVAIL_TONE[selectedAssignEng.availability]}>
                      {selectedAssignEng.availability}
                    </StatusPill>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block font-semibold text-aqua-ink">
                      Priority *
                    </label>
                    <select
                      value={assignPriority}
                      onChange={(e) =>
                        setAssignPriority(e.target.value as ComplaintPriority)
                      }
                      className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                    >
                      {PRIORITY_OPTIONS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-aqua-ink">
                      Target Deadline *
                    </label>
                    <input
                      type="datetime-local"
                      value={assignDeadline}
                      onChange={(e) => setAssignDeadline(e.target.value)}
                      className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    Assignment Instructions *
                  </label>
                  <select
                    aria-label="Quick Instruction Template"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) setAssignInstructions(e.target.value);
                    }}
                    className="mb-2 h-8 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 text-[11px] text-aqua-cyan focus:border-aqua-cyan focus:outline-none"
                  >
                    <option value="">-- Optional: auto-fill quick field instructions --</option>
                    <option value="Inspect reported leak location, check adjacent valves, and upload before/inspection photos.">
                      Standard Leak Inspection & Photo Evidence
                    </option>
                    <option value="Urgent burst response: inspect trunk pipe, verify hospital/school pressure, and submit findings.">
                      Urgent Pipe Burst Assessment
                    </option>
                    <option value="Verify low supply pressure at zone junction, inspect isolation valves, and log findings.">
                      Low Supply Pressure Check
                    </option>
                  </select>
                  <textarea
                    rows={3}
                    value={assignInstructions}
                    onChange={(e) => setAssignInstructions(e.target.value)}
                    placeholder="Inspect reported location, verify visible leak/pressure, and log field findings..."
                    className="w-full rounded-md border border-aqua-line bg-aqua-deep p-2.5 text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
                  />
                </div>

                {assignError && (
                  <p className="rounded border border-aqua-critical/45 bg-aqua-critical/10 p-2 text-aqua-critical">
                    {assignError}
                  </p>
                )}

                <div className="flex justify-end gap-2 border-t border-aqua-line/70 pt-3">
                  <button
                    type="button"
                    onClick={() => setAssignModalOpen(false)}
                    className="rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted hover:text-aqua-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-md border border-aqua-cyan/45 bg-aqua-cyan/20 px-4 py-1.5 font-semibold text-aqua-cyan hover:bg-aqua-cyan/30"
                  >
                    Review & Confirm
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Work Order Details Modal */}
      {viewingWorkOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Work Order Details"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-aqua-line bg-aqua-panel p-5 shadow-2xl text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-aqua-line/80 pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-aqua-cyan">
                  Work Order Record (Read-Only Field Telemetry)
                </p>
                <h2 className="mt-1 font-mono text-base font-bold text-aqua-ink">
                  {viewingWorkOrder.work_order_id}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setViewingWorkOrder(null)}
                className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted hover:text-aqua-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-3 divide-y divide-aqua-line/60">
              <div className="flex justify-between py-2">
                <dt className="text-aqua-muted">Status</dt>
                <dd>
                  <StatusPill tone={WORK_ORDER_STATUS_TONE[viewingWorkOrder.status]} dot>
                    {viewingWorkOrder.status}
                  </StatusPill>
                </dd>
              </div>
              {viewingWorkOrder.accepted_at_utc && (
                <div className="flex justify-between py-2">
                  <dt className="text-aqua-muted">Accepted At</dt>
                  <dd className="font-mono text-aqua-emerald">
                    {new Date(viewingWorkOrder.accepted_at_utc).toLocaleString()}
                  </dd>
                </div>
              )}
              {viewingWorkOrder.declined_at_utc && (
                <div className="flex justify-between py-2">
                  <dt className="text-aqua-muted">Declined At</dt>
                  <dd className="font-mono text-aqua-critical">
                    {new Date(viewingWorkOrder.declined_at_utc).toLocaleString()}
                  </dd>
                </div>
              )}
              {viewingWorkOrder.decline_reason && (
                <div className="flex justify-between gap-2 py-2">
                  <dt className="text-aqua-muted">Decline Reason</dt>
                  <dd className="text-right font-semibold text-aqua-critical">
                    {viewingWorkOrder.decline_reason}
                    {viewingWorkOrder.decline_explanation
                      ? ` — ${viewingWorkOrder.decline_explanation}`
                      : ""}
                  </dd>
                </div>
              )}
              <div className="flex justify-between py-2">
                <dt className="text-aqua-muted">Linked Complaint</dt>
                <dd className="font-mono font-bold text-aqua-cyan">
                  {viewingWorkOrder.complaint_tracking_id}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-aqua-muted">Assigned Engineer</dt>
                <dd className="font-semibold text-aqua-ink">
                  {viewingWorkOrder.engineer_name} ({viewingWorkOrder.engineer_id})
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-aqua-muted">Specialisation / Zone</dt>
                <dd className="text-aqua-ink">
                  {viewingWorkOrder.engineer_specialisation} ·{" "}
                  {viewingWorkOrder.engineer_zone}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-aqua-muted">Priority</dt>
                <dd>
                  <StatusPill tone={PRIORITY_TONE[viewingWorkOrder.priority]}>
                    {viewingWorkOrder.priority}
                  </StatusPill>
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-aqua-muted">Deadline</dt>
                <dd className="font-mono text-aqua-ink">
                  {viewingWorkOrder.deadline_utc}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-aqua-muted">Assigned At</dt>
                <dd className="font-mono text-aqua-ink">
                  {new Date(viewingWorkOrder.assigned_at_utc).toLocaleString()}
                </dd>
              </div>
            </dl>

            <div className="mt-3 rounded-md border border-aqua-line bg-aqua-deep/70 p-3">
              <p className="font-mono text-[10px] uppercase text-aqua-muted">
                Assignment Instructions
              </p>
              <p className="mt-1 leading-relaxed text-aqua-ink">
                {viewingWorkOrder.instructions}
              </p>
            </div>

            <div className="mt-3">
              <WorkOrderFieldSummary
                workOrder={viewingWorkOrder}
                fetchPhotoUrl={(photoId) =>
                  authorityApi.fetchWorkOrderFieldPhotoUrl(
                    session.token,
                    viewingWorkOrder.work_order_id,
                    photoId,
                  )
                }
              />
            </div>

            {(viewingWorkOrder.status === "Findings Submitted" ||
              viewingWorkOrder.status === "Awaiting Repair Approval") &&
              viewingWorkOrder.repair_authorisation_status !== "Granted" && (
                <div className="mt-4 flex justify-end border-t border-aqua-line/70 pt-3">
                  <button
                    type="button"
                    disabled={authorisingRepair}
                    onClick={() =>
                      void handleAuthoriseRepair(viewingWorkOrder.work_order_id)
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-aqua-emerald/50 bg-aqua-emerald/20 px-4 py-2 font-mono text-xs font-semibold text-aqua-emerald hover:bg-aqua-emerald/30 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {authorisingRepair
                      ? "Authorising..."
                      : "Grant Repair Authorisation"}
                  </button>
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
