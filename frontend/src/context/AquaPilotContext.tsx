import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { DEFAULT_SETTINGS } from "@/data/demo/operationsData";
import { networkDataApi } from "@/services/networkDataApi";
import { networkService } from "@/services/networkService";
import type {
  ActivityEvent,
  Alert,
  AlertStatus,
  DatasetRecord,
  EngineerProfile,
  Facility,
  Incident,
  IncidentStatus,
  Junction,
  NetworkModelInfo,
  Pipeline,
  PlatformSettings,
  Pump,
  Repair,
  RepairStatus,
  Reservoir,
  Scenario,
  Sensor,
  Valve,
} from "@/types/aquapilot";
import type {
  DatasetSummary,
  UploadDatasetResponse,
} from "@/types/networkData";

interface AquaPilotContextValue {
  networks: NetworkModelInfo[];
  activeNetwork: NetworkModelInfo;
  setActiveNetworkId: (id: string) => void;
  reservoirs: Reservoir[];
  pumps: Pump[];
  junctions: Junction[];
  pipelines: Pipeline[];
  valves: Valve[];
  sensors: Sensor[];
  facilities: Facility[];
  incidents: Incident[];
  scenarios: Scenario[];
  alerts: Alert[];
  repairs: Repair[];
  datasets: DatasetRecord[];
  activity: ActivityEvent[];
  engineers: EngineerProfile[];
  settings: PlatformSettings;
  updateSettings: (patch: Partial<PlatformSettings>) => void;
  selectedIncidentId: string;
  setSelectedIncidentId: (id: string) => void;
  selectedScenarioId: string;
  setSelectedScenarioId: (id: string) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  lastRefreshedAt: string;
  refreshDemoState: () => void;
  acknowledgeAlert: (alertId: string) => void;
  updateAlertStatus: (alertId: string, status: AlertStatus) => void;
  updateIncidentStatus: (incidentId: string, status: IncidentStatus) => void;
  assignIncidentEngineer: (incidentId: string, engineerName: string) => void;
  updateRepairStatus: (repairId: string, status: RepairStatus) => void;
  assignRepairEngineer: (repairId: string, engineerName: string) => void;
  stageUploadedInpDataset: (
    fileName: string,
    summaryNotes: string,
    countEstimate: number,
  ) => void;
  resetDemoState: () => void;
  // Milestone 2: Real GIS Ingestion state
  importedDatasets: DatasetSummary[];
  activeImportedBundle: UploadDatasetResponse | null;
  activeMapDatasetId: string; // "demo" or a real dataset_id
  setActiveMapDatasetId: (datasetId: string) => void;
  refreshImportedDatasets: () => Promise<void>;
  selectImportedDataset: (datasetId: string) => Promise<void>;
  registerUploadedDataset: (bundle: UploadDatasetResponse) => void;
  updateActiveImportedBundle: (bundle: UploadDatasetResponse) => void;
}

const AquaPilotContext = createContext<AquaPilotContextValue | null>(null);

