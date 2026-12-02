"""Pydantic schemas for Citizen Portal, Authority Dashboard, Engineers, Work Orders, Checkpoints, and Blockers."""

from typing import Literal

from pydantic import BaseModel, Field

ComplaintIssueType = Literal[
    "Water pipeline leakage",
    "Suspected pipe burst",
    "Water overflow",
    "Low water supply",
    "Other",
]

ComplaintStatus = Literal["Submitted", "Under Review", "Assigned", "Resolved"]

ComplaintPriority = Literal["Critical", "High", "Medium", "Low"]

EngineerSpecialisation = Literal[
    "Pipeline Repair",
    "Valve Operations",
    "Leakage Inspection",
    "Electrical and Pump Maintenance",
    "General Maintenance",
]

EngineerAvailability = Literal["Available", "Assigned", "Busy", "Inactive"]

WorkOrderStatus = Literal[
    "Pending Acceptance",
    "Accepted",
    "Declined",
    "En Route",
    "Arrived at Site",
    "Inspection in Progress",
    "Findings Submitted",
    "Awaiting Repair Approval",
    "Repair in Progress",
    "Repair Submitted",
    "Awaiting Verification",
    "Rework Requested",
    "Resolved",
    "Completed",
    "Cancelled",
]

PublicTrackingStatus = Literal[
    "Complaint Submitted",
    "Under Authority Review",
    "Engineer Assigned",
    "Inspection in Progress",
    "Repair in Progress",
    "Awaiting Verification",
    "Rework Required",
    "Resolved",
]

DeclineReason = Literal[
    "unavailable",
    "incorrect specialisation",
    "insufficient equipment",
    "outside assigned zone",
    "emergency workload",
    "other",
]

IdentifiedIssueType = Literal[
    "Confirmed pipeline leakage",
    "Suspected pipeline leakage",
    "Valve-related issue",
    "Drainage or overflow issue",
    "No issue found",
    "Other",
]

RepairAuthorisationStatus = Literal["Pending", "Granted"]

BlockerReason = Literal[
    "Required equipment unavailable",
    "Valve cannot be located",
    "Site inaccessible",
    "Additional team required",
    "Incorrect suspected pipeline",
    "Other",
]

PhotoCategory = Literal["inspection", "repair_before", "repair_after", "blocker"]


class WorkOrderPhotoRecord(BaseModel):
    """Uploaded field photograph linked to a work order checkpoint or blocker."""

    photo_id: str
    work_order_id: str
    category: PhotoCategory
    filename: str
    uploaded_by: str
    uploaded_at_utc: str


class WorkOrderBlockerRecord(BaseModel):
    """Field blocker raised by an engineer and surfaced to authorities."""

    blocker_id: str
    work_order_id: str
    complaint_tracking_id: str
    engineer_id: str
    engineer_name: str
    reason: BlockerReason
    note: str | None = None
    photo_id: str | None = None
    created_at_utc: str


class ComplaintRecord(BaseModel):
    """Persisted citizen complaint record shared across public tracking and authority review."""

    tracking_id: str
    issue_type: ComplaintIssueType
    location_text: str
    latitude: float | None = None
    longitude: float | None = None
    description: str
    contact_number: str | None = None
    has_photo: bool = False
    photo_filename: str | None = None
    status: ComplaintStatus = Field(default="Submitted")
    priority: ComplaintPriority | None = None
    recommended_priority: ComplaintPriority = "Medium"
    recommendation_reason: str = ""
    authority_notes: str | None = None
    work_order_id: str | None = None
    work_order_status: WorkOrderStatus | None = None
    assigned_engineer_id: str | None = None
    assigned_engineer_name: str | None = None
    assigned_at_utc: str | None = None
    created_at_utc: str
    updated_at_utc: str


class EngineerRecord(BaseModel):
    """Persisted field engineer record (never exposes password_hash)."""

    engineer_id: str
    full_name: str
    contact_number: str
    specialisation: EngineerSpecialisation
    working_zone: str
    availability: EngineerAvailability
    is_active: bool = True
    active_workload: int = 0
    created_at_utc: str
    updated_at_utc: str


