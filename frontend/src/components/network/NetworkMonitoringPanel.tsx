import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  Activity,
  AlertTriangle,
  Database,
  Download,
  Play,
  Square,
  Upload,
  WifiOff,
} from "lucide-react";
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
import Panel from "@/components/aqua/Panel";
import StatusPill, { type PillTone } from "@/components/aqua/StatusPill";
import DataTable, { type TableColumn } from "@/components/ui/DataTable";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { Sensor } from "@/types/aquapilot";

export type TelemetrySource = "Demo Data" | "Virtual Stream" | "Uploaded CSV";

export interface TelemetryObservationRow {
  rowId: string;
  sensorId: string;
  timestamp: string;
  nodeId: string;
  pressureM: number | null;
  flowLps: number | null;
  source: TelemetrySource;
  quality: "Normal" | "Warning" | "Critical" | "Good" | "Estimated";
}

interface NetworkMonitoringPanelProps {
  initialNodeFilter?: string | null;
  onJumpToSimulation?: (targetId?: string) => void;
}

const STREAM_NODES = [
  { sensorId: "SNS-P105", nodeId: "J-105", basePressure: 24.8, baseFlow: 46.2 },
  { sensorId: "SNS-P104", nodeId: "J-104", basePressure: 31.4, baseFlow: 138.5 },
  { sensorId: "SNS-J206", nodeId: "J-206", basePressure: 30.8, baseFlow: 24.4 },
  { sensorId: "SNS-J210", nodeId: "J-210", basePressure: 40.1, baseFlow: 32.0 },
];

function buildInitialDemoRows(sensors: Sensor[]): TelemetryObservationRow[] {
  const pairedFlowByNode = new Map<string, number>();
  for (const s of sensors) {
    if (s.parameter === "Flow" && s.currentValue !== null) {
      pairedFlowByNode.set(s.connectedNodeId, s.currentValue);
    }
  }

  const rows: TelemetryObservationRow[] = [];
  for (const s of sensors) {
    const recentPts = s.history.slice(-3);
    recentPts.forEach((pt, idx) => {
      const pressureVal =
        s.parameter === "Pressure" ? pt.simulatedValue : null;
      const flowVal =
        s.parameter === "Flow"
          ? pt.simulatedValue
          : (pairedFlowByNode.get(s.connectedNodeId) ?? null);
      rows.push({
        rowId: `demo-${s.id}-${idx}`,
        sensorId: s.id,
        timestamp: pt.time,
        nodeId: s.connectedNodeId,
        pressureM: pressureVal,
        flowLps: flowVal,
        source: "Demo Data",
        quality:
          s.status === "Critical"
            ? "Critical"
            : s.status === "Warning"
              ? "Warning"
              : "Normal",
      });
    });
  }
  return rows.reverse();
}

function sourceTone(src: TelemetrySource): PillTone {
  switch (src) {
    case "Uploaded CSV":
      return "healthy";
    case "Virtual Stream":
      return "info";
    default:
      return "warning";
  }
}

function qualityTone(q: TelemetryObservationRow["quality"]): PillTone {
  switch (q) {
    case "Critical":
      return "critical";
    case "Warning":
      return "warning";
    case "Normal":
    case "Good":
      return "healthy";
    default:
      return "neutral";
  }
}

