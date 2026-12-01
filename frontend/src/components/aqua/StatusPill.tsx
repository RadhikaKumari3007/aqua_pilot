import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type PillTone =
  | "healthy"
  | "emerald"
  | "warning"
  | "amber"
  | "critical"
  | "red"
  | "info"
  | "cyan"
  | "blue"
  | "valve"
  | "sensor"
  | "neutral";

const TONES: Record<PillTone, string> = {
  healthy: "border-[#35C98A]/35 bg-[#35C98A]/10 text-[#35C98A]",
  emerald: "border-[#35C98A]/35 bg-[#35C98A]/10 text-[#35C98A]",
  warning: "border-[#F5B942]/35 bg-[#F5B942]/10 text-[#F5B942]",
  amber: "border-[#F5B942]/35 bg-[#F5B942]/10 text-[#F5B942]",
  critical: "border-[#F05D64]/40 bg-[#F05D64]/12 text-[#F05D64]",
  red: "border-[#F05D64]/40 bg-[#F05D64]/12 text-[#F05D64]",
  info: "border-[#16C7D9]/35 bg-[#16C7D9]/10 text-[#16C7D9]",
  cyan: "border-[#16C7D9]/35 bg-[#16C7D9]/10 text-[#16C7D9]",
  blue: "border-[#328BFF]/35 bg-[#328BFF]/10 text-[#328BFF]",
  valve: "border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B]",
  sensor: "border-[#A78BFA]/35 bg-[#A78BFA]/10 text-[#A78BFA]",
  neutral: "border-aqua-line bg-aqua-elevated/70 text-aqua-muted",
};

interface StatusPillProps {
  tone?: PillTone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}

export default function StatusPill({
  tone = "neutral",
  children,
  dot = false,
  className,
}: StatusPillProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.07em]",
        TONES[tone] ?? TONES.neutral,
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

interface DotProps {
  tone?: "healthy" | "warning" | "critical" | "neutral";
  pulse?: boolean;
}

export function Dot({ tone = "healthy", pulse = false }: DotProps) {
  const color =
    {
      healthy: "bg-aqua-emerald",
      warning: "bg-aqua-amber",
      critical: "bg-aqua-critical",
      neutral: "bg-aqua-muted",
    }[tone] ?? "bg-aqua-muted";

  return (
    <span className="relative flex h-2 w-2 shrink-0">
      {pulse && (
        <span
          className={cn(
            "absolute inline-flex h-full w-full animate-ping rounded-full opacity-60",
            color,
          )}
        />
      )}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", color)} />
    </span>
  );
}
