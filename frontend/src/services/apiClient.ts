import { API_BASE_URL } from "../config/env";
import type { HealthResponse } from "../types/health";

/** Fetch live health diagnostics from the FastAPI backend. */
export async function fetchBackendHealth(
  signal?: AbortSignal,
): Promise<HealthResponse> {
  const endpoint = `${API_BASE_URL}/api/health`;
  const response = await fetch(endpoint, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with HTTP ${response.status}`);
  }

  return (await response.json()) as HealthResponse;
}
