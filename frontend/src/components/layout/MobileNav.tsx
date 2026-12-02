import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  BellRing,
  ClipboardList,
  LayoutDashboard,
  MoreHorizontal,
  Network,
  Wrench,
  X,
} from "lucide-react";
import {
  AUTHORITY_NAV_ITEMS,
  ENGINEER_NAV_ITEMS,
} from "@/config/navigation";
import { authorityApi } from "@/services/authorityApi";
import { engineerApi } from "@/services/engineerApi";
import { cn } from "@/lib/utils";

const AUTHORITY_MOBILE_ITEMS = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard },
  { label: "Network", to: "/network", icon: Network },
  { label: "Incidents", to: "/incidents", icon: AlertTriangle },
  { label: "Alerts", to: "/alerts", icon: BellRing },
];

const ENGINEER_MOBILE_ITEMS = [
  { label: "Dashboard", to: "/engineer", icon: LayoutDashboard },
  { label: "Orders", to: "/engineer?tab=work-orders", icon: ClipboardList },
  { label: "Network", to: "/network", icon: Network },
  { label: "Alerts", to: "/engineer?tab=notifications", icon: Bell },
];

export default function MobileNav() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  const authSession = authorityApi.getStoredSession();
  const engSession = engineerApi.getStoredSession();
  const isEngineerView =
    pathname.startsWith("/engineer") ||
    (Boolean(engSession) &&
      !authSession &&
      (pathname === "/network" || pathname === "/network-map"));

  const primaryItems = isEngineerView
    ? ENGINEER_MOBILE_ITEMS
    : AUTHORITY_MOBILE_ITEMS;
  const drawerItems = isEngineerView ? ENGINEER_NAV_ITEMS : AUTHORITY_NAV_ITEMS;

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
          {primaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/" || item.to === "/engineer"}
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
            aria-label="Open navigation menu"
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
          aria-label="Navigation menu"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-label="Close menu drawer"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[82vh] rounded-t-xl border-t border-aqua-line bg-aqua-bg shadow-2xl">
            <div className="flex items-center justify-between border-b border-aqua-line px-4 py-3">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-aqua-cyan">
                  {isEngineerView ? "Field Engineer Menu" : "Authority Menu"}
                </span>
                <p className="text-[11px] text-aqua-muted">
                  AquaPilot Operations · Responsive Navigation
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

            <div className="max-h-[65vh] space-y-1.5 overflow-y-auto p-4">
              {drawerItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center gap-3 rounded-md border px-3 py-2.5 text-sm font-medium",
                        isActive
                          ? "border-aqua-cyan/40 bg-aqua-cyan/10 text-aqua-cyan"
                          : "border-aqua-line/70 bg-aqua-panel text-aqua-ink",
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}

              <NavLink
                to="/portal"
                onClick={() => setOpen(false)}
                className="mt-2 flex items-center gap-3 rounded-md border border-aqua-cyan/35 bg-aqua-deep px-3 py-2.5 text-sm font-semibold text-aqua-cyan"
              >
                <Wrench className="h-4 w-4 shrink-0" />
                <span>Staff Login / Switch Role</span>
              </NavLink>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
