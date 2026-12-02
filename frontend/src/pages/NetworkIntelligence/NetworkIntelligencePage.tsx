import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  FileWarning,
  Gauge,
  GitCompare,
  Globe2,
  Info,
  Lock,
  MapPin,
  Network,
  Play,
  Radar,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import PageHeader from "@/components/aqua/PageHeader";
import Panel from "@/components/aqua/Panel";
import StatusPill from "@/components/aqua/StatusPill";
import AssetDetailsPanel from "@/components/network/AssetDetailsPanel";
import GeoNetworkMap, {
  DEFAULT_GEO_LAYERS,
  GEO_LOCALITIES,
  type GeoMapLayerVisibility,
} from "@/components/network/GeoNetworkMap";
import HydraulicNetworkMap, {
  type SelectedNetworkElement,
} from "@/components/network/HydraulicNetworkMap";
import NetworkMonitoringPanel from "@/components/network/NetworkMonitoringPanel";
import NetworkSchematic, { type SelectedAsset } from "@/components/network/NetworkSchematic";
import ProvenanceBadge from "@/components/ui/ProvenanceBadge";
import { LoadingState } from "@/components/ui/StateViews";
import { useAquaPilot } from "@/context/AquaPilotContext";
import { authorityApi } from "@/services/authorityApi";
import {
  networkIntelligenceApi,
  type ComplaintNetworkContextResponse,
  type NetworkOverviewResponse,
  type ScenarioResult,
  type SimulationComparisonResponse,
} from "@/services/networkIntelligenceApi";

type ScenarioKey = "baseline" | "scenario_a" | "scenario_b" | "scenario_c";

