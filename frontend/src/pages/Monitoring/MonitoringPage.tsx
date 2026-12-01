import { useMemo, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, WifiOff } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import DataTable, { type TableColumn } from "@/components/ui/DataTable";
import KpiCard from "@/components/ui/KpiCard";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { Sensor, SensorStatus } from "@/types/aquapilot";

type StatusFilter = "All" | SensorStatus;

export default function MonitoringPage() {
  const { sensors } = useAquaPilot();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [paramFilter, setParamFilter] = useState<"All" | "Pressure" | "Flow">("All");
  const [query, setQuery] = useState("");
  const [selectedSensorId, setSelectedSensorId] = useState<string>(
    sensors[0]?.id ?? "SNS-P105",
  );

  const filteredSensors = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sensors.filter((s) => {
      if (statusFilter !== "All" && s.status !== statusFilter) return false;
      if (paramFilter !== "All" && s.parameter !== paramFilter) return false;
      if (
        q &&
        !s.id.toLowerCase().includes(q) &&
        !s.connectedNodeId.toLowerCase().includes(q) &&
        !s.zone.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [sensors, statusFilter, paramFilter, query]);

  const selectedSensor =
    sensors.find((s) => s.id === selectedSensorId) ?? filteredSensors[0] ?? sensors[0];

  const counts = useMemo(
    () => ({
      normal: sensors.filter((s) => s.status === "Normal").length,
      warning: sensors.filter((s) => s.status === "Warning").length,
      critical: sensors.filter((s) => s.status === "Critical").length,
      offline: sensors.filter((s) => s.status === "Offline").length,
    }),
    [sensors],
  );

  const columns: TableColumn<Sensor>[] = [
    {
      key: "id",
      header: "Sensor ID",
      sortValue: (s) => s.id,
      render: (s) => (
        <span className="font-mono text-xs font-semibold text-aqua-cyan">
          {s.id}
        </span>
      ),
    },
    {
      key: "node",
      header: "Connected Node",
      sortValue: (s) => s.connectedNodeId,
      render: (s) => (
        <div>
          <span className="font-mono text-xs text-aqua-ink">
            {s.connectedNodeId}
          </span>
          <span className="block text-[11px] text-aqua-muted">{s.zone}</span>
        </div>
      ),
    },
    {
      key: "parameter",
      header: "Parameter",
      sortValue: (s) => s.parameter,
      render: (s) => <span className="text-xs text-aqua-ink">{s.parameter}</span>,
    },
    {
      key: "value",
      header: "Current (Sim)",
      align: "right",
      sortValue: (s) => s.currentValue ?? -999,
      render: (s) => (
        <span className="numeric font-mono text-xs font-bold text-aqua-ink">
          {s.currentValue !== null ? `${s.currentValue} ${s.unit}` : "—"}
        </span>
      ),
    },
    {
      key: "range",
      header: "Normal Range",
      align: "right",
      render: (s) => (
        <span className="numeric font-mono text-xs text-aqua-muted">
          {s.normalMin}–{s.normalMax} {s.unit}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => s.status,
      render: (s) => {
        const tone =
          s.status === "Critical"
            ? "critical"
            : s.status === "Warning"
              ? "warning"
              : s.status === "Offline"
                ? "neutral"
                : "healthy";
        return (
          <StatusPill tone={tone} dot>
            {s.status}
          </StatusPill>
        );
      },
    },
    {
      key: "last",
      header: "Last Observation",
      render: (s) => (
        <span className="font-mono text-[11px] text-aqua-muted">
          {s.lastObservation}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Command · Synthetic Telemetry Explorer"
        title="Live Monitoring (Simulated Observations)"
        description="Inspect simulated pressure and flow sensor streams, abnormal observations, and baseline envelopes. Values shown are synthetic demonstration telemetry—not live municipal IoT feeds."
        actions={<ProvenanceBadge provenance="SIMULATED" />}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Normal Sensors"
          value={counts.normal}
          supportingText="Within expected hydraulic envelope"
          icon={CheckCircle2}
          accent="emerald"
          provenance="SIMULATED"
        />
        <KpiCard
          label="Warning Excursions"
          value={counts.warning}
          supportingText="Civic Core & South Sector sag"
          icon={Activity}
          accent="amber"
          provenance="SIMULATED"
        />
        <KpiCard
          label="Critical Observations"
          value={counts.critical}
          supportingText="SNS-P105, SNS-P104, SNS-F104"
          icon={AlertTriangle}
          accent="critical"
          provenance="SIMULATED"
        />
        <KpiCard
          label="Offline Sensors"
          value={counts.offline}
          supportingText="SNS-P107 simulated timeout"
          icon={WifiOff}
          accent="blue"
          provenance="SIMULATED"
        />
      </div>

      {/* Filters + Chart + Table */}
      <Panel
        title={`Selected Sensor Trend: ${selectedSensor.id} (${selectedSensor.connectedNodeId} · ${selectedSensor.parameter})`}
        subtitle={`Simulated readings vs expected diurnal baseline (${selectedSensor.unit}) — click any sensor row below to inspect`}
        actions={<ProvenanceBadge provenance="SIMULATED" compact />}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-aqua-muted">
              Zone: <strong className="text-aqua-ink">{selectedSensor.zone}</strong>
            </span>
            <span className="font-mono text-aqua-muted">
              Normal Band:{" "}
              <strong className="text-aqua-ink">
                {selectedSensor.normalMin}–{selectedSensor.normalMax}{" "}
                {selectedSensor.unit}
              </strong>
            </span>
          </div>
          <StatusPill
            tone={
              selectedSensor.status === "Critical"
                ? "critical"
                : selectedSensor.status === "Warning"
                  ? "warning"
                  : selectedSensor.status === "Offline"
                    ? "neutral"
                    : "healthy"
            }
            dot
          >
            {selectedSensor.status}
          </StatusPill>
        </div>

        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={selectedSensor.history}
              margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
            >
              <CartesianGrid stroke="#1E334D" strokeDasharray="3 3" />
              <XAxis dataKey="time" stroke="#8FA3B8" fontSize={11} />
              <YAxis stroke="#8FA3B8" fontSize={11} domain={["auto", "auto"]} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0D1B2A",
                  borderColor: "#1E334D",
                  borderRadius: "8px",
                  fontSize: "11.5px",
                  color: "#F4F7FB",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <ReferenceLine
                y={selectedSensor.normalMin}
                stroke="#F5B942"
                strokeDasharray="4 4"
                label={{
                  value: "Min Normal",
                  fill: "#F5B942",
                  fontSize: 10,
                  position: "insideBottomLeft",
                }}
              />
              <Line
                type="monotone"
                dataKey="expectedBaseline"
                name={`Expected Baseline (${selectedSensor.unit})`}
                stroke="#328BFF"
                strokeDasharray="4 4"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="simulatedValue"
                name={`Simulated Observation (${selectedSensor.unit})`}
                stroke={
                  selectedSensor.status === "Critical" ? "#F05D64" : "#16C7D9"
                }
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel
        title="Sensor Inventory & Observation Status"
        subtitle="Filter by status, parameter, or search by sensor / node ID"
      >
        <div className="mb-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(["All", "Normal", "Warning", "Critical", "Offline"] as StatusFilter[]).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    statusFilter === st
                      ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                      : "border-aqua-line bg-aqua-deep text-aqua-muted hover:text-aqua-ink"
                  }`}
                >
                  {st}
                </button>
              ),
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by sensor parameter"
              value={paramFilter}
              onChange={(e) =>
                setParamFilter(e.target.value as "All" | "Pressure" | "Flow")
              }
              className="h-8 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              <option value="All">All Parameters</option>
              <option value="Pressure">Pressure (m)</option>
              <option value="Flow">Flow (L/s)</option>
            </select>

            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sensor or node..."
              aria-label="Search sensors"
              className="h-8 w-56 rounded-md border border-aqua-line bg-aqua-deep px-3 text-xs text-aqua-ink placeholder:text-aqua-muted/70 focus:border-aqua-cyan focus:outline-none"
            />
          </div>
        </div>

        <DataTable
          rows={filteredSensors}
          columns={columns}
          rowKey={(s) => s.id}
          selectedRowKey={selectedSensor.id}
          onRowClick={(s) => setSelectedSensorId(s.id)}
        />
      </Panel>
    </div>
  );
}
