import { API_BASE_URL } from "@/config/env";
import type {
  ComplaintPriority,
  ComplaintRecord,
  WorkOrderStatus,
} from "@/services/complaintsApi";

export type { WorkOrderStatus };

const TOKEN_STORAGE_KEY = "aquapilot_authority_token";
const USER_STORAGE_KEY = "aquapilot_authority_user";

export type EngineerSpecialisation =
  | "Pipeline Repair"
  | "Valve Operations"
  | "Leakage Inspection"
  | "Electrical and Pump Maintenance"
  | "General Maintenance";

export type EngineerAvailability =
  | "Available"
  | "Assigned"
  | "Busy"
  | "Inactive";

export type IdentifiedIssueType =
  | "Confirmed pipeline leakage"
  | "Suspected pipeline leakage"
  | "Valve-related issue"
  | "Drainage or overflow issue"
  | "No issue found"
  | "Other";

export type RepairAuthorisationStatus = "Pending" | "Granted";

export type BlockerReason =
  | "Required equipment unavailable"
  | "Valve cannot be located"
  | "Site inaccessible"
  | "Additional team required"
  | "Incorrect suspected pipeline"
  | "Other";

export type PhotoCategory =
  | "inspection"
  | "repair_before"
  | "repair_after"
  | "blocker";

export interface WorkOrderPhotoRecord {
  photo_id: string;
  work_order_id: string;
  category: PhotoCategory;
  filename: string;
  uploaded_by: string;
  uploaded_at_utc: string;
}

export interface WorkOrderBlockerRecord {
  blocker_id: string;
  work_order_id: string;
  complaint_tracking_id: string;
  engineer_id: string;
  engineer_name: string;
  reason: BlockerReason;
  note: string | null;
  photo_id: string | null;
  created_at_utc: string;
}

export interface EngineerRecord {
  engineer_id: string;
  full_name: string;
  contact_number: string;
  specialisation: EngineerSpecialisation;
  working_zone: string;
  availability: EngineerAvailability;
  is_active: boolean;
  active_workload: number;
  created_at_utc: string;
  updated_at_utc: string;
}

export interface WorkOrderRecord {
  work_order_id: string;
  complaint_tracking_id: string;
  engineer_id: string;
  engineer_name: string;
  engineer_specialisation: string;
  engineer_zone: string;
  priority: ComplaintPriority;
  instructions: string;
  deadline_utc: string;
  assigned_at_utc: string;
  assigned_by: string;
  status: WorkOrderStatus;
  accepted_at_utc: string | null;
  declined_at_utc: string | null;
  decline_reason: string | null;
  decline_explanation: string | null;
  en_route_at_utc?: string | null;
  arrived_at_utc?: string | null;
  arrival_latitude?: number | null;
  arrival_longitude?: number | null;
  inspection_started_at_utc?: string | null;
  inspection_observations?: string | null;
  inspection_saved_at_utc?: string | null;
  identified_issue?: IdentifiedIssueType | null;
  findings_submitted_at_utc?: string | null;
  repair_authorisation_status?: RepairAuthorisationStatus;
  repair_authorised_at_utc?: string | null;
  repair_authorised_by?: string | null;
  repair_started_at_utc?: string | null;
  repair_description?: string | null;
  materials_used?: string | null;
  repair_submitted_at_utc?: string | null;
  awaiting_verification_at_utc?: string | null;
  verified_by?: string | null;
  verified_at_utc?: string | null;
  verification_review_note?: string | null;
  verification_reviewed_by?: string | null;
  verification_reviewed_at_utc?: string | null;
  rework_reason?: string | null;
  rework_requested_by?: string | null;
  rework_requested_at_utc?: string | null;
  photos?: WorkOrderPhotoRecord[];
  blockers?: WorkOrderBlockerRecord[];
  issue_type?: string | null;
  location_text?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  complaint_description?: string | null;
  has_photo?: boolean;
}

export interface AuthorityNotification {
  notification_id: string;
  event_type:
    | "WORK_ORDER_ACCEPTED"
    | "WORK_ORDER_DECLINED"
    | "WORK_ORDER_FINDINGS_SUBMITTED"
    | "WORK_ORDER_REPAIR_SUBMITTED"
    | "WORK_ORDER_REWORK_RESUBMITTED"
    | "WORK_ORDER_BLOCKER_RAISED";
  work_order_id: string;
  complaint_tracking_id: string;
  engineer_id: string;
  engineer_name: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at_utc: string;
}

export interface WorkOrderAssignResponse {
  work_order: WorkOrderRecord;
  complaint: ComplaintRecord;
  engineer: EngineerRecord;
}

export interface AuthoritySession {
  access_token: string;
  username: string;
  role: "authority";
}

export interface AuthorityDashboardSummary {
  total_complaints: number;
  newly_submitted: number;
  under_review: number;
  assigned_work_orders: number;
  resolved_complaints: number;
}

export interface AuthorityComplaintsResponse {
  summary: AuthorityDashboardSummary;
  complaints: ComplaintRecord[];
  notifications: AuthorityNotification[];
  engineer_records_available: boolean;
  engineer_records_notice: string;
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
    authorityApi.clearSession();
    throw new Error("UNAUTHORIZED");
  }
}

