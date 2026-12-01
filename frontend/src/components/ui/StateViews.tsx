import { AlertTriangle, Inbox, Loader2 } from "lucide-react";

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-aqua-line bg-aqua-deep/50 px-6 py-10 text-center">
      <Inbox className="h-7 w-7 text-aqua-muted" />
      <p className="mt-3 text-sm font-semibold text-aqua-ink">{title}</p>
      <p className="mt-1 max-w-md text-xs text-aqua-muted">{description}</p>
    </div>
  );
}

export function LoadingState({ label = "Loading module data..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 rounded-lg border border-aqua-line bg-aqua-panel px-6 py-10 text-xs text-aqua-muted">
      <Loader2 className="h-4 w-4 animate-spin text-aqua-cyan" />
      <span className="font-mono">{label}</span>
    </div>
  );
}

export function ErrorState({
  title = "Data Unavailable",
  description,
}: {
  title?: string;
  description: string;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-aqua-critical/40 bg-aqua-critical/10 p-4 text-xs"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-aqua-critical" />
      <div>
        <p className="font-semibold text-aqua-ink">{title}</p>
        <p className="mt-1 text-aqua-muted">{description}</p>
      </div>
    </div>
  );
}
