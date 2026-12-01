import { useEffect, useState } from "react";
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import StatusPill, { type PillTone } from "@/components/aqua/StatusPill";
import type {
  PhotoCategory,
  WorkOrderPhotoRecord,
  WorkOrderRecord,
  WorkOrderStatus,
} from "@/services/authorityApi";

export const WORK_ORDER_STATUS_TONE: Record<WorkOrderStatus, PillTone> = {
  "Pending Acceptance": "warning",
  Accepted: "healthy",
  Declined: "critical",
  "En Route": "blue",
  "Arrived at Site": "info",
  "Inspection in Progress": "info",
  "Findings Submitted": "warning",
  "Awaiting Repair Approval": "warning",
  "Repair in Progress": "blue",
  "Repair Submitted": "emerald",
  "Awaiting Verification": "emerald",
  "Rework Requested": "critical",
  Resolved: "healthy",
  Completed: "emerald",
  Cancelled: "neutral",
};

const PHOTO_CATEGORY_LABEL: Record<PhotoCategory, string> = {
  inspection: "Site Inspection",
  repair_before: "Before Repair",
  repair_after: "After Repair",
  blocker: "Blocker Evidence",
};

interface PhotoThumbProps {
  photo: WorkOrderPhotoRecord;
  fetchUrl: (photoId: string) => Promise<string | null>;
}

function PhotoThumb({ photo, fetchUrl }: PhotoThumbProps) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    fetchUrl(photo.photo_id)
      .then((url) => {
        if (!active) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        objUrl = url;
        setSrc(url);
      })
      .catch(() => {
        if (active) setSrc(null);
      });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [photo.photo_id, fetchUrl]);

  return (
    <div className="rounded-md border border-aqua-line bg-aqua-deep/80 p-2">
      <div className="mb-1 flex items-center justify-between gap-1 font-mono text-[10px] text-aqua-cyan">
        <span>{PHOTO_CATEGORY_LABEL[photo.category]}</span>
        <span className="text-aqua-muted">{photo.photo_id}</span>
      </div>
      {src ? (
        <img
          src={src}
          alt={`${PHOTO_CATEGORY_LABEL[photo.category]} (${photo.photo_id})`}
          className="h-28 w-full rounded object-cover"
        />
      ) : (
        <div className="flex h-28 items-center justify-center rounded bg-aqua-panel text-[11px] text-aqua-muted">
          <Camera className="mr-1.5 h-3.5 w-3.5" />
          Photo recorded
        </div>
      )}
      <p className="mt-1 font-mono text-[9.5px] text-aqua-muted">
        {new Date(photo.uploaded_at_utc).toLocaleString()}
      </p>
    </div>
  );
}

interface WorkOrderFieldSummaryProps {
  workOrder: WorkOrderRecord;
  fetchPhotoUrl?: (photoId: string) => Promise<string | null>;
}

/**
 * Read-only summary of engineer field checkpoints, observations, photographs,
 * repair authorisation status, repair records, and raised blockers.
 */
