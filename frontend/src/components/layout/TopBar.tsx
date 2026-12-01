import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronDown,
  Droplets,
  Network,
  RefreshCw,
  Search,
  User,
} from "lucide-react";
import { NAV_ITEMS } from "@/config/navigation";
import StatusPill, { Dot } from "@/components/aqua/StatusPill";
import InpUploadButton from "@/components/network/InpUploadButton";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { BackendHealthStatus } from "@/hooks/useBackendHealth";
import { cn } from "@/lib/utils";

interface TopBarProps {
  backendStatus: BackendHealthStatus;
}

export default function TopBar({ backendStatus }: TopBarProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { connectionState, health, recheck } = backendStatus;
  const {
    networks,
    activeNetwork,
    setActiveNetworkId,
    alerts,
    incidents,
    pipelines,
    valves,
    facilities,
    settings,
    globalSearch,
    setGlobalSearch,
    setSelectedIncidentId,
  } = useAquaPilot();

  const [notifOpen, setNotifOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const activeItem =
    NAV_ITEMS.find((item) =>
      item.to === "/" ? pathname === "/" : pathname.startsWith(item.to),
    ) ?? NAV_ITEMS[0];

  const unackAlerts = alerts.filter((a) => a.status === "Unacknowledged");

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const results: { id: string; label: string; sub: string; route: string; incidentId?: string }[] = [];

    for (const inc of incidents) {
      if (
        inc.id.toLowerCase().includes(q) ||
        inc.suspectedPipeId.toLowerCase().includes(q) ||
        inc.title.toLowerCase().includes(q)
      ) {
        results.push({
          id: `inc-${inc.id}`,
          label: `${inc.id} · ${inc.suspectedPipeId}`,
          sub: inc.title,
          route: "/incident-analysis",
          incidentId: inc.id,
        });
      }
    }
    for (const p of pipelines) {
      if (
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q)
      ) {
        results.push({
          id: `pipe-${p.id}`,
          label: `Pipe ${p.id} · ${p.name}`,
          sub: `${p.startNodeId} -> ${p.endNodeId} · ${p.diameterMm} mm ${p.material}`,
          route: `/network-map?asset=${encodeURIComponent(p.id)}`,
        });
      }
    }
    for (const v of valves) {
      if (
        v.id.toLowerCase().includes(q) ||
        v.name.toLowerCase().includes(q)
      ) {
        results.push({
          id: `valve-${v.id}`,
          label: `Valve ${v.id} · ${v.name}`,
          sub: `On ${v.pipeId} · ${v.state}`,
          route: `/network-map?asset=${encodeURIComponent(v.id)}`,
        });
      }
    }
    for (const f of facilities) {
      if (
        f.name.toLowerCase().includes(q) ||
        f.connectedNodeId.toLowerCase().includes(q)
      ) {
        results.push({
          id: `fac-${f.id}`,
          label: f.name,
          sub: `Protected Node ${f.connectedNodeId} · Min ${f.minRequiredPressureM} m`,
          route: "/critical-facilities",
        });
      }
    }
    return results.slice(0, 6);
  }, [globalSearch, incidents, pipelines, valves, facilities]);

  const dotTone =
    connectionState === "connected"
      ? "healthy"
      : connectionState === "checking"
        ? "warning"
        : "critical";

  const statusTone =
    connectionState === "connected"
      ? "healthy"
      : connectionState === "checking"
        ? "warning"
        : "critical";

  const statusText =
    connectionState === "connected"
      ? `API Connected${health ? ` · v${health.version}` : ""}`
      : connectionState === "checking"
        ? "Checking API..."
        : "API Disconnected";

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-aqua-line bg-[#07111F]/95 px-3 backdrop-blur-md sm:px-5">
      {/* Left: Mobile Brand + Desktop Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex items-center gap-2 md:hidden">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-aqua-cyan/35 bg-aqua-cyan/10 text-aqua-cyan">
            <Droplets className="h-3.5 w-3.5" />
          </span>
          <span className="text-[13px] font-bold text-aqua-ink">AquaPilot</span>
        </div>

        <div className="hidden min-w-0 items-center gap-2 md:flex">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-aqua-muted">
            {activeItem.eyebrow}
          </span>
          <span className="text-aqua-line">/</span>
          <span className="truncate text-[13px] font-semibold text-aqua-ink">
            {activeItem.label}
          </span>
        </div>
      </div>

      {/* Center: Network Selector & Search */}
      <div className="hidden min-w-0 flex-1 items-center justify-center gap-2.5 lg:flex">
        <div className="relative flex items-center">
          <Network className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-aqua-cyan" />
          <select
            aria-label="Active network zone"
            value={activeNetwork.id}
            onChange={(e) => setActiveNetworkId(e.target.value)}
            className="h-8 appearance-none rounded-md border border-aqua-line bg-aqua-panel pl-8 pr-7 font-mono text-[11px] text-aqua-ink transition-colors hover:border-aqua-cyan/40 focus:border-aqua-cyan focus:outline-none"
          >
            {networks.map((net) => (
              <option key={net.id} value={net.id}>
                {net.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-aqua-muted" />
        </div>

        <InpUploadButton label="Upload .inp" variant="compact" />

        <div ref={searchRef} className="relative w-64 xl:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-aqua-muted" />
          <input
            type="search"
            value={globalSearch}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search pipe, valve, incident, facility..."
            aria-label="Global asset and incident search"
            className="h-8 w-full rounded-md border border-aqua-line bg-aqua-panel pl-8 pr-3 text-[12px] text-aqua-ink placeholder:text-aqua-muted/70 focus:border-aqua-cyan focus:outline-none"
          />
          {searchFocused && globalSearch.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-9 z-40 rounded-lg border border-aqua-line bg-aqua-elevated p-1.5 shadow-2xl">
              {searchResults.length > 0 ? (
                searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => {
                      if (res.incidentId) {
                        setSelectedIncidentId(res.incidentId);
                      }
                      setSearchFocused(false);
                      navigate(res.route);
                    }}
                    className="flex w-full flex-col rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-aqua-panel"
                  >
                    <span className="font-mono text-[11px] font-semibold text-aqua-cyan">
                      {res.label}
                    </span>
                    <span className="truncate text-[11px] text-aqua-muted">
                      {res.sub}
                    </span>
                  </button>
                ))
              ) : (
                <p className="px-2.5 py-2 text-[11.5px] text-aqua-muted">
                  No demo assets match "{globalSearch}".
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Demo Label, Backend Health, Notifications, User */}
      <div className="flex items-center gap-2">
        <span
          title="Illustrative demonstration dataset — not connected to live Mysuru municipal infrastructure"
          className="hidden items-center gap-1.5 rounded-md border border-aqua-amber/40 bg-aqua-amber/10 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-aqua-amber sm:inline-flex"
        >
          DEMO ENVIRONMENT
        </span>

        <div
          className="flex items-center gap-1"
          role="status"
          aria-live="polite"
        >
          <StatusPill tone={statusTone}>
            <Dot tone={dotTone} pulse={connectionState === "connected"} />
            <span className="hidden xl:inline">{statusText}</span>
            <span className="xl:hidden">
              {connectionState === "connected" ? "API OK" : "API Offline"}
            </span>
          </StatusPill>
          <button
            type="button"
            onClick={recheck}
            disabled={connectionState === "checking"}
            className="grid h-7 w-7 place-items-center rounded-md border border-aqua-line bg-aqua-panel text-aqua-muted transition-colors hover:border-aqua-cyan/40 hover:text-aqua-cyan disabled:opacity-50"
            aria-label="Re-check backend connection"
            title="Re-check backend connection"
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                connectionState === "checking" && "animate-spin",
              )}
            />
          </button>
        </div>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Open alert notifications"
            className="relative grid h-8 w-8 place-items-center rounded-md border border-aqua-line bg-aqua-panel text-aqua-muted transition-colors hover:border-aqua-cyan/40 hover:text-aqua-ink"
          >
            <Bell className="h-4 w-4" />
            {unackAlerts.length > 0 && (
              <span className="numeric absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-aqua-critical px-1 font-mono text-[9px] font-bold text-white">
                {unackAlerts.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-10 z-40 w-80 rounded-lg border border-aqua-line bg-aqua-elevated p-3 shadow-2xl">
              <div className="flex items-center justify-between border-b border-aqua-line pb-2">
                <span className="text-xs font-semibold text-aqua-ink">
                  Simulated Alert Feed
                </span>
                <span className="font-mono text-[10px] text-aqua-amber">
                  DEMO ONLY
                </span>
              </div>
              <div className="mt-2 space-y-2">
                {alerts.slice(0, 3).map((a) => (
                  <Link
                    key={a.id}
                    to="/alerts"
                    onClick={() => setNotifOpen(false)}
                    className="block rounded-md border border-aqua-line/70 bg-aqua-panel p-2 transition-colors hover:border-aqua-cyan/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-aqua-cyan">
                        {a.id} · {a.suspectedPipeId}
                      </span>
                      <span className="font-mono text-[9.5px] text-aqua-muted">
                        {a.status}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] text-aqua-ink">
                      {a.title}
                    </p>
                  </Link>
                ))}
              </div>
              <Link
                to="/alerts"
                onClick={() => setNotifOpen(false)}
                className="mt-2.5 block rounded-md bg-aqua-cyan/10 py-1.5 text-center font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-aqua-cyan hover:bg-aqua-cyan/20"
              >
                Open Alerts Workspace
              </Link>
            </div>
          )}
        </div>

        {/* User Profile */}
        <Link
          to="/settings"
          title={`${settings.operatorName} · ${settings.operatorRole}`}
          className="hidden items-center gap-2 rounded-md border border-aqua-line bg-aqua-panel px-2.5 py-1 transition-colors hover:border-aqua-cyan/40 sm:flex"
        >
          <span className="grid h-6 w-6 place-items-center rounded-full bg-aqua-blue/20 text-aqua-blue">
            <User className="h-3.5 w-3.5" />
          </span>
          <span className="hidden text-left xl:block">
            <span className="block text-[11.5px] font-medium leading-none text-aqua-ink">
              {settings.operatorName}
            </span>
            <span className="mt-0.5 block font-mono text-[9.5px] leading-none text-aqua-muted">
              Control Desk
            </span>
          </span>
        </Link>
      </div>
    </header>
  );
}
