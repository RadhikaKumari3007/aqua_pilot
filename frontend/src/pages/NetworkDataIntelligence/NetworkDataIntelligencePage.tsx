import { useState, type ChangeEvent, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  FolderArchive,
  GitBranch,
  Info,
  Layers,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  ShieldAlert,
  UploadCloud,
  X,
} from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill, { type PillTone } from "@/components/aqua/StatusPill";
import ImportedAssetInspector from "@/components/network/ImportedAssetInspector";
import ImportedNetworkMap, {
  type ImportedSelectedItem,
} from "@/components/network/ImportedNetworkMap";
import DataTable, { type TableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/StateViews";
import { useAquaPilot } from "@/context/AquaPilotContext";
import { networkDataApi } from "@/services/networkDataApi";
import type { FieldStatus, LayerSummary } from "@/types/networkData";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<FieldStatus, PillTone> = {
  Available: "healthy",
  Missing: "critical",
  Inferred: "warning",
  "Needs verification": "warning",
  Invalid: "critical",
};

export default function NetworkDataIntelligencePage() {
  const navigate = useNavigate();
  const {
    importedDatasets,
    activeImportedBundle,
    selectImportedDataset,
    registerUploadedDataset,
    updateActiveImportedBundle,
    refreshImportedDatasets,
    setActiveMapDatasetId,
  } = useAquaPilot();

  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [datasetName, setDatasetName] = useState("");
  const [toleranceM, setToleranceM] = useState("1.5");
  const [declaredCrs, setDeclaredCrs] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [selectedMapItem, setSelectedMapItem] =
    useState<ImportedSelectedItem | null>(null);

  const appendFiles = (incoming: FileList | File[]) => {
    const arr = Array.from(incoming);
    if (arr.length === 0) return;
    setUploadError(null);
    setQueuedFiles((prev) => {
      const existingNames = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const unique = arr.filter((f) => !existingNames.has(`${f.name}:${f.size}`));
      return [...prev, ...unique];
    });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      appendFiles(e.dataTransfer.files);
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      appendFiles(e.target.files);
      e.target.value = "";
    }
  };

  const handleUpload = async () => {
    if (queuedFiles.length === 0) return;
    setUploading(true);
    setUploadError(null);
    setSelectedMapItem(null);

    try {
      const tol = Number(toleranceM);
      const bundle = await networkDataApi.uploadFiles({
        files: queuedFiles,
        datasetName: datasetName.trim() || undefined,
        spatialToleranceM: Number.isFinite(tol) && tol > 0 ? tol : 1.5,
        declaredCrs: declaredCrs.trim() || undefined,
      });
      registerUploadedDataset(bundle);
      setQueuedFiles([]);
      setDatasetName("");
      setDeclaredCrs("");
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to process GIS upload.",
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSelectExisting = async (datasetId: string) => {
    if (!datasetId) return;
    setUploadError(null);
    setSelectedMapItem(null);
    try {
      await selectImportedDataset(datasetId);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to load selected dataset.",
      );
    }
  };

  const handleConnectionReview = async (
    reviewId: string,
    decision: "approve" | "reject",
    selectedNodeId?: string,
  ) => {
    if (!activeImportedBundle) return;
    setReviewBusyId(reviewId);
    try {
      const updated = await networkDataApi.reviewConnection({
        datasetId: activeImportedBundle.summary.dataset_id,
        reviewId,
        decision,
        selectedNodeId,
      });
      updateActiveImportedBundle(updated);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to update connection review.",
      );
    } finally {
      setReviewBusyId(null);
    }
  };

  const layerColumns: TableColumn<LayerSummary>[] = [
    {
      key: "layer",
      header: "Layer / Source",
      sortValue: (l) => l.layer_name,
      render: (l) => (
        <div>
          <span className="font-mono text-xs font-bold text-aqua-cyan">
            {l.layer_name}
          </span>
          <span className="block text-[11px] text-aqua-muted">
            {l.source_file} ({l.format})
          </span>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      sortValue: (l) => l.inferred_role,
      render: (l) => (
        <StatusPill tone="info">{l.inferred_role}</StatusPill>
      ),
    },
    {
      key: "geom",
      header: "Geometries",
      render: (l) => (
        <span className="font-mono text-xs text-aqua-ink">
          {l.geometry_types.length > 0 ? l.geometry_types.join(", ") : "Tabular"}
        </span>
      ),
    },
    {
      key: "count",
      header: "Features",
      align: "right",
      sortValue: (l) => l.feature_count,
      render: (l) => (
        <span className="numeric font-mono text-xs font-semibold">
          {l.feature_count}
          {l.invalid_geometry_count > 0 && (
            <span className="ml-1 text-aqua-critical">
              ({l.invalid_geometry_count} invalid)
            </span>
          )}
        </span>
      ),
    },
    {
      key: "crs",
      header: "CRS Status",
      render: (l) => (
        <StatusPill
          tone={l.crs_status === "known" ? "healthy" : "critical"}
          dot
        >
          {l.crs_epsg ?? l.crs_status.toUpperCase()}
        </StatusPill>
      ),
    },
    {
      key: "cols",
      header: "Attribute Columns",
      render: (l) => (
        <span className="block max-w-[260px] truncate font-mono text-[11px] text-aqua-muted">
          {l.attribute_columns.length > 0
            ? l.attribute_columns.join(", ")
            : "None"}
        </span>
      ),
    },
  ];

  const readiness = activeImportedBundle?.readiness ?? null;
  const topology = activeImportedBundle?.topology ?? null;
  const summary = activeImportedBundle?.summary ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Assurance · Milestone 2 GIS Ingestion & Reconstruction"
        title="Network Data Intelligence"
        description="Upload municipal GIS water-infrastructure files, inspect extracted layers and CRS validity, reconstruct pipe-to-node connectivity, and audit hydraulic readiness."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {importedDatasets.length > 0 && (
              <select
                aria-label="Select imported GIS dataset"
                value={summary?.dataset_id ?? ""}
                onChange={(e) => void handleSelectExisting(e.target.value)}
                className="h-9 rounded-md border border-aqua-line bg-aqua-panel px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              >
                <option value="" disabled>
                  Select stored dataset ({importedDatasets.length})...
                </option>
                {importedDatasets.map((ds) => (
                  <option key={ds.dataset_id} value={ds.dataset_id}>
                    {ds.dataset_name} · {ds.pipeline_count} pipes ({ds.dataset_id})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => void refreshImportedDatasets()}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 font-mono text-[11px] text-aqua-muted hover:border-aqua-cyan/40 hover:text-aqua-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync List
            </button>
          </div>
        }
      />

      {/* Upload Workspace + Format Support Guide */}
      <div className="grid gap-5 xl:grid-cols-12">
        <Panel
          title="Upload Water Infrastructure GIS Files"
          subtitle="Supports multi-file uploads or a single ZIP archive containing multiple layers"
          className="xl:col-span-8"
          actions={<FolderArchive className="h-4 w-4 text-aqua-cyan" />}
        >
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={cn(
              "flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-5 py-7 text-center transition-colors",
              dragOver
                ? "border-aqua-cyan bg-aqua-cyan/10"
                : "border-aqua-line bg-aqua-deep/60 hover:border-aqua-cyan/50",
            )}
          >
            <UploadCloud className="h-8 w-8 text-aqua-cyan" />
            <p className="mt-2.5 text-sm font-semibold text-aqua-ink">
              Drag & drop GIS / tabular infrastructure files here
            </p>
            <p className="mt-1 max-w-xl text-xs text-aqua-muted">
              GeoJSON (.geojson, .json), zipped Shapefile (.zip with .shp/.shx/.dbf/.prj),
              KML (.kml), GeoPackage (.gpkg), or CSV/XLSX asset registers.
            </p>
            <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-aqua-cyan hover:bg-aqua-cyan/25">
              <span>Browse Files</span>
              <input
                type="file"
                multiple
                accept=".geojson,.json,.zip,.kml,.gpkg,.csv,.xlsx,.dwg,.dxf,.pdf"
                onChange={handleFileInput}
                className="sr-only"
              />
            </label>
          </div>

          {/* Upload Parameters */}
          <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs">
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Dataset Name (Optional)
              </label>
              <input
                type="text"
                value={datasetName}
                onChange={(e) => setDatasetName(e.target.value)}
                placeholder="e.g. Zone 4 Mains & Valves"
                className="h-8 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 text-xs text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Endpoint Match Tolerance (m)
              </label>
              <input
                type="number"
                step="0.25"
                min="0.1"
                max="50"
                value={toleranceM}
                onChange={(e) => setToleranceM(e.target.value)}
                className="h-8 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted">
                Declared CRS Override (Optional)
              </label>
              <input
                type="text"
                value={declaredCrs}
                onChange={(e) => setDeclaredCrs(e.target.value)}
                placeholder="e.g. EPSG:32643 (leave blank to auto-read)"
                className="h-8 w-full rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink placeholder:text-aqua-muted/60 focus:border-aqua-cyan focus:outline-none"
              />
            </div>
          </div>

          {/* Queued Files */}
          {queuedFiles.length > 0 && (
            <div className="mt-4 space-y-2 rounded-lg border border-aqua-line bg-aqua-deep/60 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] uppercase text-aqua-cyan">
                  Staged for Processing ({queuedFiles.length} file
                  {queuedFiles.length > 1 ? "s" : ""})
                </span>
                <button
                  type="button"
                  onClick={() => setQueuedFiles([])}
                  className="font-mono text-[10.5px] text-aqua-muted hover:text-aqua-ink"
                >
                  Clear All
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {queuedFiles.map((f) => (
                  <span
                    key={`${f.name}:${f.size}`}
                    className="inline-flex items-center gap-1.5 rounded border border-aqua-line bg-aqua-panel px-2.5 py-1 font-mono text-[11px] text-aqua-ink"
                  >
                    <span>{f.name}</span>
                    <span className="text-aqua-muted">
                      ({(f.size / 1024).toFixed(1)} KB)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setQueuedFiles((prev) =>
                          prev.filter((x) => x !== f),
                        )
                      }
                      aria-label={`Remove ${f.name}`}
                      className="text-aqua-muted hover:text-aqua-critical"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => void handleUpload()}
                  className="inline-flex items-center gap-2 rounded-md border border-aqua-cyan/50 bg-aqua-cyan/20 px-4 py-2 font-mono text-xs font-semibold text-aqua-cyan hover:bg-aqua-cyan/30 disabled:opacity-50"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Ingesting & Reconstructing...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Process & Reconstruct Network</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {uploadError && (
            <div
              role="alert"
              className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-aqua-critical/45 bg-aqua-critical/10 p-3 text-xs"
            >
              <div className="flex items-start gap-2 text-aqua-critical">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Ingestion Failed</p>
                  <p className="mt-0.5 text-aqua-ink">{uploadError}</p>
                </div>
              </div>
              {queuedFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleUpload()}
                  className="shrink-0 rounded border border-aqua-critical/50 px-2.5 py-1 font-mono text-[10.5px] text-aqua-critical hover:bg-aqua-critical/20"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </Panel>

        <Panel
          title="Supported Formats & Boundaries"
          subtitle="Real parser capabilities in Milestone 2"
          className="xl:col-span-4"
          actions={<FileSpreadsheet className="h-4 w-4 text-aqua-amber" />}
        >
          <div className="space-y-3 text-xs">
            <ul className="space-y-1.5 text-aqua-muted">
              <li>
                <strong className="text-aqua-emerald">Supported:</strong>{" "}
                GeoJSON (`.geojson`, `.json`), zipped Shapefile (`.zip` with
                `.shp/.shx/.dbf` + `.prj`), KML (`.kml`), GeoPackage (`.gpkg`),
                CSV & XLSX asset registers.
              </li>
              <li>
                <strong className="text-aqua-critical">Unsupported in M2:</strong>{" "}
                AutoCAD <code className="font-mono">.dwg</code>,{" "}
                <code className="font-mono">.dxf</code>, and{" "}
                <code className="font-mono">.pdf</code> engineering drawings
                require conversion (e.g. via QGIS) before upload.
              </li>
              <li>
                <strong className="text-aqua-cyan">Strict Integrity:</strong>{" "}
                Unknown CRS are never silently assumed; crossing lines never
                auto-connect without shared endpoints or explicit node IDs.
              </li>
            </ul>

            <div className="rounded-md border border-aqua-amber/35 bg-aqua-amber/10 p-2.5 text-[11px] text-aqua-muted">
              <strong className="text-aqua-amber">Future Integration Ready:</strong>{" "}
              Structured for EPANET `.inp`, WaterGEMS exports, historical SCADA
              CSV streams, and repair logs.
            </div>
          </div>
        </Panel>
      </div>

      {/* Results Area */}
      {!activeImportedBundle || !readiness || !topology || !summary ? (
        <EmptyState
          title="No Imported GIS Dataset Selected"
          description="Upload a GeoJSON, zipped Shapefile, KML, GeoPackage, or CSV/XLSX dataset above (or select an existing stored dataset) to inspect its layers, readiness report, and reconstructed map."
        />
      ) : (
        <>
          {/* File Processing Results + Warnings */}
          {summary.warnings.length > 0 && (
            <div className="space-y-1.5 rounded-lg border border-aqua-amber/35 bg-aqua-amber/10 p-3 text-xs">
              {summary.warnings.map((w) => (
                <div key={w} className="flex items-start gap-2 text-aqua-amber">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Layer Breakdown Table */}
          <Panel
            title={`Detected Layers & Feature Counts — ${summary.dataset_name}`}
            subtitle={`Dataset ID: ${summary.dataset_id} · ${summary.files.filter((f) => f.status === "processed").length} file(s) processed · Coordinate mode: ${summary.coordinate_system}`}
            actions={<Layers className="h-4 w-4 text-aqua-cyan" />}
          >
            <DataTable
              rows={summary.layers}
              columns={layerColumns}
              rowKey={(l) => `${l.source_file}:${l.layer_name}`}
            />
          </Panel>

          {/* Network Readiness Report */}
          <Panel
            title="Network Data Readiness Report"
            subtitle="Authentic extraction & topology reconstruction metrics from uploaded files"
            actions={
              <button
                type="button"
                onClick={() => {
                  setActiveMapDatasetId(summary.dataset_id);
                  navigate("/network-map");
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
              >
                <MapIcon className="h-3.5 w-3.5" />
                Open on Full Network Map
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
              {[
                { label: "Pipelines", value: readiness.pipeline_count, tone: "text-aqua-cyan" },
                {
                  label: "Junctions (Src / Inf)",
                  value: `${readiness.junction_count_source} / ${readiness.junction_count_inferred}`,
                  tone: "text-aqua-ink",
                },
                { label: "Valves / Pumps", value: `${readiness.valve_count} / ${readiness.pump_count}`, tone: "text-aqua-emerald" },
                { label: "Confirmed / Inferred", value: `${readiness.confirmed_connections} / ${readiness.inferred_connections}`, tone: "text-aqua-amber" },
                { label: "Components", value: readiness.disconnected_components, tone: "text-aqua-ink" },
                {
                  label: "Missing Dia / Mat",
                  value: `${readiness.missing_diameters} / ${readiness.missing_materials}`,
                  tone:
                    readiness.missing_diameters + readiness.missing_materials > 0
                      ? "text-aqua-critical"
                      : "text-aqua-emerald",
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-md border border-aqua-line bg-aqua-deep/70 p-3"
                >
                  <span className="font-mono text-[9.5px] uppercase text-aqua-muted">
                    {stat.label}
                  </span>
                  <p className={cn("numeric mt-1 font-mono text-lg font-bold", stat.tone)}>
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            {/* Field Status Matrix */}
            <div className="mt-4 grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
              {readiness.field_statuses.map((fs) => (
                <div
                  key={fs.field_name}
                  className="rounded-md border border-aqua-line bg-aqua-deep/50 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-aqua-ink">
                      {fs.field_name}
                    </span>
                    <StatusPill tone={STATUS_TONE[fs.status]}>
                      {fs.status}
                    </StatusPill>
                  </div>
                  <p className="mt-1.5 text-[11px] text-aqua-muted">
                    {fs.detail}
                  </p>
                </div>
              ))}
            </div>

            {/* Capabilities vs Required Additions */}
            <div className="mt-4 grid gap-4 lg:grid-cols-2 text-xs">
              <div className="rounded-lg border border-aqua-emerald/35 bg-aqua-emerald/5 p-3.5">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-aqua-emerald">
                  What AquaPilot Can Analyse Now
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-aqua-ink">
                  {readiness.can_analyse_now.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-aqua-amber/35 bg-aqua-amber/5 p-3.5">
                <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-aqua-amber">
                  Additional Information Required
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-aqua-muted">
                  {readiness.additional_info_required.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-md border border-aqua-line bg-aqua-deep/60 p-3 text-[11.5px] text-aqua-muted">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-aqua-amber" />
              <span>{readiness.limitations_notice}</span>
            </div>
          </Panel>

          {/* Connectivity Validation & Operator Review */}
          <Panel
            title="Connectivity Validation & Inferred Connection Review"
            subtitle={`Confirmed: ${readiness.confirmed_connections} · Inferred: ${readiness.inferred_connections} · Ambiguous: ${readiness.ambiguous_connections} · Disconnected Pipe Ends: ${readiness.disconnected_pipe_ends}`}
            actions={<GitBranch className="h-4 w-4 text-aqua-cyan" />}
          >
            {topology.candidate_reviews.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-aqua-muted">
                <Info className="h-4 w-4 text-aqua-cyan" />
                <span>
                  No inferred or ambiguous endpoint connections queued for review in
                  this dataset.
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {topology.candidate_reviews.map((rev) => (
                  <div
                    key={rev.review_id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-aqua-line bg-aqua-deep/60 p-3 text-xs md:flex-row md:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-aqua-cyan">
                          {rev.edge_id} ({rev.endpoint} endpoint)
                        </span>
                        <StatusPill
                          tone={
                            rev.status === "approved"
                              ? "healthy"
                              : rev.status === "rejected"
                                ? "critical"
                                : rev.status === "ambiguous"
                                  ? "critical"
                                  : "warning"
                          }
                        >
                          {rev.status}
                        </StatusPill>
                        {rev.distance_m !== null && (
                          <span className="font-mono text-[10.5px] text-aqua-muted">
                            {rev.distance_m} m offset
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-aqua-muted">{rev.explanation}</p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {rev.status !== "approved" && (
                        <button
                          type="button"
                          disabled={reviewBusyId === rev.review_id}
                          onClick={() =>
                            void handleConnectionReview(
                              rev.review_id,
                              "approve",
                              rev.selected_node_id ?? rev.candidate_node_ids[0],
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-aqua-emerald/40 bg-aqua-emerald/10 px-2.5 py-1.5 font-mono text-[10.5px] font-semibold text-aqua-emerald hover:bg-aqua-emerald/20 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                      )}
                      {rev.status !== "rejected" && (
                        <button
                          type="button"
                          disabled={reviewBusyId === rev.review_id}
                          onClick={() =>
                            void handleConnectionReview(rev.review_id, "reject")
                          }
                          className="inline-flex items-center gap-1 rounded border border-aqua-critical/40 bg-aqua-critical/10 px-2.5 py-1.5 font-mono text-[10.5px] font-semibold text-aqua-critical hover:bg-aqua-critical/20 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Imported Map Preview */}
          <Panel
            title="Imported Network Map Preview"
            subtitle="Actual geometries extracted from your uploaded dataset (zoomable & clickable)"
          >
            <div className="grid gap-4 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <ImportedNetworkMap
                  topology={topology}
                  selectedItem={selectedMapItem}
                  onSelectItem={setSelectedMapItem}
                  heightClassName="h-[440px]"
                />
              </div>
              <div className="xl:col-span-4">
                <ImportedAssetInspector
                  selected={selectedMapItem}
                  onClose={() => setSelectedMapItem(null)}
                />
              </div>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
