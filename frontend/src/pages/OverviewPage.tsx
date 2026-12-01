import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BellRing,
  Building2,
  Droplet,
  Gauge,
  GitCompare,
  Microscope,
  Network,
  Radar,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import InpUploadButton from "@/components/network/InpUploadButton";
import NetworkSchematic from "@/components/network/NetworkSchematic";
import KpiCard from "@/components/ui/KpiCard";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";
import { DEMO_OVERVIEW_PRESSURE_SERIES } from "@/data/demo/operationsData";
import type { BackendHealthStatus } from "@/hooks/useBackendHealth";
import { cn } from "@/lib/utils";

interface OverviewPageProps {
  backendStatus: BackendHealthStatus;
}

export default function OverviewPage({ backendStatus }: OverviewPageProps) {
  const navigate = useNavigate();
  const {
    activeNetwork,
    incidents,
    facilities,
    repairs,
    alerts,
    activity,
    lastRefreshedAt,
    refreshDemoState,
    setSelectedIncidentId,
  } = useAquaPilot();

  const { connectionState, health, recheck } = backendStatus;

  const activeIncidents = incidents.filter(
    (i) => i.status !== "Resolved" && i.status !== "Verified",
  );
  const totalEstLossLps = activeIncidents.reduce(
    (acc, i) => acc + i.estimatedWaterLossLps,
    0,
  );
  const facilitiesAtRisk = facilities.filter(
    (f) => f.protectionStatus !== "Protected",
  );
  const openActionsCount =
    alerts.filter((a) => a.status === "Unacknowledged").length +
    repairs.filter((r) => r.status !== "Completed").length;

  const handleRefresh = () => {
    refreshDemoState();
    recheck();
  };

  const backendTone =
    connectionState === "connected"
      ? "healthy"
      : connectionState === "checking"
        ? "warning"
        : "critical";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Command · ${activeNetwork.name}`}
        title="Water Network Command Centre"
        description="Monitor network conditions, investigate suspected failures and evaluate intervention strategies."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone="amber" dot>
              Demo Environment · Simulated Data
            </StatusPill>
            <StatusPill tone={backendTone} dot>
              {connectionState === "connected"
                ? `API Connected (${health?.service ?? "backend"})`
                : connectionState === "checking"
                  ? "Checking API"
                  : "Standalone Frontend Demo"}
            </StatusPill>
            <span className="font-mono text-[11px] text-aqua-muted">
              Updated {lastRefreshedAt}
            </span>
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/35 bg-aqua-cyan/10 px-3 py-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-aqua-cyan transition-colors hover:bg-aqua-cyan/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      {/* Core Differentiator Banner + Quick Actions */}
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-aqua-cyan/30 bg-gradient-to-r from-[#0D1B2A] via-[#122438] to-[#0D1B2A] p-4 lg:flex-row lg:items-center">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-aqua-cyan" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-aqua-cyan">
              People-First Decision Support · Advisory Only
            </span>
          </div>
          <p className="mt-1 text-sm font-medium text-aqua-ink">
            &ldquo;We don&rsquo;t just ask which valve is closest. We ask which
            decision protects the most people.&rdquo;
          </p>
          <p className="mt-0.5 text-xs text-aqua-muted">
            All metrics, network states, and scenarios below are illustrative demo
            values for Checkpoint 1 evaluation — never live Mysuru municipal
            SCADA telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/network-map"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-elevated px-3 py-2 text-xs font-medium text-aqua-ink transition-colors hover:border-aqua-cyan/50 hover:text-aqua-cyan"
          >
            <Network className="h-3.5 w-3.5 text-aqua-cyan" />
            Open Network Map
          </Link>
          <Link
            to="/incident-analysis"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-elevated px-3 py-2 text-xs font-medium text-aqua-ink transition-colors hover:border-aqua-cyan/50 hover:text-aqua-cyan"
          >
            <Microscope className="h-3.5 w-3.5 text-aqua-blue" />
            Investigate Incident
          </Link>
          <Link
            to="/decision-arena"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-2 text-xs font-semibold text-aqua-cyan transition-colors hover:bg-aqua-cyan/25"
          >
            <GitCompare className="h-3.5 w-3.5" />
            Open Decision Arena
          </Link>
          <Link
            to="/alerts"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-elevated px-3 py-2 text-xs font-medium text-aqua-ink transition-colors hover:border-aqua-amber/50 hover:text-aqua-amber"
          >
            <BellRing className="h-3.5 w-3.5 text-aqua-amber" />
            View Alerts
          </Link>
        </div>
      </div>

      {/* Six KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Active Incidents"
          value={activeIncidents.length}
          supportingText="1 Critical · 1 High · 1 Med"
          trendLabel="Demo queue"
          trendTone="critical"
          icon={AlertTriangle}
          accent="critical"
          provenance="SIMULATED"
          onClick={() => navigate("/incidents")}
        />
        <KpiCard
          label="Suspected Bursts"
          value={2}
          supportingText="Primary: P-104 (91% conf.)"
          trendLabel="Central Main"
          trendTone="warning"
          icon={Radar}
          accent="amber"
          provenance="ESTIMATED"
          onClick={() => navigate("/burst-detection")}
        />
        <KpiCard
          label="Estimated Water Loss"
          value={totalEstLossLps.toFixed(1)}
          unit="L/s"
          supportingText="~6.59 ML/day across 3 zones"
          trendLabel="Simulated delta"
          trendTone="warning"
          icon={Droplet}
          accent="blue"
          provenance="ESTIMATED"
          onClick={() => navigate("/decision-arena")}
        />
        <KpiCard
          label="Network Pressure Health"
          value="82"
          unit="%"
          supportingText="Avg 38.4 m vs 41.2 m base"
          trendLabel="-2.8 m sag"
          trendTone="info"
          icon={Gauge}
          accent="cyan"
          provenance="SIMULATED"
          onClick={() => navigate("/monitoring")}
        />
        <KpiCard
          label="Critical Facilities at Risk"
          value={facilitiesAtRisk.length}
          unit={`/ ${facilities.length}`}
          supportingText="Central Public School sag"
          trendLabel="Hospital OK"
          trendTone="healthy"
          icon={Building2}
          accent="emerald"
          provenance="SIMULATED"
          onClick={() => navigate("/critical-facilities")}
        />
        <KpiCard
          label="Open Engineer Actions"
          value={openActionsCount}
          supportingText="1 unack alert · 3 repairs"
          trendLabel="Review queue"
          trendTone="info"
          icon={Wrench}
          accent="blue"
          provenance="MANUAL"
          onClick={() => navigate("/repair-management")}
        />
      </div>

      {/* Main Grid: Network Overview + Incident Intelligence */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Panel
          title="Network Topology Overview"
          subtitle="Interactive preview of Mysuru Demo Zone 01 (click any asset or open full map)"
          className="xl:col-span-7"
          actions={
            <div className="flex items-center gap-2">
              <InpUploadButton label="Upload .inp" variant="secondary" />
              <Link
                to="/network-map"
                className="inline-flex items-center gap-1 font-mono text-[10.5px] uppercase tracking-[0.08em] text-aqua-cyan hover:underline"
              >
                Full Engineering Map <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          }
        >
          <NetworkSchematic
            compact
            heightClassName="h-[340px]"
            showControls={false}
            highlightPipeIds={["P-104"]}
            highlightNodeIds={["J-210", "J-206"]}
            onSelectAsset={(asset) =>
              navigate(`/network-map?asset=${encodeURIComponent(asset.id)}`)
            }
          />
        </Panel>

        <Panel
          title="Incident Intelligence"
          subtitle="Prioritised suspected failures (illustrative demo ranking)"
          className="xl:col-span-5"
          actions={<ProvenanceBadge provenance="SIMULATED" compact />}
        >
          <div className="space-y-2.5">
            {incidents.map((inc) => {
              const sevTone =
                inc.severity === "Critical"
                  ? "critical"
                  : inc.severity === "High"
                    ? "warning"
                    : inc.severity === "Medium"
                      ? "info"
                      : "healthy";

              return (
                <button
                  key={inc.id}
                  type="button"
                  onClick={() => {
                    setSelectedIncidentId(inc.id);
                    navigate("/incident-analysis");
                  }}
                  className="w-full rounded-lg border border-aqua-line bg-aqua-deep/60 p-3 text-left transition-colors hover:border-aqua-cyan/45 hover:bg-aqua-elevated/70"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-aqua-cyan">
                        {inc.id}
                      </span>
                      <span className="rounded bg-aqua-elevated px-1.5 py-0.5 font-mono text-[10px] text-aqua-ink">
                        {inc.suspectedPipeId}
                      </span>
                      <StatusPill tone={sevTone}>{inc.severity}</StatusPill>
                    </div>
                    <span className="numeric font-mono text-[11px] font-semibold text-aqua-ink">
                      {inc.confidencePct}% conf.
                    </span>
                  </div>

                  <p className="mt-1.5 text-[12.5px] font-medium text-aqua-ink">
                    {inc.title}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-aqua-muted">
                    {inc.location}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-aqua-line/50 pt-2 text-[11px]">
                    <span className="text-aqua-muted">
                      {inc.estimatedImpactSummary}
                    </span>
                    <StatusPill tone="neutral">{inc.status}</StatusPill>
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>
      </div>

      {/* Pressure Overview + Critical Infrastructure + Recent Activity */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Panel
          title="Simulated Network Pressure Overview"
          subtitle="Network-wide average vs expected baseline & protected hospital node J-210 (m head)"
          className="lg:col-span-5"
          actions={<ProvenanceBadge provenance="SIMULATED" compact />}
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={DEMO_OVERVIEW_PRESSURE_SERIES}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="simPressureGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16C7D9" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#16C7D9" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1E334D" strokeDasharray="3 3" />
                <XAxis
                  dataKey="time"
                  stroke="#8FA3B8"
                  fontSize={10}
                  tickLine={false}
                />
                <YAxis
                  stroke="#8FA3B8"
                  fontSize={10}
                  domain={[28, 48]}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0D1B2A",
                    borderColor: "#1E334D",
                    borderRadius: "8px",
                    fontSize: "11px",
                    color: "#F4F7FB",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Area
                  type="monotone"
                  dataKey="baselineAvgM"
                  name="Baseline Expected (m)"
                  stroke="#328BFF"
                  strokeDasharray="4 4"
                  fill="none"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="simulatedAvgM"
                  name="Simulated Avg (m)"
                  stroke="#16C7D9"
                  fill="url(#simPressureGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="hospitalNodeM"
                  name="J-210 Hospital (m)"
                  stroke="#35C98A"
                  fill="none"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Critical Infrastructure Protection"
          subtitle="Fictional demo facilities mapped to hydraulic nodes"
          className="lg:col-span-4"
          actions={
            <Link
              to="/critical-facilities"
              className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-cyan hover:underline"
            >
              View All
            </Link>
          }
        >
          <div className="space-y-2.5">
            {facilities.slice(0, 4).map((fac) => {
              const margin = (
                fac.currentPressureM - fac.minRequiredPressureM
              ).toFixed(1);
              return (
                <div
                  key={fac.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-medium text-aqua-ink">
                      {fac.name}
                    </p>
                    <p className="font-mono text-[10.5px] text-aqua-muted">
                      Node {fac.connectedNodeId} · Min {fac.minRequiredPressureM} m
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="numeric font-mono text-xs font-bold text-aqua-ink">
                      {fac.currentPressureM} m{" "}
                      <span
                        className={cn(
                          "text-[10px]",
                          fac.protectionStatus === "Protected"
                            ? "text-aqua-emerald"
                            : "text-aqua-amber",
                        )}
                      >
                        (+{margin} m)
                      </span>
                    </p>
                    <StatusPill
                      tone={
                        fac.protectionStatus === "Protected"
                          ? "healthy"
                          : "warning"
                      }
                      className="mt-1"
                    >
                      {fac.protectionStatus}
                    </StatusPill>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        <Panel
          title="Recent Simulated Activity"
          subtitle="Demo event log across intelligence & response modules"
          className="lg:col-span-3"
          actions={<Activity className="h-4 w-4 text-aqua-cyan" />}
        >
          <div className="space-y-2.5">
            {activity.slice(0, 5).map((ev) => (
              <Link
                key={ev.id}
                to={ev.route}
                className="block rounded-md border border-aqua-line/70 bg-aqua-deep/50 p-2.5 transition-colors hover:border-aqua-cyan/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-aqua-cyan">
                    {ev.type}
                  </span>
                  <span className="font-mono text-[9.5px] text-aqua-muted">
                    {ev.timestamp}
                  </span>
                </div>
                <p className="mt-1 text-[12px] font-medium text-aqua-ink">
                  {ev.title}
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-aqua-muted">
                  {ev.detail}
                </p>
              </Link>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
