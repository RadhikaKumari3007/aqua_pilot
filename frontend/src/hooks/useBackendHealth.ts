import { useCallback, useEffect, useState } from "react";
import { fetchBackendHealth } from "@/services/apiClient";
import type { ConnectionState, HealthResponse } from "@/types/health";

export interface BackendHealthStatus {
  connectionState: ConnectionState;
  health: HealthResponse | null;
  errorMessage: string | null;
  lastCheckedAt: string | null;
  recheck: () => void;
}

const POLL_INTERVAL_MS = 15_000;

/**
 * Poll GET /api/health and expose real backend connectivity state.
 * Never fakes or caches a successful connection when the backend is unreachable.
 */
export function useBackendHealth(): BackendHealthStatus {
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("checking");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const checkHealth = useCallback(async (signal?: AbortSignal) => {
    setConnectionState("checking");
    setErrorMessage(null);

    try {
      const data = await fetchBackendHealth(signal);
      setHealth(data);
      setConnectionState("connected");
      setLastCheckedAt(new Date().toLocaleTimeString());
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setHealth(null);
      setConnectionState("disconnected");
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to reach backend API",
      );
      setLastCheckedAt(new Date().toLocaleTimeString());
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void checkHealth(controller.signal);

    const intervalId = window.setInterval(() => {
      void checkHealth();
    }, POLL_INTERVAL_MS);

    return () => {
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [checkHealth]);

  const recheck = useCallback(() => {
    void checkHealth();
  }, [checkHealth]);

  return {
    connectionState,
    health,
    errorMessage,
    lastCheckedAt,
    recheck,
  };
}
