import { API_BASE_URL } from "@/config/env";

export type ComplaintIssueType =
  | "Water pipeline leakage"
  | "Suspected pipe burst"
  | "Water overflow"
  | "Low water supply"
  | "Other";

export type ComplaintStatus =
  | "Submitted"
  | "Under Review"
  | "Assigned"
  | "Resolved";

export type ComplaintPriority = "Critical" | "High" | "Medium" | "Low";

export type WorkOrderStatus =
  | "Pending Acceptance"
  | "Accepted"
  | "Declined"
  | "En Route"
  | "Arrived at Site"
  | "Inspection in Progress"
  | "Findings Submitted"
  | "Awaiting Repair Approval"
  | "Repair in Progress"
  | "Repair Submitted"
  | "Awaiting Verification"
  | "Rework Requested"
  | "Resolved"
  | "Completed"
  | "Cancelled";

export type PublicTrackingStatus =
  | "Complaint Submitted"
  | "Under Authority Review"
  | "Engineer Assigned"
  | "Inspection in Progress"
  | "Repair in Progress"
  | "Awaiting Verification"
  | "Rework Required"
  | "Resolved";

export interface PublicTimelineEvent {
  event_id: string;
  public_title: string;
  public_detail: string;
  created_at_utc: string;
}

export interface PublicComplaintTrackingResponse {
  tracking_id: string;
  issue_type: ComplaintIssueType;
  location_text: string;
  description: string;
  has_photo: boolean;
  status: ComplaintStatus;
  public_status: PublicTrackingStatus;
  latest_update: string;
  priority: ComplaintPriority | null;
  work_order_id: string | null;
  work_order_progress: string | null;
  timeline: PublicTimelineEvent[];
  created_at_utc: string;
  updated_at_utc: string;
}

export interface ComplaintRecord {
  tracking_id: string;
  issue_type: ComplaintIssueType;
  location_text: string;
  latitude: number | null;
  longitude: number | null;
  description: string;
  contact_number: string | null;
  has_photo: boolean;
  photo_filename: string | null;
  status: ComplaintStatus;
  priority: ComplaintPriority | null;
  recommended_priority: ComplaintPriority;
  recommendation_reason: string;
  authority_notes: string | null;
  work_order_id: string | null;
  work_order_status: WorkOrderStatus | null;
  assigned_engineer_id: string | null;
  assigned_engineer_name: string | null;
  assigned_at_utc: string | null;
  created_at_utc: string;
  updated_at_utc: string;
}

export const complaintsApi = {
  async submitComplaint(params: {
    issueType: ComplaintIssueType;
    locationText: string;
    description: string;
    contactNumber?: string;
    latitude?: number | null;
    longitude?: number | null;
    photo?: File | null;
  }): Promise<ComplaintRecord> {
    const form = new FormData();
    form.append("issue_type", params.issueType);
    form.append("location_text", params.locationText.trim());
    form.append("description", params.description.trim());
    if (params.contactNumber?.trim()) {
      form.append("contact_number", params.contactNumber.trim());
    }
    if (params.latitude !== null && params.latitude !== undefined) {
      form.append("latitude", String(params.latitude));
    }
    if (params.longitude !== null && params.longitude !== undefined) {
      form.append("longitude", String(params.longitude));
    }
    if (params.photo) {
      form.append("photo", params.photo);
    }

    const res = await fetch(`${API_BASE_URL}/api/complaints`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      let msg = `Submission failed (HTTP ${res.status}).`;
      try {
        const body = (await res.json()) as { detail?: string };
        if (body?.detail) msg = body.detail;
      } catch {
        // ignore parse failure
      }
      throw new Error(msg);
    }
    return (await res.json()) as ComplaintRecord;
  },

  async trackComplaint(
    trackingId: string,
  ): Promise<PublicComplaintTrackingResponse> {
    const res = await fetch(
      `${API_BASE_URL}/api/complaints/${encodeURIComponent(trackingId.trim())}`,
    );
    if (!res.ok) {
      let msg = `Lookup failed (HTTP ${res.status}).`;
      try {
        const body = (await res.json()) as { detail?: string };
        if (body?.detail) msg = body.detail;
      } catch {
        // ignore parse failure
      }
      throw new Error(msg);
    }
    return (await res.json()) as PublicComplaintTrackingResponse;
  },

  photoUrl(trackingId: string): string {
    return `${API_BASE_URL}/api/complaints/${encodeURIComponent(trackingId)}/photo`;
  },
};
