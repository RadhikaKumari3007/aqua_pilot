import { API_BASE_URL } from "@/config/env";
import type {
  BlockerReason,
  EngineerAvailability,
  EngineerRecord,
  EngineerSpecialisation,
  IdentifiedIssueType,
  PhotoCategory,
  WorkOrderBlockerRecord,
  WorkOrderPhotoRecord,
  WorkOrderRecord,
} from "@/services/authorityApi";

export type {
  BlockerReason,
  IdentifiedIssueType,
  PhotoCategory,
  WorkOrderBlockerRecord,
  WorkOrderPhotoRecord,
};

const ENG_TOKEN_KEY = "aquapilot_engineer_token";
const ENG_USER_KEY = "aquapilot_engineer_name";
const ENG_ID_KEY = "aquapilot_engineer_id";

export type DeclineReason =
  | "unavailable"
  | "incorrect specialisation"
  | "insufficient equipment"
  | "outside assigned zone"
  | "emergency workload"
  | "other";

export interface EngineerDashboardSummary {
  total_assigned: number;
  pending_acceptance: number;
  accepted: number;
  in_progress: number;
  completed_awaiting_verification: number;
}

export interface EngineerNotification {
  notification_id: string;
  event_type: "WORK_ORDER_ASSIGNED" | "WORK_ORDER_REWORK_REQUESTED";
  work_order_id: string;
  complaint_tracking_id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at_utc: string;
}

export interface EngineerDashboardResponse {
  engineer: EngineerRecord;
  summary: EngineerDashboardSummary;
  work_orders: WorkOrderRecord[];
  notifications?: EngineerNotification[];
}

export interface EngineerSessionResponse {
  access_token: string;
  engineer: EngineerRecord;
  role: "engineer";
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: string };
    if (body?.detail) return body.detail;
  } catch {
    // ignore
  }
  return fallback;
}

function handleUnauthorized(res: Response): void {
  if (res.status === 401) {
    engineerApi.clearSession();
    throw new Error("UNAUTHORIZED");
  }
}

async function postCheckpointJson(
  token: string,
  path: string,
  body?: unknown,
  fallback = "Workflow action failed",
): Promise<WorkOrderRecord> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  handleUnauthorized(res);
  if (!res.ok) {
    throw new Error(await readError(res, `${fallback} (HTTP ${res.status}).`));
  }
  return (await res.json()) as WorkOrderRecord;
}

