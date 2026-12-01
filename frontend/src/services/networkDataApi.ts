import { API_BASE_URL } from "@/config/env";
import type {
  DatasetSummary,
  NetworkReadinessReport,
  NetworkTopologyResponse,
  UploadDatasetResponse,
} from "@/types/networkData";

async function parseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string };
    if (body?.detail) return body.detail;
  } catch {
    // ignore JSON error
  }
  return `Backend responded with HTTP ${response.status}`;
}

export const networkDataApi = {
  async listDatasets(signal?: AbortSignal): Promise<DatasetSummary[]> {
    const res = await fetch(`${API_BASE_URL}/api/network-data`, { signal });
    if (!res.ok) throw new Error(await parseError(res));
    return (await res.json()) as DatasetSummary[];
  },

  async uploadFiles(params: {
    files: File[];
    datasetName?: string;
    spatialToleranceM?: number;
    declaredCrs?: string;
  }): Promise<UploadDatasetResponse> {
    const formData = new FormData();
    for (const file of params.files) {
      formData.append("files", file);
    }
    if (params.datasetName?.trim()) {
      formData.append("dataset_name", params.datasetName.trim());
    }
    if (params.spatialToleranceM !== undefined) {
      formData.append("spatial_tolerance_m", String(params.spatialToleranceM));
    }
    if (params.declaredCrs?.trim()) {
      formData.append("declared_crs", params.declaredCrs.trim());
    }

    const res = await fetch(`${API_BASE_URL}/api/network-data/upload`, {
      method: "POST",
      body: formData,
    });
    if (!res.ok) {
      throw new Error(await parseError(res));
    }
    return (await res.json()) as UploadDatasetResponse;
  },

  async getDatasetBundle(datasetId: string): Promise<UploadDatasetResponse> {
    const [sumRes, readRes, topoRes] = await Promise.all([
      fetch(`${API_BASE_URL}/api/network-data/${encodeURIComponent(datasetId)}/summary`),
      fetch(`${API_BASE_URL}/api/network-data/${encodeURIComponent(datasetId)}/readiness`),
      fetch(`${API_BASE_URL}/api/network-data/${encodeURIComponent(datasetId)}/topology`),
    ]);
    if (!sumRes.ok) throw new Error(await parseError(sumRes));
    if (!readRes.ok) throw new Error(await parseError(readRes));
    if (!topoRes.ok) throw new Error(await parseError(topoRes));

    const [summary, readiness, topology] = (await Promise.all([
      sumRes.json(),
      readRes.json(),
      topoRes.json(),
    ])) as [DatasetSummary, NetworkReadinessReport, NetworkTopologyResponse];

    return { summary, readiness, topology };
  },

  async reviewConnection(params: {
    datasetId: string;
    reviewId: string;
    decision: "approve" | "reject";
    selectedNodeId?: string;
  }): Promise<UploadDatasetResponse> {
    const res = await fetch(
      `${API_BASE_URL}/api/network-data/${encodeURIComponent(params.datasetId)}/connections/review`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          review_id: params.reviewId,
          decision: params.decision,
          selected_node_id: params.selectedNodeId,
        }),
      },
    );
    if (!res.ok) throw new Error(await parseError(res));
    return (await res.json()) as UploadDatasetResponse;
  },
};
