import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
} from "lucide-react";
import StatusPill, { type PillTone } from "@/components/aqua/StatusPill";
import PublicShell from "@/components/public/PublicShell";
import {
  complaintsApi,
  type PublicComplaintTrackingResponse,
  type PublicTrackingStatus,
} from "@/services/complaintsApi";

const LINEAR_STEPS: PublicTrackingStatus[] = [
  "Complaint Submitted",
  "Under Authority Review",
  "Engineer Assigned",
  "Inspection in Progress",
  "Repair in Progress",
  "Awaiting Verification",
  "Resolved",
];

const PUBLIC_STATUS_TONE: Record<PublicTrackingStatus, PillTone> = {
  "Complaint Submitted": "info",
  "Under Authority Review": "warning",
  "Engineer Assigned": "blue",
  "Inspection in Progress": "blue",
  "Repair in Progress": "blue",
  "Awaiting Verification": "emerald",
  "Rework Required": "critical",
  Resolved: "healthy",
};

export function TrackComplaintContent({
  initialTrackingId,
  onReportAnother,
}: {
  initialTrackingId?: string;
  onReportAnother?: () => void;
}) {
  const [searchParams] = useSearchParams();
  const initialId = initialTrackingId ?? searchParams.get("id") ?? "";

  const [trackingIdInput, setTrackingIdInput] = useState(initialId);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [record, setRecord] = useState<PublicComplaintTrackingResponse | null>(null);
  const [statusUpdateBanner, setStatusUpdateBanner] = useState<string | null>(null);

  const performLookup = useCallback(
    async (id: string, { silent = false } = {}) => {
      const clean = id.trim();
      if (!clean) {
        if (!silent) {
          setErrorMsg("Please enter a complaint tracking ID.");
          setRecord(null);
        }
        return;
      }
      if (!silent) setLoading(true);
      setErrorMsg(null);
      try {
        const found = await complaintsApi.trackComplaint(clean);
        setRecord((prev) => {
          if (
            prev &&
            prev.tracking_id === found.tracking_id &&
            (prev.public_status !== found.public_status ||
              prev.timeline.length !== found.timeline.length)
          ) {
            setStatusUpdateBanner(
              `Status updated to "${found.public_status}" (${new Date(
                found.updated_at_utc,
              ).toLocaleTimeString()}).`,
            );
          }
          return found;
        });
      } catch (err) {
        if (!silent) {
          setRecord(null);
          setErrorMsg(
            err instanceof Error ? err.message : "Unable to look up complaint.",
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (initialId.trim()) {
      setTrackingIdInput(initialId);
      void performLookup(initialId);
    }
  }, [initialId, performLookup]);

  // Lightweight live sync while complaint is active
  useEffect(() => {
    if (!record || record.public_status === "Resolved") return;
    const timer = window.setInterval(() => {
      void performLookup(record.tracking_id, { silent: true });
    }, 20000);
    return () => window.clearInterval(timer);
  }, [record, performLookup]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setStatusUpdateBanner(null);
    void performLookup(trackingIdInput);
  };

  const activeIdx = record
    ? record.public_status === "Rework Required"
      ? LINEAR_STEPS.indexOf("Repair in Progress")
      : LINEAR_STEPS.indexOf(record.public_status)
    : -1;

  return (
    <div className="space-y-5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-aqua-cyan">
            Public Service · Complaint Status
          </p>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-aqua-ink sm:text-2xl">
            Track Your Complaint
          </h1>
          <p className="mt-1 text-xs text-aqua-muted sm:text-[13px]">
            Enter the tracking ID shown after submitting your water-issue report
            (e.g. <span className="font-mono text-aqua-cyan">AQP-1A2B3C</span>).
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-2.5 rounded-xl border border-aqua-line bg-aqua-panel p-4 sm:flex-row"
        >
          <input
            type="text"
            value={trackingIdInput}
            onChange={(e) => setTrackingIdInput(e.target.value)}
            placeholder="Enter Tracking ID (e.g. AQP-1A2B3C)"
            aria-label="Complaint tracking ID"
            className="h-10 flex-1 rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-sm uppercase text-aqua-ink placeholder:normal-case placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/20 px-4 text-sm font-semibold text-aqua-cyan hover:bg-aqua-cyan/30 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>Check Status</span>
          </button>
        </form>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-aqua-critical/45 bg-aqua-critical/10 p-3.5 text-xs text-aqua-critical"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {statusUpdateBanner && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-lg border border-aqua-cyan/45 bg-aqua-cyan/10 p-3 text-xs text-aqua-cyan"
          >
            <span className="inline-flex items-center gap-2">
              <Bell className="h-4 w-4 shrink-0" />
              {statusUpdateBanner}
            </span>
            <button
              type="button"
              onClick={() => setStatusUpdateBanner(null)}
              className="font-mono text-[10px] underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {record && (
          <div className="space-y-4 rounded-xl border border-aqua-line bg-aqua-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-aqua-line/80 pb-3">
              <div>
                <span className="font-mono text-[10px] uppercase text-aqua-muted">
                  Complaint ID
                </span>
                <h2 className="font-mono text-lg font-bold text-aqua-cyan">
                  {record.tracking_id}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void performLookup(record.tracking_id)}
                  disabled={loading}
                  aria-label="Refresh status"
                  className="inline-flex items-center gap-1 rounded border border-aqua-line bg-aqua-deep px-2.5 py-1 font-mono text-[10.5px] text-aqua-muted hover:border-aqua-cyan hover:text-aqua-ink"
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh
                </button>
                <StatusPill tone={PUBLIC_STATUS_TONE[record.public_status]} dot>
                  {record.public_status}
                </StatusPill>
              </div>
            </div>

            {/* Latest Update Banner */}
            <div className="rounded-lg border border-aqua-cyan/30 bg-aqua-cyan/10 p-3 text-xs">
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
                Latest Update
              </p>
              <p className="mt-1 font-medium text-aqua-ink">
                {record.latest_update}
              </p>
            </div>

            {/* Rework indicator when applicable */}
            {record.public_status === "Rework Required" && (
              <div className="flex items-center gap-2 rounded-lg border border-aqua-critical/45 bg-aqua-critical/10 p-3 text-xs text-aqua-critical">
                <RotateCcw className="h-4 w-4 shrink-0" />
                <span>
                  Current stage: <strong>Rework Required</strong> — follow-up field work is underway before final closure.
                </span>
              </div>
            )}

            {/* Mobile-Friendly Public Status Progress */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {LINEAR_STEPS.map((step, idx) => {
                const done = idx <= activeIdx;
                return (
                  <div
                    key={step}
                    className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs ${
                      done
                        ? "border-aqua-cyan/40 bg-aqua-cyan/10 text-aqua-ink"
                        : "border-aqua-line bg-aqua-deep/50 text-aqua-muted"
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-aqua-cyan" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    )}
                    <span className="font-medium">{step}</span>
                  </div>
                );
              })}
            </div>

            <dl className="divide-y divide-aqua-line/60 text-xs">
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-aqua-muted">Reported Issue</dt>
                <dd className="font-semibold text-aqua-ink">
                  {record.issue_type}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-aqua-muted">Reported Location</dt>
                <dd className="text-right text-aqua-ink">
                  {record.location_text}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2">
                <dt className="text-aqua-muted">Submission Date</dt>
                <dd className="font-mono text-aqua-ink">
                  {new Date(record.created_at_utc).toLocaleString()}
                </dd>
              </div>
              {record.work_order_id && (
                <div className="flex justify-between gap-3 py-2">
                  <dt className="text-aqua-muted">Work Order Progress</dt>
                  <dd className="text-right font-mono font-semibold text-aqua-cyan">
                    {record.work_order_id}
                    {record.work_order_progress
                      ? ` · ${record.work_order_progress}`
                      : ""}
                  </dd>
                </div>
              )}
            </dl>

            <div className="rounded-md border border-aqua-line/80 bg-aqua-deep/60 p-3 text-xs">
              <p className="font-mono text-[10px] uppercase text-aqua-muted">
                Reported Description
              </p>
              <p className="mt-1 leading-relaxed text-aqua-ink">
                {record.description}
              </p>
            </div>

            {record.has_photo && (
              <div className="rounded-md border border-aqua-line/80 bg-aqua-deep/60 p-3">
                <p className="mb-2 font-mono text-[10px] uppercase text-aqua-muted">
                  Submitted Photograph
                </p>
                <img
                  src={complaintsApi.photoUrl(record.tracking_id)}
                  alt={`Submitted issue ${record.tracking_id}`}
                  className="max-h-56 w-full rounded object-contain"
                />
              </div>
            )}

            {/* Chronological Public Timeline */}
            {record.timeline.length > 0 && (
              <div className="rounded-lg border border-aqua-line bg-aqua-deep/70 p-4">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan">
                  Complaint Status Timeline
                </p>
                <ol className="space-y-3 border-l border-aqua-line pl-4">
                  {record.timeline.map((evt, idx) => {
                    const isLatest = idx === record.timeline.length - 1;
                    return (
                      <li key={evt.event_id} className="relative">
                        <span
                          className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border ${
                            isLatest
                              ? "border-aqua-cyan bg-aqua-cyan"
                              : "border-aqua-cyan/50 bg-aqua-panel"
                          }`}
                        />
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-aqua-ink">
                            {evt.public_title}
                          </span>
                          <span className="font-mono text-[10px] text-aqua-muted">
                            {new Date(evt.created_at_utc).toLocaleString()}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-aqua-muted">
                          {evt.public_detail}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            <div className="pt-1 text-right">
              {onReportAnother ? (
                <button
                  type="button"
                  onClick={onReportAnother}
                  className="font-mono text-xs text-aqua-cyan hover:underline"
                >
                  + Report another issue
                </button>
              ) : (
                <Link
                  to="/report"
                  className="font-mono text-xs text-aqua-cyan hover:underline"
                >
                  + Report another issue
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
  );
}

export default function TrackComplaintPage() {
  return (
    <PublicShell>
      <TrackComplaintContent />
    </PublicShell>
  );
}
