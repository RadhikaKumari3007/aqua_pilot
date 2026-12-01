import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PanelProps {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}

export default function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
  id,
}: PanelProps) {
  return (
    <section
      id={id}
      className={cn(
        "rounded-lg border border-aqua-line bg-aqua-panel/95 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)]",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-aqua-line/80 px-4 py-3">
          <div className="min-w-0">
            {title && (
              <h2 className="truncate text-[13.5px] font-semibold tracking-tight text-aqua-ink">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 truncate text-[11.5px] text-aqua-muted">
                {subtitle}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}
