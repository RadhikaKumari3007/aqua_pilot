import { useState, type ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Database, FileUp, FolderUp, Info } from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import DataTable, { type TableColumn } from "@/components/ui/DataTable";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { useAquaPilot } from "@/context/AquaPilotContext";
import type { DatasetRecord } from "@/types/aquapilot";
import { validateInpFile } from "@/utils/inpValidator";

type AssetTab =
  | "datasets"
  | "pipelines"
  | "junctions"
  | "valves"
  | "reservoirs"
  | "sensors"
  | "facilities";

export default function DataManagementPage() {
  const {
    datasets,
    pipelines,
    junctions,
    valves,
    reservoirs,
    pumps,
    sensors,
    facilities,
    stageUploadedInpDataset,
  } = useAquaPilot();

  const [activeTab, setActiveTab] = useState<AssetTab>("datasets");
  const [uploadFeedback, setUploadFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const validation = await validateInpFile(file);
      if (!validation.ok) {
        setUploadFeedback({ ok: false, message: validation.message });
        return;
      }

      const assetEstimate =
        validation.junctionCount +
        validation.pipeCount +
        validation.valveCount +
        validation.reservoirCount +
        validation.pumpCount;

      stageUploadedInpDataset(
        validation.fileName,
        validation.summaryNotes,
        assetEstimate > 0 ? assetEstimate : validation.lineCount,
      );
      setUploadFeedback({ ok: true, message: validation.message });
    } catch {
      setUploadFeedback({
        ok: false,
        message: `Unable to read "${file.name}" locally.`,
      });
    } finally {
      e.target.value = "";
    }
  };

  const datasetColumns: TableColumn<DatasetRecord>[] = [
    {
      key: "name",
      header: "Dataset / File",
      sortValue: (d) => d.name,
      render: (d) => (
        <div>
          <span className="font-mono text-xs font-semibold text-aqua-ink">
            {d.name}
          </span>
          <span className="block text-[11px] text-aqua-muted">{d.notes}</span>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      sortValue: (d) => d.category,
      render: (d) => <span className="text-xs text-aqua-cyan">{d.category}</span>,
    },
    {
      key: "count",
      header: "Records",
      align: "right",
      sortValue: (d) => d.recordCount,
      render: (d) => (
        <span className="numeric font-mono text-xs">{d.recordCount}</span>
      ),
    },
    {
      key: "source",
      header: "Source",
      render: (d) => (
        <span className="text-xs text-aqua-muted">{d.sourceLabel}</span>
      ),
    },
    {
      key: "status",
      header: "Provenance / Status",
      sortValue: (d) => d.status,
      render: (d) => <ProvenanceBadge provenance={d.status} />,
    },
    {
      key: "updated",
      header: "Last Updated",
      render: (d) => (
        <span className="font-mono text-[11px] text-aqua-muted">
          {d.lastUpdated}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Assurance · Data Provenance & EPANET Staging"
        title="Data Management"
        description="Inspect network models, asset tables, sensor records, and critical facility constraints with explicit data-provenance classification."
        actions={
          <Link
            to="/network-data"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
          >
            <FolderUp className="h-3.5 w-3.5" />
            Open GIS Upload & Reconstruction
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      {/* EPANET .inp Upload Interface */}
      <Panel
        title="EPANET (.inp) Network Model Staging"
        subtitle="Select a local .inp file for client-side format check and staging (no backend hydraulic parsing in Phase 1)"
        actions={<FileUp className="h-4 w-4 text-aqua-cyan" />}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1 text-xs">
            <p className="font-medium text-aqua-ink">
              Upload EPANET ASCII Definition (.inp)
            </p>
            <p className="text-aqua-muted">
              Frontend validates file extension and presence of{" "}
              <code className="font-mono text-aqua-cyan">[JUNCTIONS]</code> /{" "}
              <code className="font-mono text-aqua-cyan">[PIPES]</code>{" "}
              sections before staging as{" "}
              <span className="font-mono text-aqua-amber">
                PENDING VALIDATION
              </span>
              .
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-aqua-cyan transition-colors hover:bg-aqua-cyan/25">
            <FileUp className="h-4 w-4" />
            <span>Select .inp File</span>
            <input
              type="file"
              accept=".inp"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        {uploadFeedback && (
          <div
            className={`mt-3 flex items-start gap-2 rounded-md border p-3 text-xs ${
              uploadFeedback.ok
                ? "border-aqua-emerald/40 bg-aqua-emerald/10 text-aqua-emerald"
                : "border-aqua-critical/40 bg-aqua-critical/10 text-aqua-critical"
            }`}
          >
            {uploadFeedback.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{uploadFeedback.message}</span>
          </div>
        )}
      </Panel>

      {/* Category Switcher */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ["datasets", `Datasets (${datasets.length})`],
            ["pipelines", `Pipelines (${pipelines.length})`],
            ["junctions", `Junctions (${junctions.length})`],
            ["valves", `Valves (${valves.length})`],
            ["reservoirs", `Reservoirs & Pumps (${reservoirs.length + pumps.length})`],
            ["sensors", `Sensors (${sensors.length})`],
            ["facilities", `Critical Facilities (${facilities.length})`],
          ] as [AssetTab, string][]
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`rounded-md border px-3 py-1.5 font-mono text-[11px] transition-colors ${
              activeTab === tab
                ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                : "border-aqua-line bg-aqua-panel text-aqua-muted hover:text-aqua-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <Panel
        title="Active Data Registry"
        subtitle="Every record carries explicit provenance (Imported, Simulated, Estimated, Manual, or Pending Validation)"
        actions={<Database className="h-4 w-4 text-aqua-cyan" />}
      >
        {activeTab === "datasets" && (
          <DataTable
            rows={datasets}
            columns={datasetColumns}
            rowKey={(d) => d.id}
          />
        )}

        {activeTab === "pipelines" && (
          <DataTable
            rows={pipelines}
            rowKey={(p) => p.id}
            columns={[
              {
                key: "id",
                header: "Pipe ID",
                sortValue: (p) => p.id,
                render: (p) => (
                  <span className="font-mono text-xs font-bold text-aqua-cyan">
                    {p.id}
                  </span>
                ),
              },
              {
                key: "nodes",
                header: "Start -> End",
                render: (p) => (
                  <span className="font-mono text-xs">
                    {p.startNodeId} {"->"} {p.endNodeId}
                  </span>
                ),
              },
              {
                key: "spec",
                header: "Length / Diameter / Material",
                render: (p) => (
                  <span className="text-xs text-aqua-muted">
                    {p.lengthM} m · {p.diameterMm} mm · {p.material}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: (p) => <span className="font-mono text-xs">{p.status}</span>,
              },
              {
                key: "prov",
                header: "Provenance",
                render: (p) => <ProvenanceBadge provenance={p.provenance} compact />,
              },
            ]}
          />
        )}

        {activeTab === "junctions" && (
          <DataTable
            rows={junctions}
            rowKey={(j) => j.id}
            columns={[
              {
                key: "id",
                header: "Junction ID",
                sortValue: (j) => j.id,
                render: (j) => (
                  <span className="font-mono text-xs font-bold text-aqua-cyan">
                    {j.id}
                  </span>
                ),
              },
              {
                key: "label",
                header: "Location / Zone",
                render: (j) => (
                  <span className="text-xs">
                    {j.label} ({j.zone})
                  </span>
                ),
              },
              {
                key: "elev",
                header: "Elevation",
                align: "right",
                render: (j) => (
                  <span className="numeric font-mono text-xs">
                    {j.elevationM} m
                  </span>
                ),
              },
              {
                key: "pressure",
                header: "Pressure (Sim)",
                align: "right",
                render: (j) => (
                  <span className="numeric font-mono text-xs">
                    {j.pressureM} m
                  </span>
                ),
              },
              {
                key: "prov",
                header: "Provenance",
                render: (j) => <ProvenanceBadge provenance={j.provenance} compact />,
              },
            ]}
          />
        )}

        {activeTab === "valves" && (
          <DataTable
            rows={valves}
            rowKey={(v) => v.id}
            columns={[
              {
                key: "id",
                header: "Valve ID",
                render: (v) => (
                  <span className="font-mono text-xs font-bold text-aqua-cyan">
                    {v.id}
                  </span>
                ),
              },
              {
                key: "pipe",
                header: "Pipe / Type",
                render: (v) => (
                  <span className="font-mono text-xs">
                    {v.pipeId} · {v.type} ({v.diameterMm} mm)
                  </span>
                ),
              },
              {
                key: "state",
                header: "State / Operability",
                render: (v) => (
                  <span className="font-mono text-xs">
                    {v.state} · {v.operability}
                  </span>
                ),
              },
              {
                key: "prov",
                header: "Provenance",
                render: (v) => <ProvenanceBadge provenance={v.provenance} compact />,
              },
            ]}
          />
        )}

        {activeTab === "reservoirs" && (
          <div className="space-y-4">
            <DataTable
              rows={reservoirs}
              rowKey={(r) => r.id}
              columns={[
                {
                  key: "id",
                  header: "Reservoir ID",
                  render: (r) => (
                    <span className="font-mono text-xs font-bold text-aqua-cyan">
                      {r.id}
                    </span>
                  ),
                },
                { key: "name", header: "Name", render: (r) => r.name },
                {
                  key: "head",
                  header: "Head / Outflow",
                  render: (r) => (
                    <span className="font-mono text-xs">
                      {r.headM} m · {r.outflowLps} L/s
                    </span>
                  ),
                },
                {
                  key: "prov",
                  header: "Provenance",
                  render: (r) => <ProvenanceBadge provenance={r.provenance} compact />,
                },
              ]}
            />
            <DataTable
              rows={pumps}
              rowKey={(p) => p.id}
              columns={[
                {
                  key: "id",
                  header: "Pump ID",
                  render: (p) => (
                    <span className="font-mono text-xs font-bold text-aqua-emerald">
                      {p.id}
                    </span>
                  ),
                },
                { key: "name", header: "Name", render: (p) => p.name },
                {
                  key: "gain",
                  header: "Head Gain / Flow",
                  render: (p) => (
                    <span className="font-mono text-xs">
                      +{p.headGainM} m · {p.flowLps} L/s
                    </span>
                  ),
                },
                {
                  key: "prov",
                  header: "Provenance",
                  render: (p) => <ProvenanceBadge provenance={p.provenance} compact />,
                },
              ]}
            />
          </div>
        )}

        {activeTab === "sensors" && (
          <DataTable
            rows={sensors}
            rowKey={(s) => s.id}
            columns={[
              {
                key: "id",
                header: "Sensor ID",
                render: (s) => (
                  <span className="font-mono text-xs font-bold text-aqua-cyan">
                    {s.id}
                  </span>
                ),
              },
              {
                key: "node",
                header: "Node / Parameter",
                render: (s) => (
                  <span className="font-mono text-xs">
                    {s.connectedNodeId} · {s.parameter}
                  </span>
                ),
              },
              {
                key: "val",
                header: "Current (Sim)",
                render: (s) => (
                  <span className="font-mono text-xs">
                    {s.currentValue !== null ? `${s.currentValue} ${s.unit}` : "Offline"}
                  </span>
                ),
              },
              {
                key: "prov",
                header: "Provenance",
                render: (s) => <ProvenanceBadge provenance={s.provenance} compact />,
              },
            ]}
          />
        )}

        {activeTab === "facilities" && (
          <DataTable
            rows={facilities}
            rowKey={(f) => f.id}
            columns={[
              {
                key: "name",
                header: "Facility",
                render: (f) => <span className="font-semibold">{f.name}</span>,
              },
              {
                key: "node",
                header: "Node",
                render: (f) => (
                  <span className="font-mono text-xs text-aqua-cyan">
                    {f.connectedNodeId}
                  </span>
                ),
              },
              {
                key: "min",
                header: "Min Head",
                render: (f) => (
                  <span className="font-mono text-xs">
                    {f.minRequiredPressureM} m
                  </span>
                ),
              },
              {
                key: "prov",
                header: "Provenance",
                render: (f) => <ProvenanceBadge provenance={f.provenance} compact />,
              },
            ]}
          />
        )}
      </Panel>
    </div>
  );
}