export default function NetworkMonitoringPanel({
  initialNodeFilter,
  onJumpToSimulation,
}: NetworkMonitoringPanelProps) {
  const { sensors } = useAquaPilot();
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const [rows, setRows] = useState<TelemetryObservationRow[]>(() =>
    buildInitialDemoRows(sensors),
  );
  const [streaming, setStreaming] = useState(false);
  const [streamStep, setStreamStep] = useState(0);
  const [nodeFilter, setNodeFilter] = useState<string>(initialNodeFilter ?? "ALL");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | TelemetrySource>("ALL");
  const [csvNotice, setCsvNotice] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  useEffect(() => {
    if (initialNodeFilter) {
      setNodeFilter(initialNodeFilter);
    }
  }, [initialNodeFilter]);

  // Virtual sensor simulator interval
  useEffect(() => {
    if (!streaming) return;
    const timer = window.setInterval(() => {
      setStreamStep((prev) => {
        const nextStep = prev + 1;
        const nowLabel = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        const newEntries: TelemetryObservationRow[] = STREAM_NODES.map(
          (n, idx) => {
            const wave = Math.sin(nextStep * 0.7 + idx) * 1.4;
            const pressure = Number((n.basePressure + wave).toFixed(2));
            const flow = Number((n.baseFlow - wave * 2.1).toFixed(2));
            const quality: TelemetryObservationRow["quality"] =
              pressure < 25 ? "Critical" : pressure < 30 ? "Warning" : "Normal";
            return {
              rowId: `virt-${Date.now()}-${n.sensorId}-${idx}`,
              sensorId: n.sensorId,
              timestamp: nowLabel,
              nodeId: n.nodeId,
              pressureM: pressure,
              flowLps: flow,
              source: "Virtual Stream",
              quality,
            };
          },
        );
        setRows((existing) => [...newEntries, ...existing].slice(0, 180));
        return nextStep;
      });
    }, 2000);

    return () => window.clearInterval(timer);
  }, [streaming]);

  const handleLoadDemoData = () => {
    setStreaming(false);
    setCsvError(null);
    setRows(buildInitialDemoRows(sensors));
    setCsvNotice(
      "Loaded sample demonstration pressure & flow sensor readings (labeled Demo Data).",
    );
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      "sensor_id,timestamp,node_id,pressure_m,flow_lps,quality",
      "SNS-CSV-01,2026-12-02 06:15,J-105,24.4,132.5,Critical",
      "SNS-CSV-01,2026-12-02 06:30,J-105,25.1,129.0,Critical",
      "SNS-CSV-02,2026-12-02 06:15,J-210,39.8,31.2,Good",
      "SNS-CSV-02,2026-12-02 06:30,J-210,40.3,30.8,Good",
      "SNS-CSV-03,2026-12-02 06:15,J-206,30.2,22.1,Warning",
      "SNS-CSV-03,2026-12-02 06:30,J-206,30.6,21.6,Warning",
    ].join("\n");
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "aquapilot_sample_sensor_readings.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCsvError(null);
    setCsvNotice(null);

    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        setCsvError(
          "CSV file must include a header row and at least one sensor reading row.",
        );
        return;
      }

      const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
      const findCol = (candidates: string[]) =>
        headers.findIndex((h) => candidates.some((c) => h.includes(c)));

      const idxSensor = findCol(["sensor_id", "sensor"]);
      const idxTime = findCol(["timestamp", "time", "date"]);
      const idxNode = findCol(["node_id", "node", "junction"]);
      const idxPressure = findCol(["pressure"]);
      const idxFlow = findCol(["flow"]);
      const idxQuality = findCol(["quality", "status"]);

      if (idxPressure === -1 && idxFlow === -1) {
        setCsvError(
          "CSV header must contain at least a 'pressure' or 'flow' column (e.g. sensor_id,timestamp,node_id,pressure_m,flow_lps,quality).",
        );
        return;
      }

      const imported: TelemetryObservationRow[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(",").map((c) => c.trim());
        const pRaw = idxPressure >= 0 ? Number(cols[idxPressure]) : NaN;
        const fRaw = idxFlow >= 0 ? Number(cols[idxFlow]) : NaN;
        const pressureM = Number.isFinite(pRaw) ? pRaw : null;
        const flowLps = Number.isFinite(fRaw) ? fRaw : null;
        if (pressureM === null && flowLps === null) continue;

        const qRaw = idxQuality >= 0 ? (cols[idxQuality] ?? "").toLowerCase() : "";
        const quality: TelemetryObservationRow["quality"] = qRaw.includes("crit")
          ? "Critical"
          : qRaw.includes("warn")
            ? "Warning"
            : qRaw.includes("est")
              ? "Estimated"
              : qRaw.includes("norm")
                ? "Normal"
                : "Good";

        imported.push({
          rowId: `csv-${Date.now()}-${i}`,
          sensorId:
            (idxSensor >= 0 && cols[idxSensor]) || `CSV-SNS-${i}`,
          timestamp:
            (idxTime >= 0 && cols[idxTime]) || `Row ${i}`,
          nodeId: (idxNode >= 0 && cols[idxNode]) || "J-105",
          pressureM,
          flowLps,
          source: "Uploaded CSV",
          quality,
        });
      }

      if (imported.length === 0) {
        setCsvError("No valid numeric pressure or flow rows found in CSV.");
        return;
      }

      setRows((prev) => [...imported, ...prev]);
      setNodeFilter("ALL");
      setSourceFilter("ALL");
      setCsvNotice(
        `Imported ${imported.length} observation rows from '${file.name}' (labeled Uploaded CSV).`,
      );
    } catch {
      setCsvError("Unable to read the selected CSV file.");
    }
  };

  const availableNodes = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) set.add(r.nodeId);
    return Array.from(set).sort();
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (nodeFilter !== "ALL" && r.nodeId !== nodeFilter) return false;
      if (sourceFilter !== "ALL" && r.source !== sourceFilter) return false;
      return true;
    });
  }, [rows, nodeFilter, sourceFilter]);

  const pressureSeries = useMemo(() => {
    return filteredRows
      .filter((r) => r.pressureM !== null)
      .slice(0, 24)
      .reverse()
      .map((r) => ({
        time: r.timestamp,
        pressure: r.pressureM,
        label: `${r.sensorId} (${r.nodeId})`,
      }));
  }, [filteredRows]);

  const flowSeries = useMemo(() => {
    return filteredRows
      .filter((r) => r.flowLps !== null)
      .slice(0, 24)
      .reverse()
      .map((r) => ({
        time: r.timestamp,
        flow: r.flowLps,
        label: `${r.sensorId} (${r.nodeId})`,
      }));
  }, [filteredRows]);

  const columns: TableColumn<TelemetryObservationRow>[] = [
    {
      key: "sensorId",
      header: "Sensor ID",
      sortValue: (r) => r.sensorId,
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-aqua-cyan">
          {r.sensorId}
        </span>
      ),
    },
    {
      key: "timestamp",
      header: "Timestamp",
      sortValue: (r) => r.timestamp,
      render: (r) => (
        <span className="font-mono text-[11px] text-aqua-muted">
          {r.timestamp}
        </span>
      ),
    },
    {
      key: "nodeId",
      header: "Node ID",
      sortValue: (r) => r.nodeId,
      render: (r) => (
        <span className="font-mono text-xs font-medium text-aqua-ink">
          {r.nodeId}
        </span>
      ),
    },
    {
      key: "pressureM",
      header: "Pressure",
      align: "right",
      sortValue: (r) => r.pressureM ?? -999,
      render: (r) => (
        <span className="numeric font-mono text-xs font-semibold text-aqua-ink">
          {r.pressureM !== null ? `${r.pressureM.toFixed(2)} m` : "—"}
        </span>
      ),
    },
    {
      key: "flowLps",
      header: "Flow",
      align: "right",
      sortValue: (r) => r.flowLps ?? -999,
      render: (r) => (
        <span className="numeric font-mono text-xs font-semibold text-aqua-ink">
          {r.flowLps !== null ? `${r.flowLps.toFixed(2)} L/s` : "—"}
        </span>
      ),
    },
    {
      key: "source",
      header: "Source",
      sortValue: (r) => r.source,
      render: (r) => (
        <StatusPill tone={sourceTone(r.source)}>{r.source}</StatusPill>
      ),
    },
    {
      key: "quality",
      header: "Data Quality",
      sortValue: (r) => r.quality,
      render: (r) => (
        <StatusPill tone={qualityTone(r.quality)} dot>
          {r.quality}
        </StatusPill>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Honest Telemetry Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-aqua-amber/40 bg-aqua-amber/10 px-4 py-2.5 text-xs text-aqua-amber">
        <span className="inline-flex items-center gap-2">
          <WifiOff className="h-4 w-4 shrink-0" />
          <strong>0 Physical SCADA / IoT Sensors Connected:</strong> Readings
          below are explicitly labeled as{" "}
          <span className="underline">Demo Data</span>,{" "}
          <span className="underline">Virtual Stream</span>, or user-{" "}
          <span className="underline">Uploaded CSV</span> observations.
        </span>
        <StatusPill tone={streaming ? "healthy" : "neutral"} dot>
          {streaming
            ? `Virtual Stream Active (${streamStep} ticks)`
            : "Virtual Stream Stopped"}
        </StatusPill>
      </div>

      {/* Monitoring Controls Bar */}
      <Panel
        title="Sensor Monitoring & Data Ingestion"
        subtitle="Start or stop virtual telemetry streaming, upload CSV pressure/flow observations, or load sample demo records"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStreaming((prev) => !prev)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3.5 font-mono text-xs font-semibold transition-colors ${
                streaming
                  ? "border-aqua-critical/50 bg-aqua-critical/15 text-aqua-critical hover:bg-aqua-critical/25"
                  : "border-aqua-emerald/50 bg-aqua-emerald/15 text-aqua-emerald hover:bg-aqua-emerald/25"
              }`}
            >
              {streaming ? (
                <>
                  <Square className="h-3.5 w-3.5" />
                  Stop Virtual Stream
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Start Virtual Stream
                </>
              )}
            </button>

            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleUploadCsv(e)}
              className="hidden"
              aria-label="Upload sensor CSV file"
            />
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 font-mono text-xs font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Readings CSV
            </button>

            <button
              type="button"
              onClick={handleLoadDemoData}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink hover:border-aqua-cyan/45 hover:text-aqua-cyan"
            >
              <Database className="h-3.5 w-3.5" />
              Load Sample Demo Data
            </button>

            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-[11px] text-aqua-muted hover:text-aqua-ink"
            >
              <Download className="h-3.5 w-3.5" />
              Sample CSV
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter monitoring by node ID"
              value={nodeFilter}
              onChange={(e) => setNodeFilter(e.target.value)}
              className="h-9 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              <option value="ALL">All Nodes ({availableNodes.length})</option>
              {availableNodes.map((n) => (
                <option key={n} value={n}>
                  Node {n}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter monitoring by data source"
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as "ALL" | TelemetrySource)
              }
              className="h-9 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              <option value="ALL">All Sources</option>
              <option value="Demo Data">Demo Data</option>
              <option value="Virtual Stream">Virtual Stream</option>
              <option value="Uploaded CSV">Uploaded CSV</option>
            </select>

            {onJumpToSimulation && (
              <button
                type="button"
                onClick={() => onJumpToSimulation()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-aqua-cyan/40 bg-aqua-panel px-3 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/15"
              >
                <Activity className="h-3.5 w-3.5" />
                Investigate in Simulation
              </button>
            )}
          </div>
        </div>

        {csvError && (
          <p className="mt-3 flex items-center gap-2 rounded border border-aqua-critical/45 bg-aqua-critical/10 p-2.5 text-xs text-aqua-critical">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{csvError}</span>
          </p>
        )}
        {csvNotice && (
          <p className="mt-3 rounded border border-aqua-emerald/40 bg-aqua-emerald/10 p-2.5 text-xs text-aqua-emerald">
            {csvNotice}
          </p>
        )}
      </Panel>

      {/* Two Separate Time-Series Graphs: Pressure & Flow */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Pressure Time-Series (m)"
          subtitle={
            nodeFilter === "ALL"
              ? "Recent pressure readings across filtered sensors"
              : `Filtered to Node ${nodeFilter}`
          }
          actions={<StatusPill tone="info">Pressure (m)</StatusPill>}
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={pressureSeries}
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
                  y={25}
                  stroke="#F5B942"
                  strokeDasharray="4 4"
                  label={{
                    value: "Min Threshold (25m)",
                    fill: "#F5B942",
                    fontSize: 10,
                    position: "insideBottomLeft",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="pressure"
                  name="Pressure (m)"
                  stroke="#22D3EE"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Flow Time-Series (L/s)"
          subtitle={
            nodeFilter === "ALL"
              ? "Separate flow profile across filtered sensors"
              : `Filtered to Node ${nodeFilter}`
          }
          actions={<StatusPill tone="healthy">Flow (L/s)</StatusPill>}
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={flowSeries}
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
                <Line
                  type="monotone"
                  dataKey="flow"
                  name="Flow (L/s)"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Telemetry Readings Table */}
      <Panel
        title="Sensor Observations Table"
        subtitle={`Showing ${filteredRows.length} observation rows with explicit Source & Data Quality provenance`}
      >
        <DataTable
          rows={filteredRows}
          columns={columns}
          rowKey={(r) => r.rowId}
          emptyTitle="No Matching Sensor Readings"
          emptyDescription="Click 'Start Virtual Stream', 'Upload Readings CSV', or 'Load Sample Demo Data' above."
        />
      </Panel>
    </div>
  );
}
