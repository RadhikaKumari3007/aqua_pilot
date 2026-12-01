import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  HardHat,
  MapPin,
  RotateCcw,
} from "lucide-react";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import WorkOrderFieldSummary, {
  WORK_ORDER_STATUS_TONE,
} from "@/components/workorders/WorkOrderFieldSummary";
import { EmptyState } from "@/components/ui/StateViews";
import {
  authorityApi,
  type WorkOrderRecord,
} from "@/services/authorityApi";
import { complaintsApi } from "@/services/complaintsApi";

interface VerificationPanelProps {
  token: string;
  workOrders: WorkOrderRecord[];
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onUnauthorized: () => void;
}

const VERIFICATION_STATUSES = new Set([
  "Repair Submitted",
  "Awaiting Verification",
  "Rework Requested",
  "Resolved",
  "Completed",
]);

export default function VerificationPanel({
  token,
  workOrders,
  onRefresh,
  onNotice,
  onError,
  onUnauthorized,
}: VerificationPanelProps) {
  const verifiableOrders = workOrders.filter((w) =>
    VERIFICATION_STATUSES.has(w.status),
  );

  const [selectedWoId, setSelectedWoId] = useState<string | null>(
    verifiableOrders[0]?.work_order_id ?? null,
  );
  const [approvalNote, setApprovalNote] = useState("");
  const [reworkReason, setReworkReason] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [confirmApproveOpen, setConfirmApproveOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (verifiableOrders.length === 0) {
      setSelectedWoId(null);
      return;
    }
    setSelectedWoId((prev) =>
      prev && verifiableOrders.some((w) => w.work_order_id === prev)
        ? prev
        : verifiableOrders[0].work_order_id,
    );
  }, [workOrders]);

  const selectedWo =
    verifiableOrders.find((w) => w.work_order_id === selectedWoId) ?? null;

  useEffect(() => {
    if (selectedWo) {
      setReviewNote(selectedWo.verification_review_note ?? "");
      setReworkReason("");
      setApprovalNote("");
      setConfirmApproveOpen(false);
    }
  }, [selectedWo?.work_order_id]);

  if (verifiableOrders.length === 0) {
    return (
      <EmptyState
        title="No Repairs Awaiting Verification Yet"
        description="Once a field engineer completes and submits a repair, it will appear here for inspection review, rework requests, or final closure."
      />
    );
  }

  const canVerify =
    selectedWo?.status === "Repair Submitted" ||
    selectedWo?.status === "Awaiting Verification";

  const handleAction = async (
    fn: () => Promise<WorkOrderRecord>,
    successMessage: string,
  ) => {
    if (busy) return;
    setBusy(true);
    onError("");
    try {
      await fn();
      await onRefresh();
      onNotice(successMessage);
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        onUnauthorized();
        return;
      }
      onError(err instanceof Error ? err.message : "Verification action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-12">
      {/* Submitted Repairs Queue */}
      <div className="space-y-3 xl:col-span-5">
        <Panel
          title="Submitted Repairs & Verification Queue"
          subtitle="Select a work order to review repair evidence, approve closure, or request rework"
          actions={<FileCheck2 className="h-4 w-4 text-aqua-cyan" />}
        >
          <div className="space-y-2.5">
            {verifiableOrders.map((wo) => {
              const active = wo.work_order_id === selectedWo?.work_order_id;
              return (
                <button
                  key={wo.work_order_id}
                  type="button"
                  onClick={() => setSelectedWoId(wo.work_order_id)}
                  className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                    active
                      ? "border-aqua-cyan bg-aqua-cyan/10"
                      : "border-aqua-line bg-aqua-deep/60 hover:border-aqua-cyan/40"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-aqua-cyan">
                        {wo.work_order_id}
                      </span>
                      <span className="font-mono text-[11px] text-aqua-muted">
                        ({wo.complaint_tracking_id})
                      </span>
                    </div>
                    <StatusPill tone={WORK_ORDER_STATUS_TONE[wo.status]} dot>
                      {wo.status}
                    </StatusPill>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-aqua-ink">
                    {wo.issue_type ?? "Water Network Issue"} ·{" "}
                    <span className="font-normal text-aqua-muted">
                      {wo.location_text}
                    </span>
                  </p>
                  <p className="mt-1 font-mono text-[10.5px] text-aqua-muted">
                    Engineer: {wo.engineer_name} ({wo.engineer_id})
                    {wo.repair_submitted_at_utc
                      ? ` · Submitted ${new Date(wo.repair_submitted_at_utc).toLocaleString()}`
                      : ""}
                  </p>
                </button>
              );
            })}
          </div>
        </Panel>
      </div>

      {/* Verification Inspection & Approval Actions */}
      <div className="xl:col-span-7">
        {selectedWo && (
          <Panel
            title={`Verification Review — ${selectedWo.work_order_id}`}
            subtitle={`Complaint ${selectedWo.complaint_tracking_id} · Assigned to ${selectedWo.engineer_name}`}
            actions={
              <StatusPill tone={WORK_ORDER_STATUS_TONE[selectedWo.status]} dot>
                {selectedWo.status}
              </StatusPill>
            }
          >
            <div className="space-y-4 text-xs">
              {/* Original Citizen Complaint & Assigned Engineer */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-aqua-line bg-aqua-deep/60 p-3 space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                    Original Citizen Complaint
                  </p>
                  <p className="font-semibold text-aqua-ink">
                    {selectedWo.issue_type}
                  </p>
                  <p className="inline-flex items-start gap-1 text-aqua-muted">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-aqua-cyan" />
                    <span>{selectedWo.location_text}</span>
                  </p>
                  {selectedWo.complaint_description && (
                    <p className="text-aqua-ink/90">
                      {selectedWo.complaint_description}
                    </p>
                  )}
                  {selectedWo.has_photo && (
                    <img
                      src={complaintsApi.photoUrl(selectedWo.complaint_tracking_id)}
                      alt={`Citizen upload for ${selectedWo.complaint_tracking_id}`}
                      className="mt-2 max-h-36 w-full rounded object-contain"
                    />
                  )}
                </div>

                <div className="rounded-lg border border-aqua-line bg-aqua-deep/60 p-3 space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                    Assigned Engineer & Timeline
                  </p>
                  <p className="inline-flex items-center gap-1.5 font-semibold text-aqua-ink">
                    <HardHat className="h-3.5 w-3.5 text-aqua-cyan" />
                    {selectedWo.engineer_name} ({selectedWo.engineer_id})
                  </p>
                  <p className="text-aqua-muted">
                    {selectedWo.engineer_specialisation} · {selectedWo.engineer_zone}
                  </p>
                  {selectedWo.repair_submitted_at_utc && (
                    <p className="font-mono text-[11px] text-aqua-emerald">
                      Repair Submitted:{" "}
                      {new Date(selectedWo.repair_submitted_at_utc).toLocaleString()}
                    </p>
                  )}
                  <p className="mt-1 rounded border border-aqua-line/70 bg-aqua-panel p-2 text-[11px] text-aqua-muted">
                    <strong className="text-aqua-ink">Instructions: </strong>
                    {selectedWo.instructions}
                  </p>
                </div>
              </div>

              {/* Complete Field Evidence (Checkpoints, Findings, Before/After Photos, Repair, Blockers) */}
              <WorkOrderFieldSummary
                workOrder={selectedWo}
                fetchPhotoUrl={(photoId) =>
                  authorityApi.fetchWorkOrderFieldPhotoUrl(
                    token,
                    selectedWo.work_order_id,
                    photoId,
                  )
                }
              />

              {/* Three Authority Approval Actions */}
              {canVerify ? (
                <div className="space-y-4 rounded-lg border border-aqua-cyan/35 bg-aqua-deep/75 p-4">
                  <p className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-aqua-cyan">
                    <ClipboardCheck className="h-4 w-4" />
                    Authority Verification Decision
                  </p>

                  {/* Action 1: Approve and Close */}
                  <div className="rounded-md border border-aqua-emerald/35 bg-aqua-emerald/5 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-aqua-emerald">
                        Approve and Close Work Order
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmApproveOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-aqua-emerald/50 bg-aqua-emerald/20 px-3.5 py-1.5 font-mono text-[11px] font-semibold text-aqua-emerald hover:bg-aqua-emerald/30 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve and Close
                      </button>
                    </div>

                    {confirmApproveOpen && (
                      <div className="space-y-2 border-t border-aqua-emerald/30 pt-2">
                        <input
                          type="text"
                          value={approvalNote}
                          onChange={(e) => setApprovalNote(e.target.value)}
                          placeholder="Optional verification closure note..."
                          className="h-8 w-full rounded border border-aqua-line bg-aqua-panel px-2.5 text-aqua-ink focus:border-aqua-emerald focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmApproveOpen(false)}
                            className="rounded border border-aqua-line bg-aqua-panel px-2.5 py-1 text-aqua-muted"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleAction(
                                () =>
                                  authorityApi.approveAndCloseWorkOrder(
                                    token,
                                    selectedWo.work_order_id,
                                    approvalNote,
                                  ),
                                `Work Order ${selectedWo.work_order_id} approved and complaint ${selectedWo.complaint_tracking_id} marked Resolved.`,
                              )
                            }
                            className="rounded border border-aqua-emerald/60 bg-aqua-emerald/25 px-3 py-1 font-semibold text-aqua-emerald hover:bg-aqua-emerald/35 disabled:opacity-50"
                          >
                            Confirm Final Closure
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Action 2: Request Rework */}
                  <div className="rounded-md border border-aqua-critical/35 bg-aqua-critical/5 p-3 space-y-2">
                    <label
                      htmlFor="rework-reason-input"
                      className="block font-semibold text-aqua-critical"
                    >
                      Request Rework (Notifies Assigned Engineer)
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="rework-reason-input"
                        type="text"
                        value={reworkReason}
                        onChange={(e) => setReworkReason(e.target.value)}
                        placeholder="Specify reason (e.g., trench compaction incomplete, clear photo needed)..."
                        className="h-9 flex-1 rounded border border-aqua-line bg-aqua-panel px-2.5 text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-critical focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy || !reworkReason.trim()}
                        onClick={() =>
                          void handleAction(
                            () =>
                              authorityApi.requestWorkOrderRework(
                                token,
                                selectedWo.work_order_id,
                                reworkReason,
                              ),
                            `Rework requested on ${selectedWo.work_order_id}. Assigned engineer notified.`,
                          )
                        }
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-aqua-critical/50 bg-aqua-critical/15 px-3.5 font-mono text-[11px] font-semibold text-aqua-critical hover:bg-aqua-critical/25 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Request Rework
                      </button>
                    </div>
                  </div>

                  {/* Action 3: Keep Under Review */}
                  <div className="rounded-md border border-aqua-amber/35 bg-aqua-amber/5 p-3 space-y-2">
                    <label
                      htmlFor="review-note-input"
                      className="block font-semibold text-aqua-amber"
                    >
                      Keep Under Review (Retain in Awaiting Verification)
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        id="review-note-input"
                        type="text"
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                        placeholder="Record internal verification note (kept private from citizens)..."
                        className="h-9 flex-1 rounded border border-aqua-line bg-aqua-panel px-2.5 text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-amber focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy || !reviewNote.trim()}
                        onClick={() =>
                          void handleAction(
                            () =>
                              authorityApi.keepWorkOrderUnderReview(
                                token,
                                selectedWo.work_order_id,
                                reviewNote,
                              ),
                            `Verification note saved for ${selectedWo.work_order_id}; retained under review.`,
                          )
                        }
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-aqua-amber/50 bg-aqua-amber/15 px-3.5 font-mono text-[11px] font-semibold text-aqua-amber hover:bg-aqua-amber/25 disabled:opacity-50"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Keep Under Review
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-md border border-aqua-line bg-aqua-deep/60 p-3 text-aqua-muted">
                  {selectedWo.status === "Resolved" ||
                  selectedWo.status === "Completed"
                    ? `Work order ${selectedWo.work_order_id} is closed (${selectedWo.status}). Duplicate closure actions are locked.`
                    : `Work order ${selectedWo.work_order_id} is currently '${selectedWo.status}'. Verification actions become available once the engineer submits the updated repair.`}
                </div>
              )}
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
