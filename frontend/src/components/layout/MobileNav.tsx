import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  BellRing,
  GitCompare,
  LayoutDashboard,
  MoreHorizontal,
  Network,
  X,
} from "lucide-react";
import { NAV_GROUPS } from "@/config/navigation";
import { cn } from "@/lib/utils";

const PRIMARY_MOBILE_ITEMS = [
  { label: "Overview", to: "/", icon: LayoutDashboard },
  { label: "Map", to: "/network-map", icon: Network },
  { label: "Arena", to: "/decision-arena", icon: GitCompare },
  { label: "Alerts", to: "/alerts", icon: BellRing },
];

export default function MobileNav() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-aqua-line bg-[#07111F]/95 backdrop-blur-md md:hidden"
      >
        <div className="grid grid-cols-5">
          {PRIMARY_MOBILE_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col items-center gap-1 py-2.5 transition-colors",
                    isActive ? "text-aqua-cyan" : "text-aqua-muted",
                  )
                }
              >
                <Icon className="h-[18px] w-[18px]" />
                <span className="text-[10px] font-medium">{item.label}</span>
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex flex-col items-center gap-1 py-2.5 text-aqua-muted hover:text-aqua-ink"
            aria-expanded={open}
            aria-label="Open all modules"
          >
            <MoreHorizontal className="h-[18px] w-[18px]" />
            <span className="text-[10px] font-medium">More</span>
          </button>
        </div>
      </nav>

      {open && (
        <div
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="All modules"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-label="Close modules drawer"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[82vh] rounded-t-xl border-t border-aqua-line bg-aqua-bg shadow-2xl">
            <div className="flex items-center justify-between border-b border-aqua-line px-4 py-3">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-aqua-cyan">
                  AquaPilot Modules
                </span>
                <p className="text-[11px] text-aqua-muted">
                  Mysuru Demo Zone 01 · Advisory Mode
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-md border border-aqua-line text-aqua-muted hover:text-aqua-ink"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[70vh] space-y-4 overflow-y-auto px-3 py-3">
              {NAV_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="mb-1 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-aqua-muted">
                    {group.label}
                  </p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.to === "/"}
                          onClick={() => setOpen(false)}
                          className={({ isActive }) =>
                            cn(
                              "flex items-center gap-3 rounded-md px-3 py-2.5 text-[13px] transition-colors",
                              isActive
                                ? "bg-aqua-cyan/10 text-aqua-ink"
                                : "text-aqua-muted hover:bg-aqua-elevated hover:text-aqua-ink",
                            )
                          }
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span>{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
