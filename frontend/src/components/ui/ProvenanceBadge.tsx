import type { DataProvenance } from "@/types/aquapilot";
import { cn } from "@/lib/utils";

const PROVENANCE_STYLES: Record<
  DataProvenance,
  { label: string; classes: string; title: string }
> = {
  SIMULATED: {
    label: "SIMULATED DEMO",
    classes: "border-aqua-cyan/30 bg-aqua-cyan/10 text-aqua-cyan",
    title: "Artificially generated demonstration value — not live SCADA telemetry",
  },
  ESTIMATED: {
    label: "ESTIMATED",
    classes: "border-aqua-blue/35 bg-aqua-blue/10 text-aqua-blue",
    title: "Calculated or inferred from stated demonstration assumptions",
  },
  IMPORTED: {
    label: "IMPORTED MODEL",
    classes: "border-aqua-emerald/30 bg-aqua-emerald/10 text-aqua-emerald",
    title: "Loaded from structured demonstration network model definition",
  },
  OBSERVED: {
    label: "OBSERVED",
    classes: "border-aqua-emerald/40 bg-aqua-emerald/15 text-aqua-emerald",
    title: "Actual imported measurement record",
  },
  MANUAL: {
    label: "MANUAL ENTRY",
    classes: "border-aqua-amber/35 bg-aqua-amber/10 text-aqua-amber",
    title: "Operator-entered or prototype UI workflow action",
  },
  PENDING_VALIDATION: {
    label: "PENDING VALIDATION",
    classes: "border-aqua-amber/40 bg-aqua-amber/12 text-aqua-amber",
    title: "Staged locally; awaiting backend EPANET/WNTR validation",
  },
};

interface ProvenanceBadgeProps {
  provenance: DataProvenance;
  compact?: boolean;
  className?: string;
}

export default function ProvenanceBadge({
  provenance,
  compact = false,
  className,
}: ProvenanceBadgeProps) {
  const cfg = PROVENANCE_STYLES[provenance];
  return (
    <span
      title={cfg.title}
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.06em]",
        cfg.classes,
        className,
      )}
    >
      {compact ? provenance.replace("_", " ") : cfg.label}
    </span>
  );
}
