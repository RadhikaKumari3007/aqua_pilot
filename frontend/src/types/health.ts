/** Response shape returned by GET /api/health. */
export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  environment: string;
  timestamp_utc: string;
  simulation_engine_ready: boolean;
}

export type ConnectionState = "checking" | "connected" | "disconnected";