class EngineerCreateRequest(BaseModel):
    """Payload to register a new municipal engineer."""

    full_name: str
    contact_number: str
    specialisation: EngineerSpecialisation
    working_zone: str
    availability: EngineerAvailability = "Available"
    password: str | None = None


class EngineerUpdateRequest(BaseModel):
    """Payload to edit engineer details, availability, or active status."""

    full_name: str | None = None
    contact_number: str | None = None
    specialisation: EngineerSpecialisation | None = None
    working_zone: str | None = None
    availability: EngineerAvailability | None = None
    is_active: bool | None = None
    password: str | None = None


class WorkOrderRecord(BaseModel):
    """Persisted work order linking a complaint, engineer, checkpoints, repairs, and blockers."""

    work_order_id: str
    complaint_tracking_id: str
    engineer_id: str
    engineer_name: str
    engineer_specialisation: str
    engineer_zone: str
    priority: ComplaintPriority
    instructions: str
    deadline_utc: str
    assigned_at_utc: str
    assigned_by: str
    status: WorkOrderStatus = "Pending Acceptance"
    accepted_at_utc: str | None = None
    declined_at_utc: str | None = None
    decline_reason: str | None = None
    decline_explanation: str | None = None
    # Checkpoint 1-7 fields
    en_route_at_utc: str | None = None
    arrived_at_utc: str | None = None
    arrival_latitude: float | None = None
    arrival_longitude: float | None = None
    inspection_started_at_utc: str | None = None
    inspection_observations: str | None = None
    inspection_saved_at_utc: str | None = None
    identified_issue: IdentifiedIssueType | None = None
    findings_submitted_at_utc: str | None = None
    repair_authorisation_status: RepairAuthorisationStatus = "Pending"
    repair_authorised_at_utc: str | None = None
    repair_authorised_by: str | None = None
    repair_started_at_utc: str | None = None
    repair_description: str | None = None
    materials_used: str | None = None
    repair_submitted_at_utc: str | None = None
    awaiting_verification_at_utc: str | None = None
    # Authority verification & rework fields
    verified_by: str | None = None
    verified_at_utc: str | None = None
    verification_review_note: str | None = None
    verification_reviewed_by: str | None = None
    verification_reviewed_at_utc: str | None = None
    rework_reason: str | None = None
    rework_requested_by: str | None = None
    rework_requested_at_utc: str | None = None
    photos: list[WorkOrderPhotoRecord] = Field(default_factory=list)
    blockers: list[WorkOrderBlockerRecord] = Field(default_factory=list)
    # Enriched complaint context
    issue_type: ComplaintIssueType | None = None
    location_text: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    complaint_description: str | None = None
    has_photo: bool = False


class WorkOrderAssignRequest(BaseModel):
    """Payload to assign an engineer to a complaint and create a work order."""

    engineer_id: str
    priority: ComplaintPriority
    instructions: str
    deadline_utc: str


class WorkOrderAssignResponse(BaseModel):
    """Response returned after confirming work order assignment."""

    work_order: WorkOrderRecord
    complaint: ComplaintRecord
    engineer: EngineerRecord


class WorkOrderDeclineRequest(BaseModel):
    """Payload for an engineer declining a pending work order."""

    reason: DeclineReason
    explanation: str | None = None


class WorkOrderArrivalRequest(BaseModel):
    """Checkpoint 1 payload for marking site arrival with optional GPS coordinates."""

    latitude: float | None = None
    longitude: float | None = None


class WorkOrderInspectionRequest(BaseModel):
    """Checkpoint 2 & 3 payload for saving inspection observations and issue identification."""

    observations: str | None = None
    identified_issue: IdentifiedIssueType | None = None


class WorkOrderSubmitFindingsRequest(BaseModel):
    """Checkpoint 4 payload for submitting inspection findings."""

    observations: str
    identified_issue: IdentifiedIssueType


class WorkOrderSubmitRepairRequest(BaseModel):
    """Checkpoint 6 & 7 payload for saving/submitting repair execution details."""

    repair_description: str
    materials_used: str | None = None


