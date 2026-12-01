import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Lock,
  Navigation,
  Send,
  ShieldCheck,
  Upload,
  Wrench,
  X,
} from "lucide-react";
import StatusPill from "@/components/aqua/StatusPill";
import WorkOrderFieldSummary from "@/components/workorders/WorkOrderFieldSummary";
import type { WorkOrderRecord } from "@/services/authorityApi";
import {
  engineerApi,
  type BlockerReason,
  type IdentifiedIssueType,
  type PhotoCategory,
} from "@/services/engineerApi";

const IDENTIFIED_ISSUES: IdentifiedIssueType[] = [
  "Confirmed pipeline leakage",
  "Suspected pipeline leakage",
  "Valve-related issue",
  "Drainage or overflow issue",
  "No issue found",
  "Other",
];

const BLOCKER_REASONS: BlockerReason[] = [
  "Required equipment unavailable",
  "Valve cannot be located",
  "Site inaccessible",
  "Additional team required",
  "Incorrect suspected pipeline",
  "Other",
];

interface FieldWorkflowPanelProps {
  token: string;
  workOrder: WorkOrderRecord;
  busy: boolean;
  setBusy: (val: boolean) => void;
  onUpdated: (updated: WorkOrderRecord, notice: string) => Promise<void> | void;
  onError: (msg: string) => void;
  onUnauthorized: () => void;
}

