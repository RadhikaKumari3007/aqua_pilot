/**
 * Frontend runtime configuration.
 * Defaults to "" so requests use relative paths (e.g., /api/health)
 * routed through Vite's dev proxy in development.
 */
export const API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ?? "";
