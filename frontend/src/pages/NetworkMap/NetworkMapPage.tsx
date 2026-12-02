import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Activity, Database, Eye, Globe2, Network as NetworkIcon, Search } from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import AssetDetailsPanel from "@/components/network/AssetDetailsPanel";
import GeoNetworkMap from "@/components/network/GeoNetworkMap";
import ImportedAssetInspector from "@/components/network/ImportedAssetInspector";
import ImportedNetworkMap, {
  DEFAULT_IMPORTED_LAYERS,
  type ImportedMapLayers,
  type ImportedSelectedItem,
} from "@/components/network/ImportedNetworkMap";
import InpUploadButton from "@/components/network/InpUploadButton";
import NetworkSchematic, {
  DEFAULT_LAYERS,
  type SchematicLayers,
  type SelectedAsset,
} from "@/components/network/NetworkSchematic";
import { useAquaPilot } from "@/context/AquaPilotContext";

export default function NetworkMapPage() {
  const [searchParams] = useSearchParams();
  const {
    pipelines,
    junctions,
    valves,
    reservoirs,
    pumps,
    sensors,
    facilities,
    importedDatasets,
    activeImportedBundle,
    activeMapDatasetId,
    selectImportedDataset,
  } = useAquaPilot();

  const [mapDisplayMode, setMapDisplayMode] = useState<"geo" | "schematic">("geo");

  const [layers, setLayers] = useState<SchematicLayers>(DEFAULT_LAYERS);
  const [importedLayers, setImportedLayers] = useState<ImportedMapLayers>(
    DEFAULT_IMPORTED_LAYERS,
  );
  const [assetQuery, setAssetQuery] = useState("");
  const [selectedAsset, setSelectedAsset] = useState<SelectedAsset | null>({
    kind: "pipe",
    id: "P-104",
  });
  const [selectedImported, setSelectedImported] =
    useState<ImportedSelectedItem | null>(null);
  const [loadingDataset, setLoadingDataset] = useState(false);

  const isImportedView =
    activeMapDatasetId !== "demo" &&
    activeImportedBundle?.topology.dataset_id === activeMapDatasetId;

  const resolveAssetById = useMemo(() => {
    return (rawId: string): SelectedAsset | null => {
      const id = rawId.trim().toUpperCase();
      if (!id) return null;
      if (pipelines.some((p) => p.id.toUpperCase() === id))
        return { kind: "pipe", id };
      if (junctions.some((j) => j.id.toUpperCase() === id))
        return { kind: "junction", id };
      if (valves.some((v) => v.id.toUpperCase() === id))
        return { kind: "valve", id };
      if (reservoirs.some((r) => r.id.toUpperCase() === id))
        return { kind: "reservoir", id };
      if (pumps.some((p) => p.id.toUpperCase() === id))
        return { kind: "pump", id };
      if (sensors.some((s) => s.id.toUpperCase() === id))
        return { kind: "sensor", id };
      return null;
    };
  }, [pipelines, junctions, valves, reservoirs, pumps, sensors]);

  useEffect(() => {
    const paramAsset = searchParams.get("asset");
    if (paramAsset) {
      const resolved = resolveAssetById(paramAsset);
      if (resolved) setSelectedAsset(resolved);
    }
  }, [searchParams, resolveAssetById]);

  const handleDatasetSwitch = async (nextId: string) => {
    setSelectedImported(null);
    if (nextId === "demo") {
      await selectImportedDataset("demo");
      return;
    }
    setLoadingDataset(true);
    try {
      await selectImportedDataset(nextId);
    } finally {
      setLoadingDataset(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = assetQuery.trim().toUpperCase();
    if (!q) return;

    if (isImportedView && activeImportedBundle) {
      const topo = activeImportedBundle.topology;
      const edgeMatch = topo.edges.find((edge) => edge.id.toUpperCase() === q);
      if (edgeMatch) {
        setSelectedImported({ kind: "edge", item: edgeMatch });
        return;
      }
      const nodeMatch = topo.nodes.find((node) => node.id.toUpperCase() === q);
      if (nodeMatch) {
        setSelectedImported({ kind: "node", item: nodeMatch });
        return;
      }
      const assetMatch = topo.assets.find((a) => a.id.toUpperCase() === q);
      if (assetMatch) {
        setSelectedImported({ kind: "asset", item: assetMatch });
      }
      return;
    }

    const resolved = resolveAssetById(assetQuery);
    if (resolved) {
      setSelectedAsset(resolved);
    }
  };

  const toggleLayer = (key: keyof SchematicLayers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleImportedLayer = (key: keyof ImportedMapLayers) => {
    setImportedLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const quickAssets: { label: string; asset: SelectedAsset }[] = [
    { label: "P-104 (Suspected Burst)", asset: { kind: "pipe", id: "P-104" } },
    { label: "J-210 (Hospital)", asset: { kind: "junction", id: "J-210" } },
    { label: "J-206 (School)", asset: { kind: "junction", id: "J-206" } },
    { label: "V-104A (Valve)", asset: { kind: "valve", id: "V-104A" } },
    { label: "V-108 (Trunk Valve)", asset: { kind: "valve", id: "V-108" } },
    { label: "R-01 (Reservoir)", asset: { kind: "reservoir", id: "R-01" } },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Command · Engineering & GIS Network Map"
        title="Network Map & Asset Explorer"
        description="Inspect the demonstration schematic or switch to any uploaded GIS network dataset (GeoJSON, Shapefile, KML, GeoPackage, CSV/XLSX)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={isImportedView ? "healthy" : "info"} dot>
              {isImportedView && activeImportedBundle
                ? `Imported GIS · ${activeImportedBundle.topology.edges.length} Pipes / ${activeImportedBundle.topology.nodes.length} Nodes`
                : "Demo Zone 01 · 18 Junctions / 29 Pipes / 10 Valves"}
            </StatusPill>
            <Link
              to="/network"
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
            >
              <Activity className="h-3.5 w-3.5" />
              Hydraulic Simulation
            </Link>
            <Link
              to="/network-data"
              className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 py-1.5 font-mono text-[11px] font-medium text-aqua-ink hover:border-aqua-cyan/50 hover:text-aqua-cyan"
            >
              <Database className="h-3.5 w-3.5" />
              Import GIS Data
            </Link>
            <InpUploadButton label="Upload .inp" variant="secondary" />
          </div>
        }
      />

      {/* Dataset Switcher + Search + Layer Controls */}
      <Panel bodyClassName="p-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select map dataset source"
              value={activeMapDatasetId}
              disabled={loadingDataset}
              onChange={(e) => void handleDatasetSwitch(e.target.value)}
              className="h-8 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
            >
              <option value="demo">
                Demo Dataset · Mysuru Urban Water Network (Demo Zone 01)
              </option>
              {importedDatasets.map((ds) => (
                <option key={ds.dataset_id} value={ds.dataset_id}>
                  Imported GIS · {ds.dataset_name} ({ds.pipeline_count} pipes)
                </option>
              ))}
            </select>

            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-wrap items-center gap-2"
            >
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-aqua-muted" />
                <input
                  type="text"
                  value={assetQuery}
                  onChange={(e) => setAssetQuery(e.target.value)}
                  placeholder="Search asset ID..."
                  aria-label="Search network asset by ID"
                  className="h-8 w-52 rounded-md border border-aqua-line bg-aqua-deep pl-8 pr-3 font-mono text-xs text-aqua-ink placeholder:text-aqua-muted/70 focus:border-aqua-cyan focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="h-8 rounded-md border border-aqua-cyan/40 bg-aqua-cyan/10 px-3 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/20"
              >
                Locate
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!isImportedView && (
              <div className="mr-2 flex rounded-md border border-aqua-line bg-aqua-deep p-0.5">
                <button
                  type="button"
                  onClick={() => setMapDisplayMode("geo")}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-mono text-[10.5px] transition-colors ${
                    mapDisplayMode === "geo"
                      ? "bg-aqua-cyan/20 font-semibold text-aqua-cyan"
                      : "text-aqua-muted hover:text-aqua-ink"
                  }`}
                >
                  <Globe2 className="h-3 w-3" />
                  Geo Map
                </button>
                <button
                  type="button"
                  onClick={() => setMapDisplayMode("schematic")}
                  className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-mono text-[10.5px] transition-colors ${
                    mapDisplayMode === "schematic"
                      ? "bg-aqua-cyan/20 font-semibold text-aqua-cyan"
                      : "text-aqua-muted hover:text-aqua-ink"
                  }`}
                >
                  <NetworkIcon className="h-3 w-3" />
                  Schematic
                </button>
              </div>
            )}
            <span className="mr-1 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
              <Eye className="h-3.5 w-3.5" /> Layers:
            </span>
            {isImportedView
              ? (
                  [
                    ["pipelines", "Pipelines"],
                    ["junctions", "Junctions"],
                    ["tanksAndReservoirs", "Tanks & Reservoirs"],
                    ["valves", "Valves"],
                    ["pumps", "Pumps"],
                    ["labels", "Labels"],
                  ] as [keyof ImportedMapLayers, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleImportedLayer(key)}
                    aria-pressed={importedLayers[key]}
                    className={`rounded-md border px-2.5 py-1 font-mono text-[10.5px] transition-colors ${
                      importedLayers[key]
                        ? "border-aqua-cyan/40 bg-aqua-cyan/12 text-aqua-cyan"
                        : "border-aqua-line bg-aqua-deep text-aqua-muted hover:text-aqua-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))
              : (
                  [
                    ["pipes", "Pipes"],
                    ["junctions", "Junctions"],
                    ["valves", "Valves"],
                    ["sensors", "Sensors"],
                    ["facilities", "Facilities"],
                    ["labels", "Labels"],
                    ["zones", "Zones"],
                  ] as [keyof SchematicLayers, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleLayer(key)}
                    aria-pressed={layers[key]}
                    className={`rounded-md border px-2.5 py-1 font-mono text-[10.5px] transition-colors ${
                      layers[key]
                        ? "border-aqua-cyan/40 bg-aqua-cyan/12 text-aqua-cyan"
                        : "border-aqua-line bg-aqua-deep text-aqua-muted hover:text-aqua-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
          </div>
        </div>

        {!isImportedView && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-aqua-line/60 pt-2.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
              Quick Inspect:
            </span>
            {quickAssets.map((item) => (
              <button
                key={item.asset.id}
                type="button"
                onClick={() => setSelectedAsset(item.asset)}
                className={`rounded border px-2 py-0.5 font-mono text-[10.5px] transition-colors ${
                  selectedAsset?.id === item.asset.id
                    ? "border-aqua-cyan bg-aqua-cyan/15 text-aqua-cyan"
                    : "border-aqua-line bg-aqua-deep text-aqua-muted hover:text-aqua-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </Panel>

      {/* Main Map + Details Drawer */}
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          {isImportedView && activeImportedBundle ? (
            <ImportedNetworkMap
              topology={activeImportedBundle.topology}
              layers={importedLayers}
              selectedItem={selectedImported}
              onSelectItem={setSelectedImported}
              heightClassName="h-[520px]"
            />
          ) : mapDisplayMode === "geo" ? (
            <GeoNetworkMap
              mode="demo"
              pipelines={layers.pipes ? pipelines : []}
              junctions={layers.junctions ? junctions : []}
              reservoirs={reservoirs}
              valves={layers.valves ? valves : []}
              facilities={layers.facilities ? facilities : []}
              selectedAsset={selectedAsset}
              onSelectAsset={setSelectedAsset}
              highlightPipeIds={["P-104"]}
              showLabels={layers.labels}
              heightClassName="h-[520px]"
            />
          ) : (
            <NetworkSchematic
              layers={layers}
              selectedAsset={selectedAsset}
              onSelectAsset={setSelectedAsset}
              highlightPipeIds={["P-104"]}
              heightClassName="h-[520px]"
            />
          )}
        </div>

        <div className="xl:col-span-4">
          {isImportedView ? (
            <ImportedAssetInspector
              selected={selectedImported}
              onClose={() => setSelectedImported(null)}
            />
          ) : (
            <AssetDetailsPanel
              selectedAsset={selectedAsset}
              onClose={() => setSelectedAsset(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