export default function WorkOrderFieldSummary({
  workOrder,
  fetchPhotoUrl,
}: WorkOrderFieldSummaryProps) {
  const photos = workOrder.photos ?? [];
  const blockers = workOrder.blockers ?? [];
  const authGranted = workOrder.repair_authorisation_status === "Granted";

  const checkpoints = [
    { label: "Accepted", ts: workOrder.accepted_at_utc },
    { label: "En Route", ts: workOrder.en_route_at_utc },
    { label: "Arrived at Site", ts: workOrder.arrived_at_utc },
    { label: "Inspection Saved", ts: workOrder.inspection_saved_at_utc },
    { label: "Findings Submitted", ts: workOrder.findings_submitted_at_utc },
    { label: "Repair Started", ts: workOrder.repair_started_at_utc },
    { label: "Repair Submitted", ts: workOrder.repair_submitted_at_utc },
    { label: "Awaiting Verif.", ts: workOrder.awaiting_verification_at_utc },
  ];

  return (
    <div className="space-y-3 text-xs">
      {/* Checkpoint Timeline */}
      <div className="rounded-md border border-aqua-line bg-aqua-deep/70 p-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
          Field Workflow Checkpoints
        </p>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {checkpoints.map((cp) => (
            <div
              key={cp.label}
              className="flex items-center justify-between rounded border border-aqua-line/60 bg-aqua-panel/70 px-2.5 py-1.5"
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] text-aqua-ink">
                {cp.ts ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-aqua-emerald" />
                ) : (
                  <Clock className="h-3.5 w-3.5 text-aqua-muted/60" />
                )}
                {cp.label}
              </span>
              <span className="font-mono text-[10px] text-aqua-muted">
                {cp.ts ? new Date(cp.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Pending"}
              </span>
            </div>
          ))}
        </div>
        {workOrder.arrival_latitude !== null &&
          workOrder.arrival_latitude !== undefined &&
          workOrder.arrival_longitude !== null &&
          workOrder.arrival_longitude !== undefined && (
            <p className="mt-2 font-mono text-[10.5px] text-aqua-cyan">
              Site Arrival GPS: {workOrder.arrival_latitude.toFixed(5)},{" "}
              {workOrder.arrival_longitude.toFixed(5)}
            </p>
          )}
      </div>

      {/* Inspection & Findings */}
      {(workOrder.identified_issue || workOrder.inspection_observations) && (
        <div className="rounded-md border border-aqua-line bg-aqua-deep/70 p-3 space-y-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
            Field Inspection & Findings
          </p>
          {workOrder.identified_issue && (
            <div>
              <span className="text-[10.5px] text-aqua-muted">Identified Issue: </span>
              <StatusPill tone="info">{workOrder.identified_issue}</StatusPill>
            </div>
          )}
          {workOrder.inspection_observations && (
            <p className="leading-relaxed text-aqua-ink">
              {workOrder.inspection_observations}
            </p>
          )}
        </div>
      )}

      {/* Repair Authorisation Gate Status */}
      <div
        className={`rounded-md border p-3 ${
          authGranted
            ? "border-aqua-emerald/45 bg-aqua-emerald/10"
            : "border-aqua-amber/45 bg-aqua-amber/10"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-aqua-ink">
            {authGranted ? (
              <ShieldCheck className="h-4 w-4 text-aqua-emerald" />
            ) : (
              <Lock className="h-4 w-4 text-aqua-amber" />
            )}
            Repair / Valve Isolation Authorisation
          </span>
          <StatusPill tone={authGranted ? "emerald" : "warning"}>
            {workOrder.repair_authorisation_status ?? "Pending"}
          </StatusPill>
        </div>
        <p className="mt-1 text-[11px] text-aqua-muted">
          {authGranted && workOrder.repair_authorised_at_utc
            ? `Granted by ${workOrder.repair_authorised_by ?? "Authority"} on ${new Date(
                workOrder.repair_authorised_at_utc,
              ).toLocaleString()}.`
            : "Approval is Pending — physical repair and valve isolation cannot execute until authorised."}
        </p>
      </div>

      {/* Repair Execution Details */}
      {(workOrder.repair_description || workOrder.materials_used) && (
        <div className="rounded-md border border-aqua-cyan/30 bg-aqua-cyan/5 p-3 space-y-1.5">
          <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
            <Wrench className="h-3.5 w-3.5" />
            Repair Execution Record
          </p>
          {workOrder.repair_description && (
            <p className="leading-relaxed text-aqua-ink">
              {workOrder.repair_description}
            </p>
          )}
          {workOrder.materials_used && (
            <p className="font-mono text-[11px] text-aqua-muted">
              Materials Used: <span className="text-aqua-ink">{workOrder.materials_used}</span>
            </p>
          )}
          {workOrder.repair_submitted_at_utc && (
            <p className="font-mono text-[10.5px] text-aqua-muted">
              Submitted: {new Date(workOrder.repair_submitted_at_utc).toLocaleString()}
            </p>
          )}
        </div>
      )}

      {/* Authority Verification & Rework History */}
      {(workOrder.rework_reason ||
        workOrder.verification_review_note ||
        workOrder.verified_at_utc) && (
        <div
          className={`rounded-md border p-3 space-y-1.5 ${
            workOrder.verified_at_utc
              ? "border-aqua-emerald/45 bg-aqua-emerald/10"
              : workOrder.status === "Rework Requested"
                ? "border-aqua-critical/45 bg-aqua-critical/10"
                : "border-aqua-amber/45 bg-aqua-amber/10"
          }`}
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-ink">
            Authority Verification Record
          </p>
          {workOrder.rework_reason && (
            <p className="text-[11px] text-aqua-critical">
              <strong>Rework Feedback:</strong> {workOrder.rework_reason}
              {workOrder.rework_requested_at_utc
                ? ` (${new Date(workOrder.rework_requested_at_utc).toLocaleString()})`
                : ""}
            </p>
          )}
          {workOrder.verification_review_note && (
            <p className="text-[11px] text-aqua-ink">
              <strong>Review Note:</strong> {workOrder.verification_review_note}
            </p>
          )}
          {workOrder.verified_at_utc && (
            <p className="font-mono text-[10.5px] text-aqua-emerald">
              Approved & Closed by {workOrder.verified_by ?? "Authority"} on{" "}
              {new Date(workOrder.verified_at_utc).toLocaleString()}
            </p>
          )}
        </div>
      )}

      {/* Uploaded Field Photographs */}
      {photos.length > 0 && (
        <div className="rounded-md border border-aqua-line bg-aqua-deep/70 p-3">
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
            Field Photographs ({photos.length})
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {photos.map((photo) =>
              fetchPhotoUrl ? (
                <PhotoThumb key={photo.photo_id} photo={photo} fetchUrl={fetchPhotoUrl} />
              ) : (
                <div
                  key={photo.photo_id}
                  className="rounded border border-aqua-line bg-aqua-panel p-2 font-mono text-[10.5px] text-aqua-ink"
                >
                  {PHOTO_CATEGORY_LABEL[photo.category]} · {photo.photo_id}
                </div>
              ),
            )}
          </div>
        </div>
      )}

      {/* Active Blockers */}
      {blockers.length > 0 && (
        <div className="rounded-md border border-aqua-critical/45 bg-aqua-critical/10 p-3 space-y-2">
          <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-aqua-critical">
            <AlertOctagon className="h-3.5 w-3.5" />
            Active Field Blockers ({blockers.length})
          </p>
          {blockers.map((blk) => (
            <div
              key={blk.blocker_id}
              className="rounded border border-aqua-critical/30 bg-aqua-deep/80 p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-semibold text-aqua-critical">
                  {blk.reason}
                </span>
                <span className="font-mono text-[10px] text-aqua-muted">
                  {new Date(blk.created_at_utc).toLocaleString()}
                </span>
              </div>
              {blk.note && (
                <p className="mt-1 text-[11px] text-aqua-ink">{blk.note}</p>
              )}
              {blk.photo_id && (
                <p className="mt-1 font-mono text-[10px] text-aqua-cyan">
                  Blocker photo attached: {blk.photo_id}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