export default function NetworkIntelligencePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialComplaintId = searchParams.get("complaint") ?? "";
  const rawView = searchParams.get("view");
  const activeNetworkView: "map" | "monitoring" | "simulation" =
    rawView === "simulation"
      ? "simulation"
      : rawView === "monitoring"
        ? "monitoring"
        : "map";
  const [geoOrSchematic, setGeoOrSchematic] = useState<"geo" | "schematic">("geo");
  const [selectedLocalityId, setSelectedLocalityId] = useState<string>("mysuru-central");
  const [mapSource, setMapSource] = useState<"demo" | "epanet">("demo");
  const [geoLayers, setGeoLayers] = useState<GeoMapLayerVisibility>(DEFAULT_GEO_LAYERS);
  const [monitoringNodeFilter, setMonitoringNodeFilter] = useState<string | null>(null);
  const { pipelines, junctions, reservoirs, valves, pumps, facilities } = useAquaPilot();
  const [demoSelectedAsset, setDemoSelectedAsset] = useState<SelectedAsset | null>({
    kind: "pipe",
    id: "P-104",
  });

  const [overview, setOverview] = useState<NetworkOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [selectedElement, setSelectedElement] =
    useState<SelectedNetworkElement | null>(null);
  const [suspectedPipeId, setSuspectedPipeId] = useState<string>("");
  const [simLoading, setSimLoading] = useState(false);
  const [simulation, setSimulation] =
    useState<SimulationComparisonResponse | null>(null);
  const [activeScenarioKey, setActiveScenarioKey] =
    useState<ScenarioKey>("baseline");

  // EPANET .inp Upload Modal State
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [inpFile, setInpFile] = useState<File | null>(null);
  const [inpModelName, setInpModelName] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [authUser, setAuthUser] = useState("authority");
  const [authPass, setAuthPass] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  // Complaint Context (for Authority viewing complaint location on network map)
  const [complaintIdInput, setComplaintIdInput] = useState(initialComplaintId);
  const [complaintContext, setComplaintContext] =
    useState<ComplaintNetworkContextResponse | null>(null);
  const [complaintErr, setComplaintErr] = useState<string | null>(null);

  const loadModel = useCallback(async (modelId?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const resp = await networkIntelligenceApi.getModel(modelId);
      setOverview(resp);
      setSimulation(null);
      setActiveScenarioKey("baseline");
      const firstPipe = resp.active_model.pipes[0]?.id ?? "";
      const preferredPipe =
        resp.active_model.pipes.find((p) => p.id === "P-107")?.id ?? firstPipe;
      setSuspectedPipeId(preferredPipe);
      if (preferredPipe) {
        setSelectedElement({ kind: "pipe", id: preferredPipe });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load network model.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadModel();
  }, [loadModel]);

  const loadComplaintContext = useCallback(
    async (trackingId: string, modelId?: string) => {
      const clean = trackingId.trim();
      if (!clean) return;
      const session = authorityApi.getStoredSession();
      if (!session) {
        setComplaintErr(
          "Sign in as Municipal Authority to inspect private complaint coordinates against network assets.",
        );
        return;
      }
      setComplaintErr(null);
      try {
        const ctx = await networkIntelligenceApi.getComplaintContext(
          session.token,
          clean,
          modelId,
        );
        setComplaintContext(ctx);
      } catch (err) {
        setComplaintContext(null);
        setComplaintErr(
          err instanceof Error
            ? err.message
            : "Unable to load complaint spatial context.",
        );
      }
    },
    [],
  );

  useEffect(() => {
    if (initialComplaintId && overview) {
      void loadComplaintContext(
        initialComplaintId,
        overview.active_model.readiness.model_id,
      );
    }
  }, [initialComplaintId, overview, loadComplaintContext]);

  const handleRunSimulation = async (targetPipeId?: string) => {
    if (!overview) return;
    const pid = targetPipeId ?? suspectedPipeId;
    if (!pid || simLoading) return;
    setSimLoading(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await networkIntelligenceApi.simulatePipeFailure(
        pid,
        overview.active_model.readiness.model_id,
      );
      setSimulation(res);
      setSuspectedPipeId(pid);
      if (res.recommended_scenario_id) {
        setActiveScenarioKey(res.recommended_scenario_id);
      } else {
        setActiveScenarioKey("scenario_a");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Hydraulic simulation could not complete.",
      );
    } finally {
      setSimLoading(false);
    }
  };

  const handleAuthorityInlineLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setErrorMsg(null);
    try {
      await authorityApi.login(authUser, authPass);
      setAuthPass("");
      setNoticeMsg("Authenticated as Municipal Authority. You can now upload .inp files.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Authority authentication failed.",
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUploadInp = async (e: FormEvent) => {
    e.preventDefault();
    const session = authorityApi.getStoredSession();
    if (!session || !inpFile || uploadBusy) return;
    setUploadBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const resp = await networkIntelligenceApi.uploadInpFile(
        session.token,
        inpFile,
        inpModelName,
      );
      setOverview(resp);
      setSimulation(null);
      setActiveScenarioKey("baseline");
      setUploadModalOpen(false);
      setInpFile(null);
      setInpModelName("");
      setMapSource("epanet");
      const firstPipe = resp.active_model.pipes[0]?.id ?? "";
      setSuspectedPipeId(firstPipe);
      setSelectedElement(firstPipe ? { kind: "pipe", id: firstPipe } : null);
      setNoticeMsg(
        `Uploaded EPANET model '${resp.active_model.readiness.model_name}' (${resp.active_model.readiness.pipe_count} pipes, ${resp.active_model.readiness.junction_count} junctions).`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "EPANET .inp upload failed.",
      );
    } finally {
      setUploadBusy(false);
    }
  };

  const model = overview?.active_model ?? null;
  const displayedScenario: ScenarioResult | null = useMemo(() => {
    if (!simulation) return overview?.baseline ?? null;
    switch (activeScenarioKey) {
      case "scenario_a":
        return simulation.scenario_a_do_nothing;
      case "scenario_b":
        return simulation.scenario_b_isolate_section;
      case "scenario_c":
        return simulation.scenario_c_alternative_route;
      default:
        return simulation.baseline;
    }
  }, [simulation, overview?.baseline, activeScenarioKey]);

  const authoritySession = authorityApi.getStoredSession();

  // Resolve selected element details + live/simulated reading
  const inspectorDetails = useMemo(() => {
    if (!model || !selectedElement) return null;
    const nodeRes = displayedScenario?.node_results.find(
      (n) => n.node_id === selectedElement.id,
    );
    const pipeRes = displayedScenario?.pipe_results.find(
      (p) => p.pipe_id === selectedElement.id,
    );

    if (selectedElement.kind === "pipe") {
      const pipe = model.pipes.find((p) => p.id === selectedElement.id);
      if (!pipe) return null;
      return {
        title: `Pipe ${pipe.id}`,
        rows: [
          ["Endpoints", `${pipe.start_node} → ${pipe.end_node}`],
          [
            "Length / Diameter",
            `${pipe.length_m ?? "Missing"} m · ${pipe.diameter_mm ?? "Missing"} mm`,
          ],
          ["Roughness (H-W C)", `${pipe.roughness ?? "Missing"}`],
          ["Simulated Status", pipeRes?.effective_status ?? pipe.status],
          [
            "Simulated Flow",
            pipeRes?.flow_lps !== null && pipeRes?.flow_lps !== undefined
              ? `${pipeRes.flow_lps.toFixed(2)} L/s`
              : "N/A",
          ],
          [
            "Velocity / Headloss",
            pipeRes?.velocity_mps !== null && pipeRes?.velocity_mps !== undefined
              ? `${pipeRes.velocity_mps.toFixed(2)} m/s · ${pipeRes.headloss_m?.toFixed(2) ?? "—"} m`
              : "N/A",
          ],
        ],
        canSimulatePipe: pipe.id,
      };
    }

    if (selectedElement.kind === "valve") {
      const v = model.valves.find((x) => x.id === selectedElement.id);
      if (!v) return null;
      const isClosed =
        displayedScenario?.closed_valve_ids.includes(v.id) ||
        (v.status === "Closed" &&
          !displayedScenario?.opened_valve_ids.includes(v.id));
      const isOpenedBypass = displayedScenario?.opened_valve_ids.includes(v.id);
      return {
        title: `Valve ${v.id}`,
        rows: [
          ["Location", `${v.start_node} ↔ ${v.end_node}`],
          ["Type / Diameter", `${v.valve_type} · ${v.diameter_mm ?? "—"} mm`],
          ["Baseline Status", v.status],
          [
            "Scenario State",
            isOpenedBypass
              ? "Opened (Bypass Route)"
              : isClosed
                ? "Closed (Isolated)"
                : "Open",
          ],
          [
            "Control Policy",
            "Advisory simulation only — requires authorised engineer action",
          ],
        ],
        canSimulatePipe: null,
      };
    }

    if (selectedElement.kind === "junction") {
      const j = model.junctions.find((x) => x.id === selectedElement.id);
      if (!j) return null;
      const fac = model.facilities.find((f) => f.node_id === j.id);
      return {
        title: `Junction ${j.id}`,
        rows: [
          ["Elevation", `${j.elevation_m ?? "Missing"} m`],
          ["Base Demand", `${j.demand_lps ?? 0} L/s`],
          [
            "Simulated Pressure",
            nodeRes?.pressure_m !== null && nodeRes?.pressure_m !== undefined
              ? `${nodeRes.pressure_m.toFixed(2)} m${
                  nodeRes.pressure_delta_m !== null &&
                  nodeRes.pressure_delta_m !== undefined
                    ? ` (${nodeRes.pressure_delta_m >= 0 ? "+" : ""}${nodeRes.pressure_delta_m.toFixed(2)} m vs baseline)`
                    : ""
                }`
              : "N/A",
          ],
          ["Service State", nodeRes?.status ?? "Unknown"],
          ...(fac
            ? [
                [
                  "Protected Facility",
                  `${fac.name} (min ${fac.min_pressure_m} m)`,
                ] as [string, string],
              ]
            : []),
        ],
        canSimulatePipe: null,
      };
    }

    const res = model.reservoirs.find((r) => r.id === selectedElement.id);
    if (!res) return null;
    return {
      title: `${res.source_type === "tank" ? "Tank" : "Reservoir"} ${res.id}`,
      rows: [
        ["Fixed Head", `${res.head_m ?? "Missing"} m`],
        ["Status", "Active Water Source (Simulated Boundary)"],
      ],
      canSimulatePipe: null,
    };
  }, [model, selectedElement, displayedScenario]);

  const scenarioCards: ScenarioResult[] = simulation
    ? [
        simulation.scenario_a_do_nothing,
        simulation.scenario_b_isolate_section,
        simulation.scenario_c_alternative_route,
      ]
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Network Intelligence Foundation · Simulated Decision Support"
        title="Water Network Map & Hydraulic Simulation"
        description="Inspect geographical network assets, pipelines, and valves in Map View, or run EPANET hydraulic failure simulations and response comparisons in Simulation View."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ProvenanceBadge provenance="SIMULATED" />
            {overview && overview.available_models.length > 0 && (
              <select
                aria-label="Select network model"
                value={model?.readiness.model_id ?? "sample_demo"}
                onChange={(e) => void loadModel(e.target.value)}
                className="h-9 rounded-md border border-aqua-line bg-aqua-panel px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
              >
                {overview.available_models.map((m) => (
                  <option key={m.model_id} value={m.model_id}>
                    {m.is_sample ? "Sample: " : "Uploaded: "}
                    {m.model_name}
                  </option>
                ))}
              </select>
            )}
            <Link
              to="/network-map"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-panel px-3 font-mono text-xs font-medium text-aqua-ink transition-colors hover:border-aqua-cyan/50 hover:text-aqua-cyan"
            >
              <Network className="h-3.5 w-3.5 text-aqua-cyan" />
              GIS Explorer
            </Link>
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 font-mono text-xs font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload EPANET .inp
            </button>
          </div>
        }
      />

      {/* Unified Network Section Switcher: Map View & Simulation View */}
      <div
        role="tablist"
        aria-label="Network Views"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-aqua-line bg-aqua-panel p-2"
      >
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={activeNetworkView === "map"}
            onClick={() => setSearchParams({ view: "map" }, { replace: true })}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
              activeNetworkView === "map"
                ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                : "border-transparent text-aqua-muted hover:bg-aqua-deep hover:text-aqua-ink"
            }`}
          >
            <Globe2 className="h-4 w-4" />
            <span>Map View</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeNetworkView === "monitoring"}
            onClick={() =>
              setSearchParams({ view: "monitoring" }, { replace: true })
            }
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
              activeNetworkView === "monitoring"
                ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                : "border-transparent text-aqua-muted hover:bg-aqua-deep hover:text-aqua-ink"
            }`}
          >
            <Gauge className="h-4 w-4" />
            <span>Monitoring View</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeNetworkView === "simulation"}
            onClick={() =>
              setSearchParams({ view: "simulation" }, { replace: true })
            }
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
              activeNetworkView === "simulation"
                ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                : "border-transparent text-aqua-muted hover:bg-aqua-deep hover:text-aqua-ink"
            }`}
          >
            <Activity className="h-4 w-4" />
            <span>Simulation View</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pr-1">
          <Link
            to="/burst-detection"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 font-mono text-[11px] text-aqua-muted hover:border-aqua-cyan/45 hover:text-aqua-cyan"
          >
            <Radar className="h-3.5 w-3.5" />
            Suspected Burst Investigation
          </Link>
          <Link
            to="/decision-arena"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 font-mono text-[11px] text-aqua-muted hover:border-aqua-cyan/45 hover:text-aqua-cyan"
          >
            <GitCompare className="h-3.5 w-3.5" />
            Response Strategy Comparison
          </Link>
        </div>
      </div>

      {/* Safety & Honest Simulation Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-aqua-amber/40 bg-aqua-amber/10 px-4 py-2.5 text-xs text-aqua-amber">
        <span className="inline-flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <strong>Advisory Simulation Only:</strong> Outputs use steady-state
          model equations — no live SCADA integration, no automatic valve
          closure, and no confirmed real-world burst claims.
        </span>
        {model && (
          <span className="font-mono text-[11px] text-aqua-ink">
            Engine: {model.readiness.simulation_engine}
          </span>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-aqua-critical/45 bg-aqua-critical/10 p-3.5 text-xs text-aqua-critical"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {noticeMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-aqua-emerald/45 bg-aqua-emerald/10 p-3 text-xs text-aqua-emerald">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {loading && !model ? (
        <LoadingState label="Loading EPANET network model and baseline hydraulics..." />
      ) : activeNetworkView === "monitoring" ? (
        <NetworkMonitoringPanel
          initialNodeFilter={monitoringNodeFilter}
          onJumpToSimulation={() =>
            setSearchParams({ view: "simulation" }, { replace: true })
          }
        />
      ) : activeNetworkView === "map" ? (
        <div className="space-y-4">
          {/* City / Locality, Model Overlay & Layer Controls */}
          <Panel bodyClassName="p-3">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase text-aqua-muted">
                  <MapPin className="h-3.5 w-3.5 text-aqua-cyan" />
                  City / Locality:
                </label>
                <select
                  aria-label="Select city or locality"
                  value={selectedLocalityId}
                  onChange={(e) => setSelectedLocalityId(e.target.value)}
                  className="h-8 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                >
                  {GEO_LOCALITIES.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Select map network overlay"
                  value={mapSource}
                  onChange={(e) =>
                    setMapSource(e.target.value as "demo" | "epanet")
                  }
                  className="h-8 rounded-md border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                >
                  <option value="demo">
                    Demo Network · Zone 01 (Pipes, Valves, Pumps, Reservoirs)
                  </option>
                  {model && (
                    <option value="epanet">
                      EPANET (.inp): {model.readiness.model_name} (
                      {model.readiness.pipe_count} Pipes)
                    </option>
                  )}
                </select>

                <button
                  type="button"
                  onClick={() => setUploadModalOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-2.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload .inp
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-aqua-muted">
                  <Eye className="h-3.5 w-3.5" /> Layers:
                </span>
                {(
                  [
                    ["pipes", "Pipes"],
                    ["junctions", "Junctions"],
                    ["valves", "Valves"],
                    ["pumps", "Pumps"],
                    ["reservoirs", "Reservoirs"],
                    ["facilities", "Facilities"],
                    ["labels", "Labels"],
                  ] as [keyof GeoMapLayerVisibility, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={geoLayers[key]}
                    onClick={() =>
                      setGeoLayers((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    className={`rounded-md border px-2 py-1 font-mono text-[10.5px] transition-colors ${
                      geoLayers[key]
                        ? "border-aqua-cyan/45 bg-aqua-cyan/15 text-aqua-cyan"
                        : "border-aqua-line bg-aqua-deep text-aqua-muted hover:text-aqua-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-2.5 border-t border-aqua-line/60 pt-2 text-[11px] text-aqua-muted">
              <strong className="text-aqua-ink">Geography vs Network Assets:</strong>{" "}
              OpenStreetMap provides real geographical street tiles for the selected locality.
              Overlay pipelines, junctions, valves, pumps, and reservoirs are simulated or
              user-uploaded EPANET assets — never real municipal GIS infrastructure.
            </p>
          </Panel>

          <div className="grid gap-5 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <Panel
                title="OpenStreetMap & Pipeline Network Explorer"
                subtitle={
                  mapSource === "epanet" && model
                    ? `Uploaded / Active EPANET Overlay: ${model.readiness.model_name}`
                    : "Simulated urban distribution network overlaid on OpenStreetMap"
                }
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setGeoOrSchematic((prev) =>
                          prev === "geo" ? "schematic" : "geo",
                        )
                      }
                      className="rounded border border-aqua-line bg-aqua-deep px-2.5 py-1 font-mono text-[10.5px] text-aqua-ink hover:border-aqua-cyan"
                    >
                      {geoOrSchematic === "geo" ? "Schematic View" : "Geo Map"}
                    </button>
                    {model && (
                      <button
                        type="button"
                        onClick={() =>
                          setSearchParams({ view: "simulation" }, { replace: true })
                        }
                        className="inline-flex items-center gap-1 rounded border border-aqua-cyan/40 bg-aqua-cyan/10 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/20"
                      >
                        <Activity className="h-3 w-3" />
                        Hydraulic Simulation
                      </button>
                    )}
                  </div>
                }
              >
                {mapSource === "epanet" && model ? (
                  geoOrSchematic === "geo" ? (
                    <GeoNetworkMap
                      mode="epanet"
                      model={model}
                      scenario={displayedScenario}
                      selectedElement={selectedElement}
                      onSelectElement={setSelectedElement}
                      suspectedPipeId={simulation?.suspected_pipe_id}
                      complaintContext={complaintContext}
                      pumps={model.readiness.is_sample ? pumps : []}
                      layers={geoLayers}
                      localityId={selectedLocalityId}
                      heightClassName="h-[540px]"
                    />
                  ) : (
                    <HydraulicNetworkMap
                      model={model}
                      scenario={displayedScenario}
                      selectedElement={selectedElement}
                      onSelectElement={setSelectedElement}
                      suspectedPipeId={simulation?.suspected_pipe_id}
                      complaintContext={complaintContext}
                    />
                  )
                ) : geoOrSchematic === "geo" ? (
                  <GeoNetworkMap
                    mode="demo"
                    pipelines={pipelines}
                    junctions={junctions}
                    reservoirs={reservoirs}
                    valves={valves}
                    pumps={pumps}
                    facilities={facilities}
                    selectedAsset={demoSelectedAsset}
                    onSelectAsset={setDemoSelectedAsset}
                    highlightPipeIds={["P-104"]}
                    layers={geoLayers}
                    localityId={selectedLocalityId}
                    heightClassName="h-[540px]"
                  />
                ) : (
                  <NetworkSchematic
                    selectedAsset={demoSelectedAsset}
                    onSelectAsset={setDemoSelectedAsset}
                    highlightPipeIds={["P-104"]}
                    heightClassName="h-[540px]"
                  />
                )}
              </Panel>
            </div>

            <div className="space-y-4 xl:col-span-4">
              {mapSource === "epanet" && model ? (
                <Panel
                  title={inspectorDetails?.title ?? "EPANET Asset Details"}
                  subtitle="Click any pipe, junction, valve, or reservoir on OpenStreetMap"
                  actions={<Network className="h-4 w-4 text-aqua-cyan" />}
                >
                  {inspectorDetails ? (
                    <div className="space-y-3 text-xs">
                      <dl className="divide-y divide-aqua-line/60">
                        {inspectorDetails.rows.map(([label, value]) => (
                          <div
                            key={label}
                            className="flex justify-between gap-3 py-2"
                          >
                            <dt className="text-aqua-muted">{label}</dt>
                            <dd className="text-right font-mono font-medium text-aqua-ink">
                              {value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                      <div className="grid gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            const nodeTarget =
                              selectedElement?.kind === "junction"
                                ? selectedElement.id
                                : null;
                            setMonitoringNodeFilter(nodeTarget);
                            setSearchParams(
                              { view: "monitoring" },
                              { replace: true },
                            );
                          }}
                          className="w-full rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
                        >
                          Check Sensor Monitoring
                        </button>
                        {inspectorDetails.canSimulatePipe &&
                          model.readiness.is_simulatable && (
                            <button
                              type="button"
                              onClick={() => {
                                setSuspectedPipeId(
                                  inspectorDetails.canSimulatePipe!,
                                );
                                setSearchParams(
                                  { view: "simulation" },
                                  { replace: true },
                                );
                                void handleRunSimulation(
                                  inspectorDetails.canSimulatePipe!,
                                );
                              }}
                              className="w-full rounded-md border border-aqua-critical/45 bg-aqua-critical/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-critical hover:bg-aqua-critical/25"
                            >
                              Simulate Failure on{" "}
                              {inspectorDetails.canSimulatePipe}
                            </button>
                          )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-aqua-muted">
                      Select any asset on the map to inspect attributes.
                    </p>
                  )}
                </Panel>
              ) : (
                <>
                  <AssetDetailsPanel
                    selectedAsset={demoSelectedAsset}
                    onClose={() => setDemoSelectedAsset(null)}
                  />
                  {demoSelectedAsset && (
                    <Panel bodyClassName="p-3">
                      <div className="grid gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMonitoringNodeFilter(
                              demoSelectedAsset.kind === "junction"
                                ? demoSelectedAsset.id
                                : "ALL",
                            );
                            setSearchParams(
                              { view: "monitoring" },
                              { replace: true },
                            );
                          }}
                          className="w-full rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
                        >
                          Inspect Observations in Monitoring View
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (demoSelectedAsset.kind === "pipe") {
                              setSuspectedPipeId(demoSelectedAsset.id);
                            }
                            setSearchParams(
                              { view: "simulation" },
                              { replace: true },
                            );
                          }}
                          className="w-full rounded-md border border-aqua-amber/45 bg-aqua-amber/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-amber hover:bg-aqua-amber/25"
                        >
                          Investigate in Simulation View
                        </button>
                      </div>
                    </Panel>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        model && (
          <>
            {/* Simulation Controls & Readiness Summary */}
            <div className="grid gap-4 xl:grid-cols-12">
              <div className="xl:col-span-7">
                <Panel
                  title="Data Readiness & Network Composition"
                  subtitle={`${model.readiness.model_name} · Units: ${model.readiness.flow_units} · CRS: ${model.readiness.coordinate_system_hint}`}
                  actions={
                    <StatusPill
                      tone={model.readiness.is_simulatable ? "healthy" : "critical"}
                      dot
                    >
                      {model.readiness.is_simulatable
                        ? "Ready for Simulation"
                        : "Missing Required Data"}
                    </StatusPill>
                  }
                >
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {[
                      { label: "Pipes", value: model.readiness.pipe_count },
                      { label: "Junctions", value: model.readiness.junction_count },
                      { label: "Valves", value: model.readiness.valve_count },
                      { label: "Reservoirs", value: model.readiness.reservoir_count },
                      { label: "Facilities", value: model.readiness.facility_count },
                      { label: "Components", value: model.readiness.connected_components },
                    ].map((k) => (
                      <div
                        key={k.label}
                        className="rounded border border-aqua-line bg-aqua-deep/70 px-2.5 py-2"
                      >
                        <span className="block font-mono text-[9.5px] uppercase text-aqua-muted">
                          {k.label}
                        </span>
                        <span className="numeric font-mono text-base font-bold text-aqua-cyan">
                          {k.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  {(model.readiness.missing_fields.length > 0 ||
                    model.readiness.warnings.length > 0) && (
                    <div className="mt-3 space-y-1.5 rounded-md border border-aqua-amber/35 bg-aqua-deep/60 p-2.5 text-[11px]">
                      {model.readiness.missing_fields.map((m, i) => (
                        <p key={`m-${i}`} className="flex items-start gap-1.5 text-aqua-critical">
                          <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{m}</span>
                        </p>
                      ))}
                      {model.readiness.warnings.map((w, i) => (
                        <p key={`w-${i}`} className="flex items-start gap-1.5 text-aqua-amber">
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{w}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>

              <div className="xl:col-span-5">
                <Panel
                  title="Pipe Failure & Valve Scenario Simulator"
                  subtitle="Select a pipe as a suspected failure to compare Do Nothing, Isolate, and Alternative Route"
                  actions={<Activity className="h-4 w-4 text-aqua-cyan" />}
                >
                  <div className="space-y-3 text-xs">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <select
                        aria-label="Select suspected failed pipe"
                        value={suspectedPipeId}
                        onChange={(e) => setSuspectedPipeId(e.target.value)}
                        className="h-9 flex-1 rounded-md border border-aqua-line bg-aqua-deep px-3 font-mono text-xs text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                      >
                        {model.pipes.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.id} ({p.start_node} → {p.end_node} ·{" "}
                            {p.diameter_mm ?? "?"}mm)
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={
                          simLoading ||
                          !suspectedPipeId ||
                          !model.readiness.is_simulatable
                        }
                        onClick={() => void handleRunSimulation()}
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-aqua-cyan/50 bg-aqua-cyan/20 px-4 font-mono text-xs font-semibold text-aqua-cyan hover:bg-aqua-cyan/30 disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {simLoading ? "Simulating..." : "Simulate Failure"}
                      </button>
                    </div>

                    {/* Complaint Proximity Helper (Authority) */}
                    <div className="border-t border-aqua-line/70 pt-2.5">
                      <label
                        htmlFor="complaint-context-input"
                        className="mb-1 block font-mono text-[10px] uppercase text-aqua-muted"
                      >
                        Check Citizen Complaint Proximity (Authority Only)
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="complaint-context-input"
                          type="text"
                          value={complaintIdInput}
                          onChange={(e) => setComplaintIdInput(e.target.value)}
                          placeholder="e.g. AQP-1A2B3C"
                          className="h-8 flex-1 rounded border border-aqua-line bg-aqua-deep px-2.5 font-mono text-xs uppercase text-aqua-ink focus:border-aqua-cyan focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void loadComplaintContext(
                              complaintIdInput,
                              model.readiness.model_id,
                            )
                          }
                          className="h-8 rounded border border-aqua-line bg-aqua-panel px-3 font-mono text-[11px] text-aqua-ink hover:border-aqua-cyan"
                        >
                          Locate
                        </button>
                      </div>
                      {complaintErr && (
                        <p className="mt-1 text-[11px] text-aqua-amber">
                          {complaintErr}
                        </p>
                      )}
                    </div>
                  </div>
                </Panel>
              </div>
            </div>

            {/* Interactive Map + Inspector & Candidate Assets */}
            <div className="grid gap-5 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <Panel
                  title="Interactive Network Map"
                  subtitle={
                    displayedScenario
                      ? `Overlay: ${displayedScenario.title} (Simulated)`
                      : "Static network topology"
                  }
                  actions={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setGeoOrSchematic((prev) =>
                            prev === "geo" ? "schematic" : "geo",
                          )
                        }
                        className="rounded border border-aqua-line bg-aqua-deep px-2.5 py-1 font-mono text-[10.5px] text-aqua-cyan hover:border-aqua-cyan"
                      >
                        {geoOrSchematic === "geo" ? "Schematic View" : "Real Geo Map"}
                      </button>
                      {(
                        [
                          { key: "baseline", label: "Baseline" },
                          ...(simulation
                            ? [
                                { key: "scenario_a", label: "A: Do Nothing" },
                                { key: "scenario_b", label: "B: Isolate" },
                                { key: "scenario_c", label: "C: Alt. Route" },
                              ]
                            : []),
                        ] as { key: ScenarioKey; label: string }[]
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setActiveScenarioKey(tab.key)}
                          className={`rounded border px-2.5 py-1 font-mono text-[10.5px] transition-colors ${
                            activeScenarioKey === tab.key
                              ? "border-aqua-cyan bg-aqua-cyan/20 text-aqua-cyan"
                              : "border-aqua-line bg-aqua-deep text-aqua-muted hover:text-aqua-ink"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  }
                >
                  {geoOrSchematic === "geo" ? (
                    <GeoNetworkMap
                      mode="epanet"
                      model={model}
                      scenario={displayedScenario}
                      selectedElement={selectedElement}
                      onSelectElement={setSelectedElement}
                      suspectedPipeId={simulation?.suspected_pipe_id}
                      complaintContext={complaintContext}
                    />
                  ) : (
                    <HydraulicNetworkMap
                      model={model}
                      scenario={displayedScenario}
                      selectedElement={selectedElement}
                      onSelectElement={setSelectedElement}
                      suspectedPipeId={simulation?.suspected_pipe_id}
                      complaintContext={complaintContext}
                    />
                  )}
                </Panel>
              </div>

              <div className="space-y-4 xl:col-span-4">
                <Panel
                  title={inspectorDetails?.title ?? "Asset Details"}
                  subtitle="Select any pipe, valve, junction, or reservoir on the map"
                  actions={<Network className="h-4 w-4 text-aqua-cyan" />}
                >
                  {inspectorDetails ? (
                    <div className="space-y-3 text-xs">
                      <dl className="divide-y divide-aqua-line/60">
                        {inspectorDetails.rows.map(([label, value]) => (
                          <div key={label} className="flex justify-between gap-3 py-2">
                            <dt className="text-aqua-muted">{label}</dt>
                            <dd className="text-right font-mono font-medium text-aqua-ink">
                              {value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                      {inspectorDetails.canSimulatePipe &&
                        model.readiness.is_simulatable && (
                          <button
                            type="button"
                            disabled={simLoading}
                            onClick={() =>
                              void handleRunSimulation(
                                inspectorDetails.canSimulatePipe!,
                              )
                            }
                            className="w-full rounded-md border border-aqua-critical/45 bg-aqua-critical/15 px-3 py-2 font-mono text-[11px] font-semibold text-aqua-critical hover:bg-aqua-critical/25 disabled:opacity-50"
                          >
                            Simulate Failure on {inspectorDetails.canSimulatePipe}
                          </button>
                        )}
                    </div>
                  ) : (
                    <p className="text-xs text-aqua-muted">
                      Click an asset on the map to inspect its physical parameters
                      and simulated hydraulic readings.
                    </p>
                  )}
                </Panel>

                {complaintContext && (
                  <Panel
                    title={`Complaint Context — ${complaintContext.tracking_id}`}
                    subtitle={complaintContext.location_text}
                    actions={<MapPin className="h-4 w-4 text-aqua-amber" />}
                  >
                    <div className="space-y-2.5 text-xs">
                      <p className="rounded border border-aqua-amber/40 bg-aqua-amber/10 p-2.5 text-[11px] text-aqua-amber">
                        {complaintContext.advisory_notice}
                      </p>
                      {complaintContext.candidate_assets.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="font-mono text-[10px] uppercase text-aqua-muted">
                            Nearby Possible Related Assets (Spatial Only)
                          </p>
                          {complaintContext.candidate_assets.map((cand) => (
                            <button
                              key={`${cand.asset_kind}-${cand.asset_id}`}
                              type="button"
                              onClick={() =>
                                setSelectedElement({
                                  kind: cand.asset_kind,
                                  id: cand.asset_id,
                                })
                              }
                              className="flex w-full items-center justify-between rounded border border-aqua-line bg-aqua-deep/70 px-2.5 py-2 text-left hover:border-aqua-cyan"
                            >
                              <div>
                                <span className="font-mono font-bold text-aqua-cyan">
                                  {cand.asset_id}
                                </span>
                                <span className="ml-1.5 font-mono text-[10px] uppercase text-aqua-muted">
                                  ({cand.asset_kind})
                                </span>
                                <p className="text-[10.5px] text-aqua-muted">
                                  {cand.note}
                                </p>
                              </div>
                              <span className="shrink-0 font-mono font-semibold text-aqua-ink">
                                {cand.distance_m} m
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </Panel>
                )}
              </div>
            </div>

            {/* Scenario Comparison & Recommendation */}
            {simulation && (
              <div className="space-y-4">
                {/* Recommended Scenario Summary */}
                <div className="rounded-xl border border-aqua-emerald/45 bg-aqua-emerald/10 p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-aqua-emerald">
                        Recommended Advisory Strategy · Simulated Model Output
                      </p>
                      <h2 className="mt-1 text-base font-bold text-aqua-ink">
                        {simulation.recommended_scenario_title ??
                          "No Automatic Recommendation Available"}
                      </h2>
                    </div>
                    <ProvenanceBadge provenance="SIMULATED" />
                  </div>
                  <p className="mt-2 leading-relaxed text-aqua-ink">
                    {simulation.recommendation_reason}
                  </p>

                  <div className="mt-4 grid gap-3 md:grid-cols-3">
                    <div className="rounded-md border border-aqua-line/70 bg-aqua-deep/70 p-3">
                      <p className="font-mono text-[10px] uppercase text-aqua-muted">
                        Potentially Affected Areas
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-aqua-ink">
                        {simulation.potentially_affected_areas.map((a, idx) => (
                          <li key={idx}>{a}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-md border border-aqua-line/70 bg-aqua-deep/70 p-3">
                      <p className="font-mono text-[10px] uppercase text-aqua-muted">
                        Pressure & Flow Observations
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-aqua-ink">
                        {simulation.pressure_flow_observations.map((o, idx) => (
                          <li key={idx}>{o}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-md border border-aqua-amber/35 bg-aqua-deep/70 p-3">
                      <p className="font-mono text-[10px] uppercase text-aqua-amber">
                        Limitations & Model Scope
                      </p>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-aqua-muted">
                        {simulation.limitations_and_warnings.map((l, idx) => (
                          <li key={idx}>{l}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                {/* Three Scenarios Side-by-Side Comparison */}
                <div className="grid gap-4 lg:grid-cols-3">
                  {scenarioCards.map((sc) => {
                    const isRec = simulation.recommended_scenario_id === sc.scenario_id;
                    const isViewing = activeScenarioKey === sc.scenario_id;
                    return (
                      <div
                        key={sc.scenario_id}
                        className={`flex flex-col justify-between rounded-xl border p-4 text-xs ${
                          isRec
                            ? "border-aqua-emerald/55 bg-aqua-panel"
                            : "border-aqua-line bg-aqua-panel"
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-aqua-line/70 pb-2.5">
                            <div>
                              <h3 className="font-bold text-aqua-ink">
                                {sc.title}
                              </h3>
                              <p className="mt-0.5 text-[11px] text-aqua-muted">
                                {sc.subtitle}
                              </p>
                            </div>
                            {isRec ? (
                              <StatusPill tone="healthy">Recommended</StatusPill>
                            ) : !sc.feasible ? (
                              <StatusPill tone="critical">Unfeasible</StatusPill>
                            ) : (
                              <StatusPill tone="info">Simulated</StatusPill>
                            )}
                          </div>

                          {!sc.feasible ? (
                            <div className="flex items-start gap-2 rounded-md border border-aqua-critical/40 bg-aqua-critical/10 p-3 text-aqua-critical">
                              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                              <span>
                                {sc.unfeasible_reason ??
                                  "This valve configuration is not feasible for the current topology."}
                              </span>
                            </div>
                          ) : (
                            <>
                              <dl className="divide-y divide-aqua-line/50">
                                <div className="flex justify-between py-1.5">
                                  <dt className="text-aqua-muted">
                                    Supply Availability
                                  </dt>
                                  <dd className="numeric font-mono font-bold text-aqua-cyan">
                                    {sc.supply_availability_pct.toFixed(1)}% (
                                    {sc.delivered_demand_lps.toFixed(1)}/
                                    {sc.total_demand_lps.toFixed(1)} L/s)
                                  </dd>
                                </div>
                                <div className="flex justify-between py-1.5">
                                  <dt className="text-aqua-muted">
                                    Simulated Leak Loss
                                  </dt>
                                  <dd
                                    className={`numeric font-mono font-semibold ${
                                      sc.estimated_leak_loss_lps > 0
                                        ? "text-aqua-critical"
                                        : "text-aqua-emerald"
                                    }`}
                                  >
                                    {sc.estimated_leak_loss_lps.toFixed(1)} L/s
                                  </dd>
                                </div>
                                <div className="flex justify-between py-1.5">
                                  <dt className="text-aqua-muted">
                                    Min / Avg Pressure
                                  </dt>
                                  <dd className="numeric font-mono text-aqua-ink">
                                    {sc.min_pressure_m ?? "—"} m /{" "}
                                    {sc.avg_pressure_m ?? "—"} m
                                  </dd>
                                </div>
                                <div className="flex justify-between py-1.5">
                                  <dt className="text-aqua-muted">
                                    Unserved Junctions
                                  </dt>
                                  <dd className="font-mono text-aqua-ink">
                                    {sc.unserved_junction_ids.length > 0
                                      ? sc.unserved_junction_ids.join(", ")
                                      : "None"}
                                  </dd>
                                </div>
                                <div className="flex justify-between py-1.5">
                                  <dt className="text-aqua-muted">
                                    Valves Closed / Opened
                                  </dt>
                                  <dd className="text-right font-mono text-aqua-ink">
                                    {sc.closed_valve_ids.length > 0
                                      ? `Close: ${sc.closed_valve_ids.join(", ")}`
                                      : "None"}
                                    {sc.opened_valve_ids.length > 0
                                      ? ` · Open: ${sc.opened_valve_ids.join(", ")}`
                                      : ""}
                                  </dd>
                                </div>
                              </dl>

                              {sc.facility_impacts.length > 0 && (
                                <div className="rounded border border-aqua-line/70 bg-aqua-deep/60 p-2.5 space-y-1.5">
                                  <p className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-aqua-muted">
                                    <Building2 className="h-3 w-3 text-aqua-cyan" />
                                    Critical Facilities
                                  </p>
                                  {sc.facility_impacts.map((f) => (
                                    <div
                                      key={f.facility_id}
                                      className="flex items-center justify-between gap-2 text-[11px]"
                                    >
                                      <span className="text-aqua-ink">
                                        {f.facility_name}
                                      </span>
                                      <StatusPill
                                        tone={
                                          f.compliant
                                            ? "healthy"
                                            : f.supplied
                                              ? "warning"
                                              : "critical"
                                        }
                                      >
                                        {f.status_label} (
                                        {f.simulated_pressure_m !== null
                                          ? `${f.simulated_pressure_m.toFixed(1)}m`
                                          : "—"}
                                        )
                                      </StatusPill>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        {sc.feasible && (
                          <button
                            type="button"
                            onClick={() => setActiveScenarioKey(sc.scenario_id)}
                            className={`mt-3 w-full rounded border py-1.5 font-mono text-[11px] font-semibold transition-colors ${
                              isViewing
                                ? "border-aqua-cyan bg-aqua-cyan/20 text-aqua-cyan"
                                : "border-aqua-line bg-aqua-deep text-aqua-ink hover:border-aqua-cyan"
                            }`}
                          >
                            {isViewing
                              ? "Viewing on Network Map"
                              : "Highlight on Network Map"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )
      )}

      {/* EPANET .inp Upload Modal (Authority Only) */}
      {uploadModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Upload EPANET .inp File"
        >
          <div className="w-full max-w-md rounded-xl border border-aqua-line bg-aqua-panel p-5 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-aqua-line/80 pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-aqua-cyan">
                  Authorised EPANET Model Upload
                </p>
                <h2 className="mt-0.5 text-base font-bold text-aqua-ink">
                  Upload .inp Network File
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUploadModalOpen(false)}
                className="grid h-7 w-7 place-items-center rounded border border-aqua-line text-aqua-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!authoritySession ? (
              <form
                onSubmit={(e) => void handleAuthorityInlineLogin(e)}
                className="mt-4 space-y-3"
              >
                <p className="flex items-start gap-2 rounded border border-aqua-amber/40 bg-aqua-amber/10 p-2.5 text-aqua-amber">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Only an authorised Municipal Authority account may upload custom
                    EPANET network files. Sign in below to continue.
                  </span>
                </p>
                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    Authority Username
                  </label>
                  <input
                    type="text"
                    required
                    value={authUser}
                    onChange={(e) => setAuthUser(e.target.value)}
                    className="h-9 w-full rounded border border-aqua-line bg-aqua-deep px-3 text-aqua-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={authPass}
                    onChange={(e) => setAuthPass(e.target.value)}
                    className="h-9 w-full rounded border border-aqua-line bg-aqua-deep px-3 text-aqua-ink"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setUploadModalOpen(false)}
                    className="rounded border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={authBusy}
                    className="rounded border border-aqua-cyan/50 bg-aqua-cyan/20 px-4 py-1.5 font-semibold text-aqua-cyan"
                  >
                    {authBusy ? "Signing in..." : "Sign In"}
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={(e) => void handleUploadInp(e)}
                className="mt-4 space-y-3"
              >
                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    Model Display Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={inpModelName}
                    onChange={(e) => setInpModelName(e.target.value)}
                    placeholder="e.g. Ward 12 Distribution Model"
                    className="h-9 w-full rounded border border-aqua-line bg-aqua-deep px-3 text-aqua-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-aqua-ink">
                    EPANET ASCII File (.inp) *
                  </label>
                  <input
                    type="file"
                    accept=".inp"
                    required
                    onChange={(e) => setInpFile(e.target.files?.[0] ?? null)}
                    className="block w-full text-[11px] text-aqua-muted file:mr-3 file:rounded file:border file:border-aqua-line file:bg-aqua-deep file:px-3 file:py-1.5 file:font-mono file:text-[11px] file:text-aqua-cyan"
                  />
                </div>
                <div className="flex justify-end gap-2 border-t border-aqua-line/70 pt-3">
                  <button
                    type="button"
                    disabled={uploadBusy}
                    onClick={() => setUploadModalOpen(false)}
                    className="rounded border border-aqua-line bg-aqua-deep px-3 py-1.5 text-aqua-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={uploadBusy || !inpFile}
                    className="rounded border border-aqua-cyan/50 bg-aqua-cyan/20 px-4 py-1.5 font-semibold text-aqua-cyan disabled:opacity-50"
                  >
                    {uploadBusy ? "Validating & Loading..." : "Upload & Parse .inp"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Portal Quick Links Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-aqua-line bg-aqua-panel px-4 py-3 text-xs">
        <span className="font-mono text-[11px] text-aqua-muted">
          AquaPilot Access Portals:
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/portal"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-cyan/45 bg-aqua-cyan/15 px-3 py-1.5 font-mono text-[11px] font-semibold text-aqua-cyan hover:bg-aqua-cyan/25"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Staff Portal (/portal)
          </Link>
          <Link
            to="/public"
            className="inline-flex items-center gap-1.5 rounded-md border border-aqua-line bg-aqua-deep px-3 py-1.5 font-mono text-[11px] text-aqua-ink hover:border-aqua-cyan/50 hover:text-aqua-cyan"
          >
            Public Citizen Portal (/public)
          </Link>
        </div>
      </footer>
    </div>
  );
}