class WorkOrderVerifyApproveRequest(BaseModel):
    """Authority approval payload to close a verified repair and resolve the complaint."""

    note: str | None = None


class WorkOrderRequestReworkRequest(BaseModel):
    """Authority rework payload requiring a reason for the assigned engineer."""

    reason: str


class WorkOrderKeepUnderReviewRequest(BaseModel):
    """Authority payload to keep a work order under verification with a review note."""

    note: str


class PublicTimelineEvent(BaseModel):
    """Chronological public-safe complaint lifecycle event."""

    event_id: str
    public_title: str
    public_detail: str
    created_at_utc: str


class PublicComplaintTrackingResponse(BaseModel):
    """Sanitised public tracking view hiding private contact, engineer, and internal authority fields."""

    tracking_id: str
    issue_type: ComplaintIssueType
    location_text: str
    description: str
    has_photo: bool = False
    status: ComplaintStatus
    public_status: PublicTrackingStatus
    latest_update: str
    priority: ComplaintPriority | None = None
    work_order_id: str | None = None
    work_order_progress: str | None = None
    timeline: list[PublicTimelineEvent] = Field(default_factory=list)
    created_at_utc: str
    updated_at_utc: str


class EngineerNotification(BaseModel):
    """In-app notification stored for an assigned engineer (assignments & rework requests)."""

    notification_id: str
    event_type: Literal["WORK_ORDER_ASSIGNED", "WORK_ORDER_REWORK_REQUESTED"]
    work_order_id: str
    complaint_tracking_id: str
    title: str
    message: str
    is_read: bool = False
    created_at_utc: str


class AuthorityNotification(BaseModel):
    """In-app notification stored for authority review."""

    notification_id: str
    event_type: Literal[
        "WORK_ORDER_ACCEPTED",
        "WORK_ORDER_DECLINED",
        "WORK_ORDER_FINDINGS_SUBMITTED",
        "WORK_ORDER_REPAIR_SUBMITTED",
        "WORK_ORDER_REWORK_RESUBMITTED",
        "WORK_ORDER_BLOCKER_RAISED",
    ]
    work_order_id: str
    complaint_tracking_id: str
    engineer_id: str
    engineer_name: str
    title: str
    message: str
    is_read: bool = False
    created_at_utc: str


class AuthorityLoginRequest(BaseModel):
    """Prototype authority login payload."""

    username: str
    password: str


class AuthoritySessionResponse(BaseModel):
    """Authenticated authority session response."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    username: str
    role: Literal["authority"] = "authority"


class EngineerLoginRequest(BaseModel):
    """Engineer login payload using Engineer ID and password."""

    engineer_id: str
    password: str


class EngineerSessionResponse(BaseModel):
    """Authenticated engineer session response."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    engineer: EngineerRecord
    role: Literal["engineer"] = "engineer"


class EngineerDashboardSummary(BaseModel):
    """Real summary counts for a specific logged-in engineer."""

    total_assigned: int
    pending_acceptance: int
    accepted: int
    in_progress: int
    completed_awaiting_verification: int


class EngineerDashboardResponse(BaseModel):
    """Authenticated engineer dashboard payload."""

    engineer: EngineerRecord
    summary: EngineerDashboardSummary
    work_orders: list[WorkOrderRecord]
    notifications: list[EngineerNotification] = Field(default_factory=list)


class AuthorityComplaintUpdateRequest(BaseModel):
    """Authority update payload for complaint priority, review status, or notes."""

    priority: ComplaintPriority | None = None
    status: Literal["Submitted", "Under Review"] | None = None
    authority_notes: str | None = None


class AuthorityDashboardSummary(BaseModel):
    """Real summary counts computed from stored SQLite complaint records."""

    total_complaints: int
    newly_submitted: int
    under_review: int
    assigned_work_orders: int
    resolved_complaints: int


class AuthorityComplaintsListResponse(BaseModel):
    """Authority dashboard payload combining real counts, complaints, and notifications."""

    summary: AuthorityDashboardSummary
    complaints: list[ComplaintRecord]
    notifications: list[AuthorityNotification] = Field(default_factory=list)
    engineer_records_available: bool
    engineer_records_notice: str