export function AquaPilotProvider({ children }: { children: ReactNode }) {
  const initialSnapshot = useMemo(
    () => networkService.getDemoSnapshot(DEFAULT_SETTINGS.activeNetworkId),
    [],
  );

  const [networks] = useState<NetworkModelInfo[]>(() =>
    networkService.getAvailableNetworks(),
  );
  const [settings, setSettings] = useState<PlatformSettings>(DEFAULT_SETTINGS);
  const [incidents, setIncidents] = useState<Incident[]>(
    initialSnapshot.incidents,
  );
  const [alerts, setAlerts] = useState<Alert[]>(initialSnapshot.alerts);
  const [repairs, setRepairs] = useState<Repair[]>(initialSnapshot.repairs);
  const [datasets, setDatasets] = useState<DatasetRecord[]>(
    initialSnapshot.datasets,
  );
  const [activity, setActivity] = useState<ActivityEvent[]>(
    initialSnapshot.activity,
  );

  const [selectedIncidentId, setSelectedIncidentId] = useState<string>(
    initialSnapshot.incidents[0]?.id ?? "INC-2026-041",
  );
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    "SCN-041-AQUAPILOT",
  );
  const [globalSearch, setGlobalSearch] = useState("");
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>(() =>
    new Date().toLocaleTimeString(),
  );

  // Milestone 2 GIS Ingestion State
  const [importedDatasets, setImportedDatasets] = useState<DatasetSummary[]>(
    [],
  );
  const [activeImportedBundle, setActiveImportedBundle] =
    useState<UploadDatasetResponse | null>(null);
  const [activeMapDatasetId, setActiveMapDatasetId] = useState<string>("demo");

  const refreshImportedDatasets = useCallback(async () => {
    try {
      const list = await networkDataApi.listDatasets();
      setImportedDatasets(list);
    } catch {
      // Backend offline or unavailable; keep existing state
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    networkDataApi
      .listDatasets(controller.signal)
      .then((list) => setImportedDatasets(list))
      .catch(() => {
        // Ignore when backend isn't running
      });
    return () => controller.abort();
  }, []);

  const selectImportedDataset = useCallback(async (datasetId: string) => {
    if (datasetId === "demo") {
      setActiveMapDatasetId("demo");
      return;
    }
    const bundle = await networkDataApi.getDatasetBundle(datasetId);
    setActiveImportedBundle(bundle);
    setActiveMapDatasetId(datasetId);
  }, []);

  const registerUploadedDataset = useCallback(
    (bundle: UploadDatasetResponse) => {
      setActiveImportedBundle(bundle);
      setActiveMapDatasetId(bundle.summary.dataset_id);
      setImportedDatasets((prev) => [
        bundle.summary,
        ...prev.filter((d) => d.dataset_id !== bundle.summary.dataset_id),
      ]);
    },
    [],
  );

  const updateActiveImportedBundle = useCallback(
    (bundle: UploadDatasetResponse) => {
      setActiveImportedBundle(bundle);
      setImportedDatasets((prev) =>
        prev.map((d) =>
          d.dataset_id === bundle.summary.dataset_id ? bundle.summary : d,
        ),
      );
    },
    [],
  );

  const activeNetwork = useMemo(
    () =>
      networks.find((n) => n.id === settings.activeNetworkId) ?? networks[0],
    [networks, settings.activeNetworkId],
  );

  const pushActivity = useCallback((event: Omit<ActivityEvent, "id">) => {
    setActivity((prev) => [
      { ...event, id: `ACT-${Date.now()}` },
      ...prev.slice(0, 14),
    ]);
  }, []);

  const setActiveNetworkId = useCallback((id: string) => {
    setSettings((prev) => ({ ...prev, activeNetworkId: id }));
    setLastRefreshedAt(new Date().toLocaleTimeString());
  }, []);

  const updateSettings = useCallback((patch: Partial<PlatformSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const refreshDemoState = useCallback(() => {
    setLastRefreshedAt(new Date().toLocaleTimeString());
  }, []);

  const acknowledgeAlert = useCallback(
    (alertId: string) => {
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? {
                ...a,
                status: "Acknowledged",
                acknowledgedBy: settings.operatorName,
                acknowledgedAt: `${nowLabel} (Demo Local)`,
              }
            : a,
        ),
      );
      pushActivity({
        type: "Engineer Acknowledged",
        timestamp: `${nowLabel} Local`,
        title: `Alert ${alertId} acknowledged (Demo state)`,
        detail: `Acknowledged in UI by ${settings.operatorName}. No external dispatch sent.`,
        route: "/alerts",
        provenance: "MANUAL",
      });
    },
    [pushActivity, settings.operatorName],
  );

  const updateAlertStatus = useCallback(
    (alertId: string, status: AlertStatus) => {
      setAlerts((prev) =>
        prev.map((a) => (a.id === alertId ? { ...a, status } : a)),
      );
    },
    [],
  );

  const updateIncidentStatus = useCallback(
    (incidentId: string, status: IncidentStatus) => {
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === incidentId
            ? {
                ...inc,
                status,
                timeline: [
                  ...inc.timeline,
                  {
                    id: `TL-${Date.now()}`,
                    timestamp: `${nowLabel} Local`,
                    title: `Status updated to ${status}`,
                    detail: "Updated via AquaPilot frontend workflow state.",
                    actor: settings.operatorName,
                    provenance: "MANUAL",
                  },
                ],
              }
            : inc,
        ),
      );
      if (status === "Resolved" || status === "Verified") {
        pushActivity({
          type: "Repair Completed",
          timestamp: `${nowLabel} Local`,
          title: `${incidentId} marked ${status}`,
          detail: "Lifecycle updated in frontend demonstration workspace.",
          route: "/incidents",
          provenance: "MANUAL",
        });
      }
    },
    [pushActivity, settings.operatorName],
  );

  const assignIncidentEngineer = useCallback(
    (incidentId: string, engineerName: string) => {
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setIncidents((prev) =>
        prev.map((inc) =>
          inc.id === incidentId
            ? {
                ...inc,
                assignedEngineer: engineerName,
                timeline: [
                  ...inc.timeline,
                  {
                    id: `TL-${Date.now()}`,
                    timestamp: `${nowLabel} Local`,
                    title: `Engineer assigned: ${engineerName}`,
                    detail: "Frontend operational assignment logged.",
                    actor: settings.operatorName,
                    provenance: "MANUAL",
                  },
                ],
              }
            : inc,
        ),
      );
    },
    [settings.operatorName],
  );

  const updateRepairStatus = useCallback(
    (repairId: string, status: RepairStatus) => {
      setRepairs((prev) =>
        prev.map((rep) => (rep.id === repairId ? { ...rep, status } : rep)),
      );
    },
    [],
  );

  const assignRepairEngineer = useCallback(
    (repairId: string, engineerName: string) => {
      setRepairs((prev) =>
        prev.map((rep) =>
          rep.id === repairId
            ? { ...rep, assignedEngineer: engineerName }
            : rep,
        ),
      );
    },
    [],
  );

  const stageUploadedInpDataset = useCallback(
    (fileName: string, summaryNotes: string, countEstimate: number) => {
      const nowLabel = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const newRecord: DatasetRecord = {
        id: `DS-${Date.now().toString().slice(-4)}`,
        name: fileName,
        category: "Network Model",
        recordCount: countEstimate,
        sourceLabel: "Local File Staging (.inp)",
        status: "PENDING_VALIDATION",
        lastUpdated: `Today ${nowLabel} (Client Staged)`,
        notes: summaryNotes,
      };
      setDatasets((prev) => [newRecord, ...prev]);
    },
    [],
  );

  const resetDemoState = useCallback(() => {
    setIncidents(initialSnapshot.incidents);
    setAlerts(initialSnapshot.alerts);
    setRepairs(initialSnapshot.repairs);
    setDatasets(initialSnapshot.datasets);
    setActivity(initialSnapshot.activity);
    setSettings(DEFAULT_SETTINGS);
    setSelectedIncidentId(initialSnapshot.incidents[0]?.id ?? "INC-2026-041");
    setSelectedScenarioId("SCN-041-AQUAPILOT");
    setLastRefreshedAt(new Date().toLocaleTimeString());
  }, [initialSnapshot]);

  const value: AquaPilotContextValue = {
    networks,
    activeNetwork,
    setActiveNetworkId,
    reservoirs: initialSnapshot.reservoirs,
    pumps: initialSnapshot.pumps,
    junctions: initialSnapshot.junctions,
    pipelines: initialSnapshot.pipelines,
    valves: initialSnapshot.valves,
    sensors: initialSnapshot.sensors,
    facilities: initialSnapshot.facilities,
    incidents,
    scenarios: initialSnapshot.scenarios,
    alerts,
    repairs,
    datasets,
    activity,
    engineers: initialSnapshot.engineers,
    settings,
    updateSettings,
    selectedIncidentId,
    setSelectedIncidentId,
    selectedScenarioId,
    setSelectedScenarioId,
    globalSearch,
    setGlobalSearch,
    lastRefreshedAt,
    refreshDemoState,
    acknowledgeAlert,
    updateAlertStatus,
    updateIncidentStatus,
    assignIncidentEngineer,
    updateRepairStatus,
    assignRepairEngineer,
    stageUploadedInpDataset,
    resetDemoState,
    importedDatasets,
    activeImportedBundle,
    activeMapDatasetId,
    setActiveMapDatasetId,
    refreshImportedDatasets,
    selectImportedDataset,
    registerUploadedDataset,
    updateActiveImportedBundle,
  };

  return (
    <AquaPilotContext.Provider value={value}>
      {children}
    </AquaPilotContext.Provider>
  );
}

export function useAquaPilot() {
  const ctx = useContext(AquaPilotContext);
  if (!ctx) {
    throw new Error("useAquaPilot must be used within AquaPilotProvider");
  }
  return ctx;
}
