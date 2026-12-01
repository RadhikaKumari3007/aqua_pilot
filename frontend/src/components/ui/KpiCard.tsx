import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import ProvenanceBadge from "./ProvenanceBadge";
import type { DataProvenance } from "@/types/aquapilot";

interface KpiCardProps {
  label: string;
  value: string | number;
  unit?: string;
  supportingText: string;
  trendLabel?: string;
  trendTone?: "healthy" | "warning" | "critical" | "info" | "neutral";
  icon: LucideIcon;
  accent?: "cyan" | "blue" | "emerald" | "amber" | "critical";
  provenance?: DataProvenance;
  onClick?: () => void;
}

const ACCENT_ICON: Record<NonNullable<KpiCardProps["accent"]>, string> = {
  cyan: "border-aqua-cyan/30 bg-aqua-cyan/10 text-aqua-cyan",
  blue: "border-aqua-blue/30 bg-aqua-blue/10 text-aqua-blue",
  emerald: "border-aqua-emerald/30 bg-aqua-emerald/10 text-aqua-emerald",
  amber: "border-aqua-amber/30 bg-aqua-amber/10 text-aqua-amber",
  critical: "border-aqua-critical/35 bg-aqua-critical/12 text-aqua-critical",
};

const TREND_COLOR: Record<NonNullable<KpiCardProps["trendTone"]>, string> = {
  healthy: "text-aqua-emerald",
  warning: "text-aqua-amber",
  critical: "text-aqua-critical",
  info: "text-aqua-cyan",
  neutral: "text-aqua-muted",
};

export default function KpiCard({
  label,
  value,
  unit,
  supportingText,
  trendLabel,
  trendTone = "neutral",
  icon: Icon,
  accent = "cyan",
  provenance = "SIMULATED",
  onClick,
}: KpiCardProps) {
  const Tag = onClick ? "button" : "div";

  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex h-full w-full flex-col justify-between rounded-lg border border-aqua-line bg-aqua-panel p-4 text-left transition-colors",
        onClick &&
          "cursor-pointer hover:border-aqua-cyan/45 hover:bg-aqua-elevated/70",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12px] font-medium text-aqua-muted">{label}</span>
        <span
          className={cn(
            "grid h-7 w-7 shrink-0 place-items-center rounded-md border",
            ACCENT_ICON[accent],
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>

      <div className="mt-2.5 flex items-baseline gap-1.5">
        <span className="numeric font-mono text-2xl font-bold tracking-tight text-aqua-ink">
          {value}
        </span>
        {unit && (
          <span className="font-mono text-xs text-aqua-muted">{unit}</span>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-aqua-line/60 pt-2">
        <span className="text-[11px] text-aqua-muted">{supportingText}</span>
        <div className="flex items-center gap-1.5">
          {trendLabel && (
            <span
              className={cn(
                "font-mono text-[10px] font-medium",
                TREND_COLOR[trendTone],
              )}
            >
              {trendLabel}
            </span>
          )}
          <ProvenanceBadge provenance={provenance} compact />
        </div>
      </div>
    </Tag>
  );
}