export const authorityApi = {
  getStoredSession(): { token: string; username: string } | null {
    const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    const username = sessionStorage.getItem(USER_STORAGE_KEY);
    if (!token) return null;
    return { token, username: username ?? "authority" };
  },

  clearSession(): void {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(USER_STORAGE_KEY);
  },

  async login(username: string, password: string): Promise<AuthoritySession> {
    const res = await fetch(`${API_BASE_URL}/api/authority/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      throw new Error(
        await readError(res, `Login failed (HTTP ${res.status}).`),
      );
    }
    const session = (await res.json()) as AuthoritySession;
    sessionStorage.setItem(TOKEN_STORAGE_KEY, session.access_token);
    sessionStorage.setItem(USER_STORAGE_KEY, session.username);
    return session;
  },

  async listComplaints(token: string): Promise<AuthorityComplaintsResponse> {
    const res = await fetch(`${API_BASE_URL}/api/authority/complaints`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to load complaints (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as AuthorityComplaintsResponse;
  },

  async updateComplaint(
    token: string,
    trackingId: string,
    payload: {
      priority?: ComplaintPriority;
      status?: "Submitted" | "Under Review";
      authority_notes?: string;
    },
  ): Promise<ComplaintRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/complaints/${encodeURIComponent(trackingId)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Update failed (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as ComplaintRecord;
  },

  async listEngineers(token: string): Promise<EngineerRecord[]> {
    const res = await fetch(`${API_BASE_URL}/api/authority/engineers`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to load engineers (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as EngineerRecord[];
  },

  async createEngineer(
    token: string,
    payload: {
      full_name: string;
      contact_number: string;
      specialisation: EngineerSpecialisation;
      working_zone: string;
      availability: EngineerAvailability;
      password?: string;
    },
  ): Promise<EngineerRecord> {
    const res = await fetch(`${API_BASE_URL}/api/authority/engineers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to add engineer (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as EngineerRecord;
  },

  async updateEngineer(
    token: string,
    engineerId: string,
    payload: {
      full_name?: string;
      contact_number?: string;
      specialisation?: EngineerSpecialisation;
      working_zone?: string;
      availability?: EngineerAvailability;
      is_active?: boolean;
    },
  ): Promise<EngineerRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/engineers/${encodeURIComponent(engineerId)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to update engineer (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as EngineerRecord;
  },

  async assignWorkOrder(
    token: string,
    trackingId: string,
    payload: {
      engineer_id: string;
      priority: ComplaintPriority;
      instructions: string;
      deadline_utc: string;
    },
  ): Promise<WorkOrderAssignResponse> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/complaints/${encodeURIComponent(trackingId)}/assign`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Assignment failed (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderAssignResponse;
  },

  async listWorkOrders(token: string): Promise<WorkOrderRecord[]> {
    const res = await fetch(`${API_BASE_URL}/api/authority/work-orders`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to load work orders (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderRecord[];
  },

  async getWorkOrder(
    token: string,
    workOrderId: string,
  ): Promise<WorkOrderRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/work-orders/${encodeURIComponent(workOrderId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Failed to load work order (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderRecord;
  },

  async authoriseRepair(
    token: string,
    workOrderId: string,
  ): Promise<WorkOrderRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/work-orders/${encodeURIComponent(workOrderId)}/authorise-repair`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Repair authorisation failed (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderRecord;
  },

  async approveAndCloseWorkOrder(
    token: string,
    workOrderId: string,
    note?: string,
  ): Promise<WorkOrderRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/work-orders/${encodeURIComponent(workOrderId)}/verify/approve`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ note: note?.trim() || undefined }),
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Approval failed (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderRecord;
  },

  async requestWorkOrderRework(
    token: string,
    workOrderId: string,
    reason: string,
  ): Promise<WorkOrderRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/work-orders/${encodeURIComponent(workOrderId)}/verify/rework`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: reason.trim() }),
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Rework request failed (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderRecord;
  },

  async keepWorkOrderUnderReview(
    token: string,
    workOrderId: string,
    note: string,
  ): Promise<WorkOrderRecord> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/work-orders/${encodeURIComponent(workOrderId)}/verify/keep-under-review`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ note: note.trim() }),
      },
    );
    handleUnauthorized(res);
    if (!res.ok) {
      throw new Error(
        await readError(res, `Review save failed (HTTP ${res.status}).`),
      );
    }
    return (await res.json()) as WorkOrderRecord;
  },

  async fetchWorkOrderFieldPhotoUrl(
    token: string,
    workOrderId: string,
    photoId: string,
  ): Promise<string | null> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/work-orders/${encodeURIComponent(workOrderId)}/photos/${encodeURIComponent(photoId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  async markNotificationRead(
    token: string,
    notificationId: string,
  ): Promise<void> {
    const res = await fetch(
      `${API_BASE_URL}/api/authority/notifications/${encodeURIComponent(notificationId)}/read`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    handleUnauthorized(res);
  },
};
