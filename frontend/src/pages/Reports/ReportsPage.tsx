import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";
import {
  DEMO_OVERVIEW_PRESSURE_SERIES,
  DEMO_REPORTS_MONTHLY,
} from "@/data/demo/operationsData";

const SEVERITY_COLORS: Record<string, string> = {
  Critical: "#F05D64",
  High: "#F5B942",
  Medium: "#16C7D9",
  Low: "#35C98A",
};

export default function ReportsPage() {
  const { incidents, repairs } = useAquaPilot();

  const severityDistribution = (["Critical", "High", "Medium", "Low"] as const).map(
    (sev) => ({
      name: sev,
      value: incidents.filter((i) => i.severity === sev).length,
      color: SEVERITY_COLORS[sev],
    }),
  );

  const completedRepairs = repairs.filter((r) => r.status === "Completed").length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Assurance · Illustrative Engineering Analytics"
        title="Reports & Performance Trends"
        description="Illustrative demonstration analytics summarizing incident frequency, estimated water loss, pressure stability, repair completion, and response intervals."
        actions={<ProvenanceBadge provenance="SIMULATED" />}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-aqua-line bg-aqua-panel p-4">
          <p className="font-mono text-[10px] uppercase text-aqua-muted">
            6-Month Demo Incidents
          </p>
          <p className="numeric mt-1.5 font-mono text-2xl font-bold text-aqua-ink">
            37
          </p>
          <p className="mt-1 text-xs text-aqua-muted">
            34 resolved · 3 active (Illustrative)
          </p>
        </div>
        <div className="rounded-lg border border-aqua-line bg-aqua-panel p-4">
          <p className="font-mono text-[10px] uppercase text-aqua-muted">
            Cumulative Est. Loss
          </p>
          <p className="numeric mt-1.5 font-mono text-2xl font-bold text-aqua-amber">
            57.5 ML
          </p>
          <p className="mt-1 text-xs text-aqua-muted">
            Simulated 6-month baseline total
          </p>
        </div>
        <div className="rounded-lg border border-aqua-line bg-aqua-panel p-4">
          <p className="font-mono text-[10px] uppercase text-aqua-muted">
            Repair Completion (Active Queue)
          </p>
          <p className="numeric mt-1.5 font-mono text-2xl font-bold text-aqua-emerald">
            {completedRepairs} / {repairs.length}
          </p>
          <p className="mt-1 text-xs text-aqua-muted">
            Live UI state from Repair Management
          </p>
        </div>
        <div className="rounded-lg border border-aqua-line bg-aqua-panel p-4">
          <p className="font-mono text-[10px] uppercase text-aqua-muted">
            Avg Simulated Response Time
          </p>
          <p className="numeric mt-1.5 font-mono text-2xl font-bold text-aqua-cyan">
            24 min
          </p>
          <p className="mt-1 text-xs text-aqua-emerald">
            -47% vs July demo baseline (46 min)
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Incident Trends & Repair Completion"
          subtitle="Monthly simulated incident counts vs resolved repairs"
          actions={<ProvenanceBadge provenance="SIMULATED" compact />}
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={DEMO_REPORTS_MONTHLY}>
                <CartesianGrid stroke="#1E334D" strokeDasharray="3 3" />
                <XAxis dataKey="month" stroke="#8FA3B8" fontSize={11} />
                <YAxis stroke="#8FA3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0D1B2A",
                    borderColor: "#1E334D",
                    borderRadius: "8px",
                    fontSize: "11.5px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar
                  dataKey="incidents"
                  name="Simulated Incidents"
                  fill="#328BFF"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="resolved"
                  name="Repairs Completed"
                  fill="#35C98A"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Estimated Water Loss Trend (ML)"
          subtitle="Illustrative monthly non-revenue water loss from burst events"
          actions={<ProvenanceBadge provenance="ESTIMATED" compact />}
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={DEMO_REPORTS_MONTHLY}>
                <defs>
                  <linearGradient id="lossGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F5B942" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#F5B942" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#1E334D" strokeDasharray="3 3" />
                <XAxis dataKey="month" stroke="#8FA3B8" fontSize={11} />
                <YAxis stroke="#8FA3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0D1B2A",
                    borderColor: "#1E334D",
                    borderRadius: "8px",
                    fontSize: "11.5px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Area
                  type="monotone"
                  dataKey="estLossML"
                  name="Estimated Water Loss (ML)"
                  stroke="#F5B942"
                  fill="url(#lossGrad)"
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Network Pressure & Hospital Head Stability"
          subtitle="Simulated diurnal pressure trend (m)"
          actions={<ProvenanceBadge provenance="SIMULATED" compact />}
        >
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={DEMO_OVERVIEW_PRESSURE_SERIES}>
                <CartesianGrid stroke="#1E334D" strokeDasharray="3 3" />
                <XAxis dataKey="time" stroke="#8FA3B8" fontSize={11} />
                <YAxis stroke="#8FA3B8" fontSize={11} domain={[30, 46]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0D1B2A",
                    borderColor: "#1E334D",
                    borderRadius: "8px",
                    fontSize: "11.5px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Line
                  type="monotone"
                  dataKey="baselineAvgM"
                  name="Expected Baseline (m)"
                  stroke="#328BFF"
                  strokeDasharray="4 4"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="simulatedAvgM"
                  name="Simulated Avg (m)"
                  stroke="#16C7D9"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="hospitalNodeM"
                  name="Hospital Node J-210 (m)"
                  stroke="#35C98A"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <div className="grid gap-5 sm:grid-cols-2">
          <Panel
            title="Severity Distribution"
            subtitle="Current incident register breakdown"
          >
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={severityDistribution}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={3}
                  >
                    {severityDistribution.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D1B2A",
                      borderColor: "#1E334D",
                      borderRadius: "8px",
                      fontSize: "11.5px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel
            title="Response Time (min)"
            subtitle="Illustrative detection-to-acknowledgement"
          >
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={DEMO_REPORTS_MONTHLY}>
                  <CartesianGrid stroke="#1E334D" strokeDasharray="3 3" />
                  <XAxis dataKey="month" stroke="#8FA3B8" fontSize={10} />
                  <YAxis stroke="#8FA3B8" fontSize={10} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D1B2A",
                      borderColor: "#1E334D",
                      borderRadius: "8px",
                      fontSize: "11px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="avgResponseMin"
                    name="Avg Response (min)"
                    stroke="#16C7D9"
                    strokeWidth={2.5}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
