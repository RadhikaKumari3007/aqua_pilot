import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Droplets,
  GitCompare,
  HeartPulse,
  Info,
  MapPin,
  Microscope,
  Network,
  Radar,
  RefreshCw,
  Wrench,
} from "lucide-react";
import KpiCard from "@/components/ui/KpiCard";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { BackendHealthStatus } from "@/hooks/useBackendHealth";
import {
  networkIntelligenceApi,
  type NetworkOverviewResponse,
} from "@/services/networkIntelligenceApi";
import type { Severity } from "@/types/aquapilot";

interface OverviewPageProps {
  backendStatus: BackendHealthStatus;
}

function severityTone(severity: Severity): "critical" | "warning" | "info" {
  switch (severity) {
    case "Critical":
      return "critical";
    case "High":
    case "Medium":
      return "warning";
    default:
      return "info";
  }
}

function formatPriorityLabel(severity: Severity): string {
  switch (severity) {
    case "Critical":
      return "Urgent · High Impact";
    case "High":
      return "High Priority";
    case "Medium":
      return "Medium Priority";
    default:
      return "Low Priority";
  }
}

export default function OverviewPage({ backendStatus }: OverviewPageProps) {
  const navigate = useNavigate();
  const {
    activeNetwork,
    incidents,
    facilities,
    repairs,
    lastRefreshedAt,
    refreshDemoState,
    setSelectedIncidentId,
  } = useAquaPilot();

  const [networkOverview, setNetworkOverview] =
    useState<NetworkOverviewResponse | null>(null);

  useEffect(() => {
    let active = true;
    networkIntelligenceApi
      .getModel()
      .then((res) => {
        if (active) setNetworkOverview(res);
      })
      .catch(() => {
        if (active) setNetworkOverview(null);
      });
    return () => {
      active = false;
    };
  }, [lastRefreshedAt]);

  const activeIncidents = incidents.filter(
    (inc) => inc.status !== "Verified" && inc.status !== "Resolved",
  );
  const criticalCount = activeIncidents.filter(
    (inc) => inc.severity === "Critical",
  ).length;
  const highCount = activeIncidents.filter(
    (inc) => inc.severity === "High",
  ).length;

  const suspectedBurstPipes = new Set(
    activeIncidents
      .map((inc) => inc.suspectedPipeId)
      .filter((id) => Boolean(id)),
  );
  const topIncident = activeIncidents[0] ?? incidents[0];

  const openWorkOrders = repairs.filter(
    (rep) => rep.status !== "Completed",
  );
  const inFieldCount = openWorkOrders.filter(
    (rep) => rep.status !== "Queued",
  ).length;

  const supplyAvailabilityPct =
    networkOverview?.baseline?.supply_availability_pct;
  const converged = networkOverview?.baseline?.converged ?? false;
  const protectedFacilitiesCount = facilities.filter(
    (f) => f.protectionStatus === "Protected",
  ).length;

  const networkHealthValue =
    supplyAvailabilityPct !== undefined && supplyAvailabilityPct !== null
      ? `${supplyAvailabilityPct.toFixed(0)}%`
      : converged
        ? "Stable"
        : "Simulated";

  const networkHealthDetail =
    backendStatus.connectionState === "connected"
      ? `0 live sensors streaming · ${protectedFacilitiesCount}/${facilities.length} facilities protected (simulated)`
      : `Backend disconnected · ${protectedFacilitiesCount}/${facilities.length} facilities in demo state`;

  const prioritisedIncidents = [...activeIncidents].sort((a, b) => {
    const order: Record<Severity, number> = {
      Critical: 0,
      High: 1,
      Medium: 2,
      Low: 3,
    };
    return order[a.severity] - order[b.severity];
  });

  const handleViewIncident = (incidentId: string) => {
    setSelectedIncidentId(incidentId);
    navigate(`/incidents/${incidentId}`);
  };

  return (
    <div className="space-y-6">
      {/* Clean Municipal Header */}
      <header className="flex flex-col gap-4 border-b border-aqua-line pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-aqua-cyan">
              <Droplets className="h-3.5 w-3.5" />
              AquaPilot · Municipal Water Operations
            </span>
            <StatusPill tone="warning" dot>
              Demo Environment · Simulated Data
            </StatusPill>
            <StatusPill
              tone={
                backendStatus.connectionState === "connected"
                  ? "healthy"
                  : "critical"
              }
              dot
            >
              {backendStatus.connectionState === "connected"
                ? `Engine Connected · ${
                    networkOverview?.active_model?.readiness?.model_name ??
                    activeNetwork.zoneLabel
                  }`
                : "Engine Disconnected"}
            </StatusPill>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-aqua-ink sm:text-[26px]">
            Water Network Overview
          </h1>

          <p className="max-w-3xl text-sm leading-relaxed text-aqua-muted">
            Monitor active pipe incidents, field work orders, and simulated
            network health in one place. Hydraulic values are generated from the
            active simulation model (0 physical SCADA sensors streaming).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refreshDemoState}
            title="Refresh simulated incident state and backend hydraulic status"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-2 font-mono text-[11px] font-medium text-aqua-ink transition-colors hover:border-aqua-cyan/50 hover:text-aqua-cyan"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Overview
          </button>
          <span className="font-mono text-[10.5px] text-aqua-muted">
            Updated {lastRefreshedAt}
          </span>
        </div>
      </header>

      {/* Only 4 Important Summary Cards */}
      <section aria-label="Network Summary Metrics">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Active Incidents"
            value={activeIncidents.length}
            supportingText={`${criticalCount} Urgent · ${highCount} High priority`}
            trendLabel="View incidents"
            trendTone={criticalCount > 0 ? "critical" : "warning"}
            icon={AlertTriangle}
            accent="critical"
            provenance="SIMULATED"
            onClick={() => navigate("/incidents")}
          />

          <KpiCard
            label="Suspected Bursts"
            value={suspectedBurstPipes.size}
            supportingText={
              topIncident
                ? `Primary suspect: ${topIncident.suspectedPipeId} (${topIncident.confidencePct}% model confidence)`
                : "No suspected pipe bursts"
            }
            trendLabel="Inspect leaks"
            trendTone="warning"
            icon={Radar}
            accent="amber"
            provenance="ESTIMATED"
            onClick={() => navigate("/burst-detection")}
          />

          <KpiCard
            label="Open Engineer Work Orders"
            value={openWorkOrders.length}
            supportingText={`${inFieldCount} in field progress · ${openWorkOrders.length - inFieldCount} queued`}
            trendLabel="Manage orders"
            trendTone="info"
            icon={Wrench}
            accent="blue"
            provenance="MANUAL"
            onClick={() => navigate("/repair-management")}
          />

          <KpiCard
            label="Network Health"
            value={networkHealthValue}
            supportingText={networkHealthDetail}
            trendLabel={
              networkOverview?.baseline?.converged
                ? "Model converged"
                : "Simulated baseline"
            }
            trendTone={
              backendStatus.connectionState === "connected"
                ? "healthy"
                : "warning"
            }
            icon={HeartPulse}
            accent="emerald"
            provenance="SIMULATED"
            onClick={() => navigate("/network")}
          />
        </div>
      </section>

      {/* Main Attention-First Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Needs Your Attention */}
        <div className="lg:col-span-8">
          <Panel
            title="Needs Your Attention"
            subtitle="Priority incidents requiring review, crew coordination, or valve-plan selection"
            actions={
              <Link
                to="/incidents"
                className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-aqua-cyan hover:underline"
              >
                All Incidents <ArrowRight className="h-3 w-3" />
              </Link>
            }
          >
            {prioritisedIncidents.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg border border-aqua-emerald/35 bg-aqua-emerald/10 p-4 text-sm text-aqua-emerald">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span>
                  All reported network incidents are currently resolved or
                  verified.
                </span>
              </div>
            ) : (
              <div className="divide-y divide-aqua-line/70">
                {prioritisedIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-aqua-cyan">
                          {inc.id}
                        </span>
                        <StatusPill tone={severityTone(inc.severity)} dot>
                          {formatPriorityLabel(inc.severity)}
                        </StatusPill>
                        <StatusPill tone="neutral">{inc.status}</StatusPill>
                        <ProvenanceBadge provenance={inc.provenance} compact />
                      </div>

                      <p className="text-sm font-medium text-aqua-ink">
                        {inc.title}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-aqua-muted">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-aqua-cyan" />
                          {inc.location} ({inc.zone})
                        </span>
                        <span
                          title="Estimated by hydraulic model using simulated pressure and flow drops"
                          className="inline-flex items-center gap-1"
                        >
                          <Info className="h-3.5 w-3.5 text-aqua-muted" />
                          Suspected pipe {inc.suspectedPipeId} · ~
                          {inc.estimatedWaterLossLps.toFixed(1)} L/s estimated
                          loss
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <button
                        type="button"
                        onClick={() => handleViewIncident(inc.id)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3.5 py-2 text-xs font-semibold text-aqua-cyan transition-colors hover:bg-aqua-cyan/25 sm:w-auto"
                      >
                        View Incident
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        {/* Quick Actions + Data Transparency */}
        <div className="space-y-5 lg:col-span-4">
          <Panel
            title="Quick Actions"
            subtitle="Jump directly to common municipal operations"
          >
            <div className="space-y-2.5">
              <Link
                to="/network-map"
                className="flex items-start gap-3 rounded-lg border border-aqua-line bg-aqua-deep/75 p-3 transition-colors hover:border-aqua-cyan/55 hover:bg-aqua-elevated"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-aqua-cyan/30 bg-aqua-cyan/10 text-aqua-cyan">
                  <Network className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-aqua-ink">
                      View Network Map
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-aqua-muted" />
                  </div>
                  <p className="mt-0.5 text-xs text-aqua-muted">
                    Explore pipes, valves, reservoirs, and hydraulic models
                  </p>
                </div>
              </Link>

              <Link
                to="/incident-analysis"
                className="flex items-start gap-3 rounded-lg border border-aqua-line bg-aqua-deep/75 p-3 transition-colors hover:border-aqua-cyan/55 hover:bg-aqua-elevated"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-aqua-blue/30 bg-aqua-blue/10 text-aqua-blue">
                  <Microscope className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-aqua-ink">
                      Investigate Incident
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-aqua-muted" />
                  </div>
                  <p className="mt-0.5 text-xs text-aqua-muted">
                    Review leak evidence, affected streets, and timeline
                  </p>
                </div>
              </Link>

              <Link
                to="/repair-management"
                className="flex items-start gap-3 rounded-lg border border-aqua-line bg-aqua-deep/75 p-3 transition-colors hover:border-aqua-cyan/55 hover:bg-aqua-elevated"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-aqua-amber/30 bg-aqua-amber/10 text-aqua-amber">
                  <Wrench className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-aqua-ink">
                      Manage Work Orders
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-aqua-muted" />
                  </div>
                  <p className="mt-0.5 text-xs text-aqua-muted">
                    Assign field crews and monitor ongoing pipe repairs
                  </p>
                </div>
              </Link>

              <Link
                to="/decision-arena"
                className="flex items-start gap-3 rounded-lg border border-aqua-cyan/40 bg-aqua-cyan/10 p-3 transition-colors hover:border-aqua-cyan hover:bg-aqua-cyan/15"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-aqua-cyan/40 bg-aqua-cyan/15 text-aqua-cyan">
                  <GitCompare className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-aqua-cyan">
                      Compare Response Strategies
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-aqua-cyan" />
                  </div>
                  <p className="mt-0.5 text-xs text-aqua-muted">
                    Compare valve isolation options before shutting supply
                  </p>
                </div>
              </Link>
            </div>
          </Panel>

          <Panel
            title="Data Source Transparency"
            subtitle="Clear distinction between simulated, estimated, and live signals"
          >
            <ul className="space-y-2 text-xs text-aqua-muted">
              <li className="flex items-center justify-between gap-2">
                <span>Physical SCADA / IoT sensors</span>
                <span className="font-mono text-aqua-ink">0 streaming</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Hydraulic baseline &amp; burst values</span>
                <ProvenanceBadge provenance="SIMULATED" compact />
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Water loss &amp; customer impact</span>
                <ProvenanceBadge provenance="ESTIMATED" compact />
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Crew dispatches &amp; work orders</span>
                <ProvenanceBadge provenance="MANUAL" compact />
              </li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