export default function FieldWorkflowPanel({
  token,
  workOrder,
  busy,
  setBusy,
  onUpdated,
  onError,
  onUnauthorized,
}: FieldWorkflowPanelProps) {
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [arrivalLat, setArrivalLat] = useState<number | undefined>(
    workOrder.arrival_latitude ?? undefined,
  );
  const [arrivalLng, setArrivalLng] = useState<number | undefined>(
    workOrder.arrival_longitude ?? undefined,
  );

  const [observations, setObservations] = useState(
    workOrder.inspection_observations ?? "",
  );
  const [identifiedIssue, setIdentifiedIssue] = useState<IdentifiedIssueType>(
    workOrder.identified_issue ?? "Suspected pipeline leakage",
  );

  const [repairDescription, setRepairDescription] = useState(
    workOrder.repair_description ?? "",
  );
  const [materialsUsed, setMaterialsUsed] = useState(
    workOrder.materials_used ?? "",
  );

  const [blockerModalOpen, setBlockerModalOpen] = useState(false);
  const [blockerReason, setBlockerReason] = useState<BlockerReason>(
    "Required equipment unavailable",
  );
  const [blockerNote, setBlockerNote] = useState("");
  const [blockerPhoto, setBlockerPhoto] = useState<File | null>(null);

  useEffect(() => {
    setArrivalLat(workOrder.arrival_latitude ?? undefined);
    setArrivalLng(workOrder.arrival_longitude ?? undefined);
    setObservations(workOrder.inspection_observations ?? "");
    setIdentifiedIssue(workOrder.identified_issue ?? "Suspected pipeline leakage");
    setRepairDescription(workOrder.repair_description ?? "");
    setMaterialsUsed(workOrder.materials_used ?? "");
    setGpsStatus(null);
  }, [workOrder.work_order_id]);

  const runAction = async (fn: () => Promise<WorkOrderRecord>, notice: string) => {
    if (busy) return;
    setBusy(true);
    onError("");
    try {
      const updated = await fn();
      await onUpdated(updated, notice);
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        onUnauthorized();
        return;
      }
      onError(err instanceof Error ? err.message : "Field action failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCaptureGps = () => {
    if (!("geolocation" in navigator)) {
      setGpsStatus("Browser GPS unavailable; you may mark arrival without GPS.");
      return;
    }
    setGpsStatus("Requesting single GPS reading...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setArrivalLat(pos.coords.latitude);
        setArrivalLng(pos.coords.longitude);
        setGpsStatus(
          `Captured GPS: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
        );
      },
      () => {
        setGpsStatus(
          "Location permission denied or unavailable; you can still mark arrival.",
        );
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleUploadPhoto = async (
    category: PhotoCategory,
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    setBusy(true);
    onError("");
    try {
      await engineerApi.uploadFieldPhoto(
        token,
        workOrder.work_order_id,
        category,
        file,
      );
      const refreshed = await engineerApi.getDashboard(token);
      const nextWo =
        refreshed.work_orders.find(
          (w) => w.work_order_id === workOrder.work_order_id,
        ) ?? workOrder;
      await onUpdated(nextWo, "Field photograph uploaded and linked.");
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        onUnauthorized();
        return;
      }
      onError(err instanceof Error ? err.message : "Photo upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRaiseBlocker = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    onError("");
    try {
      await engineerApi.raiseBlocker(token, workOrder.work_order_id, {
        reason: blockerReason,
        note: blockerNote,
        photo: blockerPhoto,
      });
      setBlockerModalOpen(false);
      setBlockerNote("");
      setBlockerPhoto(null);
      const refreshed = await engineerApi.getDashboard(token);
      const nextWo =
        refreshed.work_orders.find(
          (w) => w.work_order_id === workOrder.work_order_id,
        ) ?? workOrder;
      await onUpdated(
        nextWo,
        `Blocker (${blockerReason}) logged and municipal authority notified.`,
      );
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        onUnauthorized();
        return;
      }
      onError(err instanceof Error ? err.message : "Failed to raise blocker.");
    } finally {
      setBusy(false);
    }
  };

  const fetchFieldPhotoUrl = useCallback(
    (photoId: string) =>
      engineerApi.fetchFieldPhotoObjectUrl(
        token,
        workOrder.work_order_id,
        photoId,
      ),
    [token, workOrder.work_order_id],
  );

  const st = workOrder.status;
  const isFinalised =
    st === "Resolved" ||
    st === "Completed" ||
    st === "Declined" ||
    st === "Cancelled";
  const canArrive = st === "Accepted" || st === "En Route";
  const canInspect = st === "Arrived at Site" || st === "Inspection in Progress";
  const isRepairGranted = workOrder.repair_authorisation_status === "Granted";
  const canRepair =
    (st === "Awaiting Repair Approval" && isRepairGranted) ||
    st === "Repair in Progress" ||
    st === "Rework Requested";

  return (
    <div className="space-y-4 border-t border-aqua-line/80 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-aqua-cyan">
            Step-by-Step Field Workflow (Checkpoints 1–7)
          </p>
          <p className="text-[11px] text-aqua-muted">
            Current stage: <strong className="text-aqua-ink">{st}</strong>
          </p>
        </div>

        {!isFinalised && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setBlockerModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-critical/50 bg-aqua-critical/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-critical hover:bg-aqua-critical/25 disabled:opacity-50"
          >
            <AlertOctagon className="h-3.5 w-3.5" />
            Raise Blocker
          </button>
        )}
      </div>

      {/* Checkpoint 1: Travel & Site Arrival */}
      {canArrive && (
        <div className="rounded-lg border border-aqua-cyan/35 bg-aqua-deep/80 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-aqua-ink">
              <Navigation className="h-4 w-4 text-aqua-cyan" />
              Checkpoint 1: Travel & Site Arrival
            </span>
            <StatusPill tone="info">Step 1</StatusPill>
          </div>

          <div className="flex flex-wrap gap-2">
            {st === "Accepted" && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () => engineerApi.markEnRoute(token, workOrder.work_order_id),
                    `Work Order ${workOrder.work_order_id} marked En Route.`,
                  )
                }
                className="rounded-md border border-aqua-blue/50 bg-aqua-blue/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-blue hover:bg-aqua-blue/25 disabled:opacity-50"
              >
                Start Travel (En Route)
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleCaptureGps}
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-2 font-mono text-[11px] text-aqua-ink hover:border-aqua-cyan/50"
            >
              <Compass className="h-3.5 w-3.5 text-aqua-cyan" />
              Capture Site GPS (Optional)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  () =>
                    engineerApi.markArrived(token, workOrder.work_order_id, {
                      latitude: arrivalLat,
                      longitude: arrivalLng,
                    }),
                  `Site arrival recorded for ${workOrder.work_order_id}.`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-emerald/50 bg-aqua-emerald/15 px-3.5 py-2 font-mono text-[11px] font-semibold text-aqua-emerald hover:bg-aqua-emerald/25 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark Arrived at Site
            </button>
          </div>

          {gpsStatus && (
            <p className="font-mono text-[10.5px] text-aqua-cyan">{gpsStatus}</p>
          )}
        </div>
      )}

      {/* Checkpoints 2, 3, 4: Site Inspection, Issue Identification & Submit Findings */}
      {canInspect && (
        <div className="rounded-lg border border-aqua-cyan/35 bg-aqua-deep/80 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-aqua-ink">
              <ClipboardCheck className="h-4 w-4 text-aqua-cyan" />
              Checkpoints 2–4: Inspection, Issue Identification & Findings
            </span>
            <StatusPill tone="info">Steps 2–4</StatusPill>
          </div>

          {/* Checkpoint 2: Upload Inspection Photo */}
          <div>
            <label className="mb-1 block font-semibold text-aqua-ink">
              Checkpoint 2: Inspection Photographs
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-2 font-mono text-[11px] text-aqua-cyan hover:border-aqua-cyan/50">
              <Camera className="h-3.5 w-3.5" />
              Upload Inspection Photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => void handleUploadPhoto("inspection", e)}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-aqua-ink">
              Inspection Observations *
            </label>
            <textarea
              rows={3}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Record field observations, surface leakage signs, chamber condition, pressure indicators..."
              className="w-full rounded-md border border-aqua-line bg-aqua-panel p-2.5 text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
            />
          </div>

          {/* Checkpoint 3: Identify Issue */}
          <div>
            <label className="mb-1 block font-semibold text-aqua-ink">
              Checkpoint 3: Identify the Issue *
            </label>
            <select
              value={identifiedIssue}
              onChange={(e) =>
                setIdentifiedIssue(e.target.value as IdentifiedIssueType)
              }
              className="h-9 w-full rounded-md border border-aqua-line bg-aqua-panel px-2.5 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              {IDENTIFIED_ISSUES.map((issue) => (
                <option key={issue} value={issue}>
                  {issue}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10.5px] text-aqua-muted">
              Note: Suspected pipeline leakage is recorded conservatively and never automatically escalated to a confirmed pipe burst.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  () =>
                    engineerApi.saveInspection(token, workOrder.work_order_id, {
                      observations,
                      identified_issue: identifiedIssue,
                    }),
                  "Inspection details saved.",
                )
              }
              className="rounded-md border border-aqua-line bg-aqua-panel px-3 py-2 font-mono text-[11px] font-semibold text-aqua-ink hover:border-aqua-cyan/50 disabled:opacity-50"
            >
              Save Inspection Details
            </button>

            <button
              type="button"
              disabled={busy || !observations.trim()}
              onClick={() =>
                void runAction(
                  () =>
                    engineerApi.submitFindings(token, workOrder.work_order_id, {
                      observations,
                      identified_issue: identifiedIssue,
                    }),
                  `Inspection findings submitted for ${workOrder.work_order_id}. Authority notified.`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-emerald/50 bg-aqua-emerald/15 px-3.5 py-2 font-mono text-[11px] font-semibold text-aqua-emerald hover:bg-aqua-emerald/25 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Checkpoint 4: Submit Findings
            </button>
          </div>
        </div>
      )}

      {/* Checkpoint 5: Repair Authorisation Gate */}
      {(st === "Findings Submitted" || st === "Awaiting Repair Approval") && (
        <div className="rounded-lg border border-aqua-amber/40 bg-aqua-deep/80 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-aqua-ink">
              {isRepairGranted ? (
                <ShieldCheck className="h-4 w-4 text-aqua-emerald" />
              ) : (
                <Lock className="h-4 w-4 text-aqua-amber" />
              )}
              Checkpoint 5: Repair / Valve-Isolation Authorisation
            </span>
            <StatusPill tone={isRepairGranted ? "emerald" : "warning"}>
              {workOrder.repair_authorisation_status ?? "Pending"}
            </StatusPill>
          </div>

          {st === "Findings Submitted" && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  () =>
                    engineerApi.requestRepairAuthorisation(
                      token,
                      workOrder.work_order_id,
                    ),
                  "Moved to Awaiting Repair Approval.",
                )
              }
              className="rounded-md border border-aqua-amber/50 bg-aqua-amber/15 px-3.5 py-2 font-mono text-[11px] font-semibold text-aqua-amber hover:bg-aqua-amber/25 disabled:opacity-50"
            >
              Proceed to Repair Authorisation Gate
            </button>
          )}

          {!isRepairGranted && (
            <p className="rounded border border-aqua-amber/35 bg-aqua-amber/10 p-2.5 text-[11px] text-aqua-amber">
              Repair and valve-isolation execution is locked while authorisation is{" "}
              <strong>Pending</strong>. Refresh once authority approval is granted.
            </p>
          )}
        </div>
      )}

      {/* Checkpoints 6 & 7: Repair Execution, Rework Resumption & Submission */}
      {(st === "Awaiting Repair Approval" ||
        st === "Repair in Progress" ||
        st === "Rework Requested") && (
        <div
          className={`rounded-lg border p-3.5 space-y-3 ${
            st === "Rework Requested"
              ? "border-aqua-critical/50 bg-aqua-critical/10"
              : isRepairGranted
                ? "border-aqua-cyan/35 bg-aqua-deep/80"
                : "border-aqua-line/60 bg-aqua-deep/40 opacity-65"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-aqua-ink">
              <Wrench className="h-4 w-4 text-aqua-cyan" />
              {st === "Rework Requested"
                ? "Rework Required by Authority"
                : "Checkpoints 6–7: Repair Execution & Submission"}
            </span>
            <StatusPill
              tone={
                st === "Rework Requested"
                  ? "critical"
                  : canRepair
                    ? "blue"
                    : "neutral"
              }
            >
              {st === "Rework Requested"
                ? "Rework Requested"
                : isRepairGranted
                  ? "Unlocked"
                  : "Locked (Pending Approval)"}
            </StatusPill>
          </div>

          {st === "Rework Requested" && (
            <div className="space-y-2.5">
              {workOrder.rework_reason && (
                <p className="rounded border border-aqua-critical/35 bg-aqua-deep/80 p-2.5 text-xs text-aqua-ink">
                  <strong className="text-aqua-critical">Authority Feedback: </strong>
                  {workOrder.rework_reason}
                </p>
              )}
              <button
                type="button"
                disabled={busy || !isRepairGranted}
                onClick={() =>
                  void runAction(
                    () => engineerApi.startRepair(token, workOrder.work_order_id),
                    `Resumed repair execution for rework on ${workOrder.work_order_id}.`,
                  )
                }
                className="rounded-md border border-aqua-critical/50 bg-aqua-critical/20 px-3.5 py-2 font-mono text-[11px] font-semibold text-aqua-critical hover:bg-aqua-critical/30 disabled:opacity-50"
              >
                Resume Repair & Upload Updated Evidence
              </button>
            </div>
          )}

          {st === "Awaiting Repair Approval" && (
            <button
              type="button"
              disabled={busy || !isRepairGranted}
              onClick={() =>
                void runAction(
                  () => engineerApi.startRepair(token, workOrder.work_order_id),
                  `Repair started on ${workOrder.work_order_id}.`,
                )
              }
              className="rounded-md border border-aqua-blue/50 bg-aqua-blue/15 px-3.5 py-2 font-mono text-[11px] font-semibold text-aqua-blue hover:bg-aqua-blue/25 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Start Repair Execution
            </button>
          )}

          {st === "Repair in Progress" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-2 font-mono text-[11px] text-aqua-cyan hover:border-aqua-cyan/50">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Before-Repair Photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => void handleUploadPhoto("repair_before", e)}
                    className="hidden"
                  />
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-2 font-mono text-[11px] text-aqua-emerald hover:border-aqua-emerald/50">
                  <Upload className="h-3.5 w-3.5" />
                  Upload After-Repair Photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => void handleUploadPhoto("repair_after", e)}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Repair Work Performed *
                </label>
                <textarea
                  rows={3}
                  value={repairDescription}
                  onChange={(e) => setRepairDescription(e.target.value)}
                  placeholder="Describe clamps/joints installed, flushing, pressure checks..."
                  className="w-full rounded-md border border-aqua-line bg-aqua-panel p-2.5 text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Materials Used (Optional)
                </label>
                <input
                  type="text"
                  value={materialsUsed}
                  onChange={(e) => setMaterialsUsed(e.target.value)}
                  placeholder="e.g., 110mm SS repair clamp, EPDM gasket"
                  className="h-9 w-full rounded-md border border-aqua-line bg-aqua-panel px-3 text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={busy || !repairDescription.trim()}
                onClick={() =>
                  void runAction(
                    () =>
                      engineerApi.submitRepair(token, workOrder.work_order_id, {
                        repair_description: repairDescription,
                        materials_used: materialsUsed,
                      }),
                    `Repair completion submitted for ${workOrder.work_order_id}. Authority notified.`,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-aqua-emerald/50 bg-aqua-emerald/15 px-3.5 py-2 font-mono text-[11px] font-semibold text-aqua-emerald hover:bg-aqua-emerald/25 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Checkpoint 7: Submit Repair Details
              </button>
            </div>
          )}
        </div>
      )}

      {st === "Repair Submitted" && (
        <div className="rounded-lg border border-aqua-emerald/45 bg-aqua-emerald/10 p-3.5 space-y-2.5">
          <p className="font-semibold text-aqua-emerald">
            Repair Submitted — Ready for Authority Verification Queue
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAction(
                () =>
                  engineerApi.markAwaitingVerification(
                    token,
                    workOrder.work_order_id,
                  ),
                `${workOrder.work_order_id} handed over to Awaiting Verification.`,
              )
            }
            className="rounded-md border border-aqua-emerald/50 bg-aqua-emerald/20 px-3.5 py-2 font-mono text-[11px] font-semibold text-aqua-emerald hover:bg-aqua-emerald/30 disabled:opacity-50"
          >
            Move to Awaiting Verification
          </button>
        </div>
      )}

      {/* Read-only summary of recorded checkpoints, photos, and blockers */}
      <WorkOrderFieldSummary
        workOrder={workOrder}
        fetchPhotoUrl={fetchFieldPhotoUrl}
      />

      {/* Raise Blocker Modal */}
      {blockerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Raise Field Blocker"
        >
          <div className="w-full max-w-md rounded-xl border border-aqua-line bg-aqua-panel p-5 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-aqua-line/80 pb-3">
              <h2 className="text-base font-bold text-aqua-critical">
                Raise Blocker — {workOrder.work_order_id}
              </h2>
              <button
                type="button"
                onClick={() => setBlockerModalOpen(false)}
                className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleRaiseBlocker(e)}
              className="mt-4 space-y-3"
            >
              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Blocker Reason *
                </label>
                <select
                  value={blockerReason}
                  onChange={(e) =>
                    setBlockerReason(e.target.value as BlockerReason)
                  }
                  className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                >
                  {BLOCKER_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Field Explanation Note (Optional)
                </label>
                <textarea
                  rows={3}
                  value={blockerNote}
                  onChange={(e) => setBlockerNote(e.target.value)}
                  placeholder="Describe why work cannot continue or what support is needed..."
                  className="w-full rounded-md border border-aqua-line bg-aqua-deep p-2.5 text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-aqua-ink">
                  Blocker Photo (Optional)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) =>
                    setBlockerPhoto(e.target.files?.[0] ?? null)
                  }
                  className="block w-full text-[11px] text-aqua-muted file:mr-3 file:rounded file:border file:border-aqua-line file:bg-aqua-deep file:px-2.5 file:py-1 file:font-mono file:text-[11px] file:text-aqua-cyan"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-aqua-line/70 pt-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setBlockerModalOpen(false)}
                  className="rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-md border border-aqua-critical/50 bg-aqua-critical/20 px-4 py-1.5 font-semibold text-aqua-critical hover:bg-aqua-critical/30 disabled:opacity-50"
                >
                  {busy ? "Submitting..." : "Submit Blocker"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
