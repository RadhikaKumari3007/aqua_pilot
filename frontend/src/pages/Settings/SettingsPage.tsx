import { useState } from "react";
import { CheckCircle2, RotateCcw, Save } from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import InpUploadButton from "@/components/network/InpUploadButton";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { BackendHealthStatus } from "@/hooks/useBackendHealth";

interface SettingsPageProps {
  backendStatus: BackendHealthStatus;
}

export default function SettingsPage({ backendStatus }: SettingsPageProps) {
  const { networks, settings, updateSettings, resetDemoState } = useAquaPilot();
  const [savedNotice, setSavedNotice] = useState(false);

  const triggerSaved = () => {
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="System · Prototype Configuration"
        title="Platform Settings"
        description="Configure demonstration network defaults, critical facility minimum pressure thresholds, alert sensitivities, operator profile, and data-source behavior."
        actions={
          <div className="flex items-center gap-2">
            {savedNotice && (
              <StatusPill tone="healthy" dot>
                Settings Saved Locally
              </StatusPill>
            )}
            <button
              type="button"
              onClick={() => {
                resetDemoState();
                triggerSaved();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-1.5 font-mono text-[11px] text-aqua-muted hover:border-aqua-amber/50 hover:text-aqua-amber"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Demo State
            </button>
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Network Configuration */}
        <Panel
          title="Network Configuration"
          subtitle="Active demonstration topology & refresh interval"
        >
          <div className="space-y-4 text-xs">
            <div>
              <label className="mb-1 block font-mono text-[10.5px] uppercase text-aqua-muted">
                Active Demonstration Network
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={settings.activeNetworkId}
                  onChange={(e) => {
                    updateSettings({ activeNetworkId: e.target.value });
                    triggerSaved();
                  }}
                  className="h-9 flex-1 rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                >
                  {networks.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
                <InpUploadButton label="Stage .inp Model" variant="primary" />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[10.5px] uppercase text-aqua-muted">
                Simulated Telemetry Poll Interval (seconds)
              </label>
              <input
                type="number"
                min={5}
                max={300}
                value={settings.autoRefreshIntervalSec}
                onChange={(e) =>
                  updateSettings({
                    autoRefreshIntervalSec: Number(e.target.value) || 30,
                  })
                }
                className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
          </div>
        </Panel>

        {/* Critical Facility Constraints */}
        <Panel
          title="Critical Facility Constraints"
          subtitle="Minimum head (m) thresholds enforced in Decision Arena"
        >
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Hospitals (m)
              </label>
              <input
                type="number"
                step="0.5"
                value={settings.defaultMinHospitalPressureM}
                onChange={(e) =>
                  updateSettings({
                    defaultMinHospitalPressureM: Number(e.target.value) || 28,
                  })
                }
                className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Emergency Fac. (m)
              </label>
              <input
                type="number"
                step="0.5"
                value={settings.defaultMinEmergencyPressureM}
                onChange={(e) =>
                  updateSettings({
                    defaultMinEmergencyPressureM: Number(e.target.value) || 25,
                  })
                }
                className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Schools (m)
              </label>
              <input
                type="number"
                step="0.5"
                value={settings.defaultMinSchoolPressureM}
                onChange={(e) =>
                  updateSettings({
                    defaultMinSchoolPressureM: Number(e.target.value) || 20,
                  })
                }
                className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
          </div>
        </Panel>

        {/* Alert Preferences */}
        <Panel
          title="Alert Preferences"
          subtitle="Prototype deviation thresholds for simulated anomaly flags"
        >
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Pressure Drop Alert (m)
              </label>
              <input
                type="number"
                step="0.5"
                value={settings.pressureDeviationThresholdM}
                onChange={(e) =>
                  updateSettings({
                    pressureDeviationThresholdM: Number(e.target.value) || 5,
                  })
                }
                className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Flow Spike Threshold (%)
              </label>
              <input
                type="number"
                value={settings.flowSpikeThresholdPct}
                onChange={(e) =>
                  updateSettings({
                    flowSpikeThresholdPct: Number(e.target.value) || 25,
                  })
                }
                className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
          </div>
        </Panel>

        {/* User Profile */}
        <Panel
          title="Operator Profile"
          subtitle="Used for local demo acknowledgement & audit logs"
        >
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Operator Name
              </label>
              <input
                type="text"
                value={settings.operatorName}
                onChange={(e) =>
                  updateSettings({ operatorName: e.target.value })
                }
                className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Role / Unit
              </label>
              <input
                type="text"
                value={settings.operatorRole}
                onChange={(e) =>
                  updateSettings({ operatorRole: e.target.value })
                }
                className="h-9 w-full rounded-md border border-aqua-line bg-aqua-deep px-3 text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
          </div>
        </Panel>

        {/* Display Preferences */}
        <Panel
          title="Display Preferences"
          subtitle="UI provenance labeling and layout density"
        >
          <div className="space-y-3 text-xs">
            <label className="flex items-center justify-between rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2.5">
              <span>Show Data Provenance Badges (SIMULATED / ESTIMATED)</span>
              <input
                type="checkbox"
                checked={settings.showProvenanceBadges}
                onChange={(e) =>
                  updateSettings({ showProvenanceBadges: e.target.checked })
                }
                className="h-4 w-4 accent-aqua-cyan"
              />
            </label>
            <label className="flex items-center justify-between rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2.5">
              <span>Compact Table & Card Density</span>
              <input
                type="checkbox"
                checked={settings.compactDensity}
                onChange={(e) =>
                  updateSettings({ compactDensity: e.target.checked })
                }
                className="h-4 w-4 accent-aqua-cyan"
              />
            </label>
          </div>
        </Panel>

        {/* Data-Source Configuration */}
        <Panel
          title="Data-Source & API Configuration"
          subtitle="Phase 1 runs synthetic demo data; FastAPI /api/health checked live"
        >
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2.5">
              <span className="text-aqua-muted">Backend API Connection:</span>
              <StatusPill
                tone={
                  backendStatus.connectionState === "connected"
                    ? "healthy"
                    : "critical"
                }
                dot
              >
                {backendStatus.connectionState === "connected"
                  ? `Connected (${backendStatus.health?.service})`
                  : "Disconnected (Frontend Demo Mode)"}
              </StatusPill>
            </div>

            <div className="flex items-center justify-between rounded-md border border-aqua-line bg-aqua-deep/60 px-3 py-2.5">
              <span className="text-aqua-muted">Active Data Source Mode:</span>
              <span className="font-mono text-aqua-amber">
                {settings.dataSourceMode}
              </span>
            </div>

            <button
              type="button"
              onClick={triggerSaved}
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3.5 py-2 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
            >
              <Save className="h-3.5 w-3.5" />
              Save Prototype Preferences
            </button>

            {savedNotice && (
              <p className="inline-flex items-center gap-1.5 pl-2 text-aqua-emerald">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Applied to active browser session.
              </p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