export const engineerApi = {
  getStoredSession(): { token: string; engineerId: string; name: string } | null {
    const token = sessionStorage.getItem(ENG_TOKEN_KEY);
    const engineerId = sessionStorage.getItem(ENG_ID_KEY);
    const name = sessionStorage.getItem(ENG_USER_KEY);
    if (!token || !engineerId) return null;
    return { token, engineerId, name: name ?? engineerId };
  },

  clearSession(): void {
    sessionStorage.removeItem(ENG_TOKEN_KEY);
    sessionStorage.removeItem(ENG_ID_KEY);
    sessionStorage.removeItem(ENG_USER_KEY);
  },

  async login(
    engineerId: string,
    password: string,
  ): Promise<EngineerSessionResponse> {
    const res = await fetch(`${API_BASE_URL}/api/engineer/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ engineer_id: engineerId.trim(), password }),
    });
    if (!res.ok) {
      throw new Error(
        await readError(res, `Login failed (HTTP ${res.status}).`),
      );
    }
    const session = (await res.json()) as EngineerSessionResponse;
    sessionStorage.setItem(ENG_TOKEN_KEY, session.access_token);
    sessionStorage.setItem(ENG_ID_KEY, session.engineer.engineer_id);
    sessionStorage.setItem(ENG_USER_KEY, session.engineer.full_name);
    return session;
  },

  async register(payload: {
    full_name: string;
    contact_number: string;
    specialisation: EngineerSpecialisation;
    working_zone: string;
    availability?: EngineerAvailability;
    password?: string;
  }): Promise<EngineerSessionResponse> {
    const res = await fetch(`${API_BASE_URL}/api/engineer/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(
        await readError(res, `Registration failed (HTTP ${res.status}).`),
      );
    }
    const session = (await res.json()) as EngineerSessionResponse;
    sessionStorage.setItem(ENG_TOKEN_KEY, session.access_token);
    sessionStorage.setItem(ENG_ID_KEY, session.engineer.engineer_id);
    sessionStorage.setItem(ENG_USER_KEY, session.engineer.full_name);
    return session;
  },

  async getDashboard(token: string): Promise<EngineerDashboardResponse> {
    const res = await fetch(`${API_BASE_URL}/api/engineer/dashboard`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to load dashboard (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as EngineerDashboardResponse;
  },

  async acceptWorkOrder(
    token: string,
    workOrderId: string,
  ): Promise<WorkOrderRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/accept`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Accept failed (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderRecord;
  },

  async declineWorkOrder(
    token: string,
    workOrderId: string,
    reason: DeclineReason,
    explanation?: string,
  ): Promise<WorkOrderRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/decline`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reason,
          explanation: explanation?.trim() || undefined,
        }),
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Decline failed (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderRecord;
  },

  async fetchPhotoObjectUrl(
    token: string,
    workOrderId: string,
  ): Promise<string | null> {
    const res = await fetch(
      `${API_BASE_URL}/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/photo`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  async fetchFieldPhotoObjectUrl(
    token: string,
    workOrderId: string,
    photoId: string,
  ): Promise<string | null> {
    const res = await fetch(
      `${API_BASE_URL}/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/photos/${encodeURIComponent(photoId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  markEnRoute(token: string, workOrderId: string): Promise<WorkOrderRecord> {
    return postCheckpointJson(
      token,
      `/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/en-route`,
      undefined,
      "Failed to mark En Route",
    );
  },

  markArrived(
    token: string,
    workOrderId: string,
    payload: { latitude?: number; longitude?: number } = {},
  ): Promise<WorkOrderRecord> {
    return postCheckpointJson(
      token,
      `/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/checkpoints/arrival`,
      payload,
      "Failed to mark site arrival",
    );
  },

  saveInspection(
    token: string,
    workOrderId: string,
    payload: {
      observations?: string;
      identified_issue?: IdentifiedIssueType;
    },
  ): Promise<WorkOrderRecord> {
    return postCheckpointJson(
      token,
      `/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/checkpoints/inspection`,
      payload,
      "Failed to save inspection details",
    );
  },

  submitFindings(
    token: string,
    workOrderId: string,
    payload: {
      observations: string;
      identified_issue: IdentifiedIssueType;
    },
  ): Promise<WorkOrderRecord> {
    return postCheckpointJson(
      token,
      `/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/checkpoints/submit-findings`,
      payload,
      "Failed to submit inspection findings",
    );
  },

  requestRepairAuthorisation(
    token: string,
    workOrderId: string,
  ): Promise<WorkOrderRecord> {
    return postCheckpointJson(
      token,
      `/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/checkpoints/request-authorisation`,
      undefined,
      "Failed to request repair approval",
    );
  },

  startRepair(token: string, workOrderId: string): Promise<WorkOrderRecord> {
    return postCheckpointJson(
      token,
      `/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/checkpoints/repair-start`,
      undefined,
      "Cannot start repair",
    );
  },

  submitRepair(
    token: string,
    workOrderId: string,
    payload: { repair_description: string; materials_used?: string },
  ): Promise<WorkOrderRecord> {
    return postCheckpointJson(
      token,
      `/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/checkpoints/repair-submit`,
      payload,
      "Failed to submit repair completion",
    );
  },

  markAwaitingVerification(
    token: string,
    workOrderId: string,
  ): Promise<WorkOrderRecord> {
    return postCheckpointJson(
      token,
      `/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/checkpoints/awaiting-verification`,
      undefined,
      "Failed to mark awaiting verification",
    );
  },

  async uploadFieldPhoto(
    token: string,
    workOrderId: string,
    category: PhotoCategory,
    file: File,
  ): Promise<WorkOrderPhotoRecord> {
    const form = new FormData();
    form.append("category", category);
    form.append("photo", file);
    const res = await fetch(
      `${API_BASE_URL}/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/photos`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to upload photograph (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderPhotoRecord;
  },

  async raiseBlocker(
    token: string,
    workOrderId: string,
    payload: { reason: BlockerReason; note?: string; photo?: File | null },
  ): Promise<WorkOrderBlockerRecord> {
    const form = new FormData();
    form.append("reason", payload.reason);
    if (payload.note?.trim()) form.append("note", payload.note.trim());
    if (payload.photo) form.append("photo", payload.photo);
    const res = await fetch(
      `${API_BASE_URL}/api/engineer/work-orders/${encodeURIComponent(workOrderId)}/blockers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to raise blocker (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderBlockerRecord;
  },

  async markNotificationRead(
    token: string,
    notificationId: string,
  ): Promise<void> {
    const res = await fetch(
      `${API_BASE_URL}/api/engineer/notifications/${encodeURIComponent(notificationId)}/read`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    handleUnauthorized(res);
  },
};
