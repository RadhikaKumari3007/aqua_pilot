import { NavLink, useLocation } from "react-router-dom";
import {
  Droplets,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
} from "lucide-react";
import {
  AUTHORITY_NAV_ITEMS,
  ENGINEER_NAV_ITEMS,
} from "@/config/navigation";
import { useAquaPilot } from "@/context/AquaPilotContext";
import { authorityApi } from "@/services/authorityApi";
import { engineerApi } from "@/services/engineerApi";
import { cn } from "@/lib/utils";

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { pathname, search } = useLocation();
  const { incidents, alerts, repairs } = useAquaPilot();

  const authSession = authorityApi.getStoredSession();
  const engSession = engineerApi.getStoredSession();

  // Determine whether to display Engineer Sidebar vs Authority Sidebar
  const isEngineerView =
    pathname.startsWith("/engineer") ||
    (Boolean(engSession) &&
      !authSession &&
      (pathname === "/network" || pathname === "/network-map"));

  const items = isEngineerView ? ENGINEER_NAV_ITEMS : AUTHORITY_NAV_ITEMS;
  const fullPath = `${pathname}${search}`;

  const counts = {
    activeIncidents: incidents.filter(
      (i) => i.status !== "Resolved" && i.status !== "Verified",
    ).length,
    openAlerts: alerts.filter((a) => a.status === "Unacknowledged").length,
    openRepairs: repairs.filter((r) => r.status !== "Completed").length,
  };

  const isNavItemActive = (itemTo: string) => {
    if (itemTo.includes("?")) {
      return fullPath === itemTo;
    }
    if (itemTo === "/") {
      return pathname === "/";
    }
    if (itemTo === "/engineer") {
      return (
        pathname === "/engineer" &&
        !search.includes("tab=work-orders") &&
        !search.includes("tab=notifications")
      );
    }
    if (itemTo === "/network") {
      return pathname === "/network" || pathname === "/network-map";
    }
    return pathname === itemTo || pathname.startsWith(`${itemTo}/`);
  };

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        "fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex",
        collapsed ? "w-[76px]" : "w-[252px]",
      )}
    >
      <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-3">
        <NavLink
          to={isEngineerView ? "/engineer" : "/"}
          className={cn(
            "flex min-w-0 items-center gap-2.5",
            collapsed && "mx-auto",
          )}
          title="AquaPilot — Decision Intelligence"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-aqua-cyan/35 bg-aqua-cyan/10 text-aqua-cyan">
            <Droplets className="h-4 w-4" />
          </span>
          {!collapsed && (
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-bold tracking-tight text-aqua-ink">
                AquaPilot
              </span>
              <span className="block truncate font-mono text-[9.5px] uppercase tracking-[0.12em] text-aqua-cyan/85">
                {isEngineerView ? "Field Engineer" : "Authority Portal"}
              </span>
            </span>
          )}
        </NavLink>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggle}
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-transparent text-aqua-muted transition-colors hover:border-aqua-line hover:bg-aqua-elevated hover:text-aqua-ink"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <div className="flex justify-center border-b border-sidebar-border py-2">
          <button
            type="button"
            onClick={onToggle}
            className="grid h-7 w-7 place-items-center rounded-md border border-transparent text-aqua-muted transition-colors hover:border-aqua-line hover:bg-aqua-elevated hover:text-aqua-ink"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-4">
        {!collapsed && (
          <p className="mb-2 px-2.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-aqua-muted/75">
            {isEngineerView ? "Engineer Workspace" : "Authority Operations"}
          </p>
        )}
        <ul className="space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            const badgeCount = item.badgeCountKey ? counts[item.badgeCountKey] : 0;
            const active = isNavItemActive(item.to);

            return (
              <li key={item.to} className="group/nav relative">
                <NavLink
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "group flex items-center justify-between gap-2 rounded-md border px-2.5 py-2.5 text-[13px] font-medium transition-colors",
                    collapsed && "justify-center px-0",
                    active
                      ? "border-aqua-cyan/35 bg-aqua-cyan/12 text-aqua-ink"
                      : "border-transparent text-aqua-muted hover:bg-sidebar-accent hover:text-aqua-ink",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        active
                          ? "text-aqua-cyan"
                          : "text-aqua-muted group-hover:text-aqua-ink",
                      )}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>

                  {!collapsed && badgeCount > 0 && (
                    <span
                      className={cn(
                        "numeric rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                        item.badgeCountKey === "openAlerts"
                          ? "bg-aqua-critical/15 text-aqua-critical"
                          : "bg-aqua-elevated text-aqua-cyan",
                      )}
                    >
                      {badgeCount}
                    </span>
                  )}
                </NavLink>

                {collapsed && (
                  <div className="pointer-events-none absolute left-full top-1/2 z-50 ml-2.5 -translate-y-1/2 whitespace-nowrap rounded-md border border-aqua-line bg-aqua-elevated px-2.5 py-1 text-[11.5px] font-medium text-aqua-ink opacity-0 shadow-xl transition-opacity group-hover/nav:opacity-100">
                    {item.label}
                    {badgeCount > 0 && (
                      <span className="ml-1.5 font-mono text-[10px] text-aqua-cyan">
                        ({badgeCount})
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-sidebar-border p-3">
        {!collapsed ? (
          <div className="space-y-2 rounded-lg border border-aqua-line/80 bg-aqua-panel/90 px-3 py-2.5">
            <div className="flex items-center gap-1.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.12em] text-aqua-cyan">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Advisory Decision Support</span>
            </div>
            <p className="text-[11px] leading-snug text-aqua-muted">
              Simulate. Compare. Decide.
            </p>
            <NavLink
              to="/portal"
              className="block rounded border border-aqua-line bg-aqua-deep px-2 py-1 text-center font-mono text-[10px] text-aqua-ink hover:border-aqua-cyan/50 hover:text-aqua-cyan"
            >
              Staff Login / Switch Role
            </NavLink>
          </div>
        ) : (
          <NavLink
            to="/portal"
            className="mx-auto grid h-8 w-8 place-items-center rounded-md border border-aqua-line bg-aqua-panel font-mono text-[10px] font-bold text-aqua-cyan"
            title="Staff Portal / Switch Role"
          >
            AP
          </NavLink>
        )}
      </div>
    </aside>
  );
}
