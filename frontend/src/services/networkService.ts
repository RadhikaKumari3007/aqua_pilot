import { API_BASE_URL } from "@/config/env";
import {
  DEMO_JUNCTIONS,
  DEMO_NETWORKS,
  DEMO_PIPELINES,
  DEMO_PUMPS,
  DEMO_RESERVOIRS,
  DEMO_VALVES,
} from "@/data/demo/networkData";
import {
  DEMO_ACTIVITY,
  DEMO_ALERTS,
  DEMO_DATASETS,
  DEMO_ENGINEERS,
  DEMO_FACILITIES,
  DEMO_INCIDENTS,
  DEMO_REPAIRS,
  DEMO_SCENARIOS,
  DEMO_SENSORS,
} from "@/data/demo/operationsData";
import type {
  ActivityEvent,
  Alert,
  DatasetRecord,
  EngineerProfile,
  Facility,
  Incident,
  Junction,
  NetworkModelInfo,
  Pipeline,
  Pump,
  Repair,
  Reservoir,
  Scenario,
  Sensor,
  Valve,
} from "@/types/aquapilot";

export interface NetworkSnapshot {
  network: NetworkModelInfo;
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
}

/**
 * Clean service abstraction for AquaPilot data loading.
 * Phase 1 returns synthetic demonstration snapshots locally; future FastAPI
 * endpoints (/api/networks, /api/simulations, /api/incidents) can replace
 * these methods without changing UI components.
 */
export const networkService = {
  getAvailableNetworks(): NetworkModelInfo[] {
    return DEMO_NETWORKS;
  },

  getDemoSnapshot(networkId: string): NetworkSnapshot {
    const network =
      DEMO_NETWORKS.find((n) => n.id === networkId) ?? DEMO_NETWORKS[0];

    return {
      network,
      reservoirs: DEMO_RESERVOIRS,
      pumps: DEMO_PUMPS,
      junctions: DEMO_JUNCTIONS,
      pipelines: DEMO_PIPELINES,
      valves: DEMO_VALVES,
      sensors: DEMO_SENSORS,
      facilities: DEMO_FACILITIES,
      incidents: DEMO_INCIDENTS,
      scenarios: DEMO_SCENARIOS,
      alerts: DEMO_ALERTS,
      repairs: DEMO_REPAIRS,
      datasets: DEMO_DATASETS,
      activity: DEMO_ACTIVITY,
      engineers: DEMO_ENGINEERS,
    };
  },

  /** Future FastAPI hook point for EPANET / WNTR scenario evaluation. */
  async fetchRemoteSnapshotIfAvailable(
    networkId: string,
    signal?: AbortSignal,
  ): Promise<NetworkSnapshot | null> {
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/networks/${encodeURIComponent(networkId)}/snapshot`,
        { signal },
      );
      if (!response.ok) return null;
      return (await response.json()) as NetworkSnapshot;
    } catch {
      return null;
    }
  },
};
