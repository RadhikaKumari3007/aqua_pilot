"""Protected Municipal Authority routes for complaints, engineers, work orders, and notifications."""

from __future__ import annotations

import hmac
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from app.core.auth import require_authority, sign_role_token
from app.core.config import settings
from app.schemas.complaints import (
    AuthorityComplaintUpdateRequest,
    AuthorityComplaintsListResponse,
    AuthorityDashboardSummary,
    AuthorityLoginRequest,
    AuthorityNotification,
    AuthoritySessionResponse,
    ComplaintRecord,
    EngineerCreateRequest,
    EngineerRecord,
    EngineerUpdateRequest,
    WorkOrderAssignRequest,
    WorkOrderAssignResponse,
    WorkOrderKeepUnderReviewRequest,
    WorkOrderRecord,
    WorkOrderRequestReworkRequest,
    WorkOrderVerifyApproveRequest,
)
from app.storage.complaints_store import complaint_store

router = APIRouter(prefix="/authority", tags=["authority"])


@router.post("/login", response_model=AuthoritySessionResponse)
def authority_login(payload: AuthorityLoginRequest) -> AuthoritySessionResponse:
    user_ok = hmac.compare_digest(payload.username.strip(), settings.authority_username)
    pass_ok = hmac.compare_digest(payload.password, settings.authority_password)
    if not (user_ok and pass_ok):
        raise HTTPException(status_code=401, detail="Invalid authority username or password.")

    token = sign_role_token(settings.authority_username, role="authority")
    return AuthoritySessionResponse(
        access_token=token,
        username=settings.authority_username,
        role="authority",
    )


@router.get("/me")
def authority_me(session: Annotated[dict, Depends(require_authority)]) -> dict:
    return {"username": session["sub"], "role": session["role"]}


@router.get("/complaints", response_model=AuthorityComplaintsListResponse)
def list_authority_complaints(
    _session: Annotated[dict, Depends(require_authority)],
) -> AuthorityComplaintsListResponse:
    complaints = complaint_store.list_all()
    engineers = complaint_store.list_engineers()
    notifications = complaint_store.list_notifications()
    has_active_engineers = any(e.is_active for e in engineers)
    summary = AuthorityDashboardSummary(
        total_complaints=len(complaints),
        newly_submitted=sum(1 for c in complaints if c.status == "Submitted"),
        under_review=sum(1 for c in complaints if c.status == "Under Review"),
        assigned_work_orders=sum(1 for c in complaints if c.status == "Assigned"),
        resolved_complaints=sum(1 for c in complaints if c.status == "Resolved"),
    )
    return AuthorityComplaintsListResponse(
        summary=summary,
        complaints=complaints,
        notifications=notifications,
        engineer_records_available=has_active_engineers,
        engineer_records_notice=(
            f"{sum(1 for e in engineers if e.is_active)} active engineer(s) registered in SQLite."
            if has_active_engineers
            else "No active engineers are registered yet. Register an engineer under Engineer Management first."
        ),
    )


@router.patch("/complaints/{tracking_id}", response_model=ComplaintRecord)
def update_authority_complaint(
    tracking_id: str,
    payload: AuthorityComplaintUpdateRequest,
    _session: Annotated[dict, Depends(require_authority)],
) -> ComplaintRecord:
    updated = complaint_store.update_authority_fields(
        tracking_id,
        priority=payload.priority,
        status=payload.status,
        authority_notes=payload.authority_notes,
    )
    if not updated:
        raise HTTPException(status_code=404, detail=f"Complaint '{tracking_id}' not found.")
    return updated


@router.get("/engineers", response_model=list[EngineerRecord])
def list_engineers(
    _session: Annotated[dict, Depends(require_authority)],
) -> list[EngineerRecord]:
    return complaint_store.list_engineers()


@router.post("/engineers", response_model=EngineerRecord, status_code=201)
def create_engineer(
    payload: EngineerCreateRequest,
    _session: Annotated[dict, Depends(require_authority)],
) -> EngineerRecord:
    if not payload.full_name.strip():
        raise HTTPException(status_code=400, detail="Full name is required.")
    if not payload.contact_number.strip():
        raise HTTPException(status_code=400, detail="Contact number is required.")
    if not payload.working_zone.strip():
        raise HTTPException(status_code=400, detail="Assigned working zone is required.")
    return complaint_store.create_engineer(payload)


@router.patch("/engineers/{engineer_id}", response_model=EngineerRecord)
def update_engineer(
    engineer_id: str,
    payload: EngineerUpdateRequest,
    _session: Annotated[dict, Depends(require_authority)],
) -> EngineerRecord:
    if payload.full_name is not None and not payload.full_name.strip():
        raise HTTPException(status_code=400, detail="Full name cannot be blank.")
    if payload.contact_number is not None and not payload.contact_number.strip():
        raise HTTPException(status_code=400, detail="Contact number cannot be blank.")
    if payload.working_zone is not None and not payload.working_zone.strip():
        raise HTTPException(status_code=400, detail="Working zone cannot be blank.")

    updated = complaint_store.update_engineer(engineer_id, payload)
    if not updated:
        raise HTTPException(status_code=404, detail=f"Engineer '{engineer_id}' not found.")
    return updated


@router.post(
    "/complaints/{tracking_id}/assign",
    response_model=WorkOrderAssignResponse,
    status_code=201,
)
def assign_complaint_to_engineer(
    tracking_id: str,
    payload: WorkOrderAssignRequest,
    session: Annotated[dict, Depends(require_authority)],
) -> WorkOrderAssignResponse:
    if not payload.engineer_id.strip():
        raise HTTPException(status_code=400, detail="Engineer selection is required.")
    if not payload.instructions.strip():
        raise HTTPException(status_code=400, detail="Assignment instructions are required.")
    if not payload.deadline_utc.strip():
        raise HTTPException(status_code=400, detail="Assignment deadline is required.")

    try:
        wo, comp, eng = complaint_store.assign_work_order(
            tracking_id=tracking_id,
            payload=payload,
            assigned_by=session["sub"],
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except ValueError as exc:
        if "DUPLICATE_ASSIGNMENT" in str(exc):
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return WorkOrderAssignResponse(work_order=wo, complaint=comp, engineer=eng)


@router.get("/work-orders", response_model=list[WorkOrderRecord])
def list_work_orders(
    _session: Annotated[dict, Depends(require_authority)],
) -> list[WorkOrderRecord]:
    return complaint_store.list_work_orders()


@router.get("/work-orders/{work_order_id}", response_model=WorkOrderRecord)
def get_work_order(
    work_order_id: str,
    _session: Annotated[dict, Depends(require_authority)],
) -> WorkOrderRecord:
    wo = complaint_store.get_work_order(work_order_id)
    if not wo:
        raise HTTPException(status_code=404, detail=f"Work order '{work_order_id}' not found.")
    return wo


@router.get("/work-orders/{work_order_id}/photos/{photo_id}")
def get_authority_work_order_photo(
    work_order_id: str,
    photo_id: str,
    _session: Annotated[dict, Depends(require_authority)],
) -> FileResponse:
    wo = complaint_store.get_work_order(work_order_id)
    if not wo:
        raise HTTPException(status_code=404, detail=f"Work order '{work_order_id}' not found.")
    photo = complaint_store.get_work_order_photo(photo_id)
    if not photo or photo.work_order_id != wo.work_order_id:
        raise HTTPException(status_code=404, detail="Field photograph not found.")
    photo_path = Path(settings.upload_dir) / "work_orders" / wo.work_order_id / photo.filename
    if not photo_path.exists():
        raise HTTPException(status_code=404, detail="Photograph file missing.")
    return FileResponse(photo_path)


@router.post("/work-orders/{work_order_id}/authorise-repair", response_model=WorkOrderRecord)
def authorise_work_order_repair(
    work_order_id: str,
    session: Annotated[dict, Depends(require_authority)],
) -> WorkOrderRecord:
    try:
        return complaint_store.authorise_repair(
            work_order_id,
            authorised_by=str(session["sub"]),
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/notifications", response_model=list[AuthorityNotification])
def list_authority_notifications(
    _session: Annotated[dict, Depends(require_authority)],
) -> list[AuthorityNotification]:
    return complaint_store.list_notifications()


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    _session: Annotated[dict, Depends(require_authority)],
) -> dict:
    ok = complaint_store.mark_notification_read(notification_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return {"ok": True}


def _run_verify_action(fn, *args, **kwargs) -> WorkOrderRecord:
    try:
        return fn(*args, **kwargs)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.post("/work-orders/{work_order_id}/verify/approve", response_model=WorkOrderRecord)
def approve_and_close_work_order(
    work_order_id: str,
    payload: WorkOrderVerifyApproveRequest,
    session: Annotated[dict, Depends(require_authority)],
) -> WorkOrderRecord:
    return _run_verify_action(
        complaint_store.verify_approve_and_close,
        work_order_id,
        verified_by=str(session["sub"]),
        note=payload.note,
    )


@router.post("/work-orders/{work_order_id}/verify/rework", response_model=WorkOrderRecord)
def request_work_order_rework(
    work_order_id: str,
    payload: WorkOrderRequestReworkRequest,
    session: Annotated[dict, Depends(require_authority)],
) -> WorkOrderRecord:
    return _run_verify_action(
        complaint_store.verify_request_rework,
        work_order_id,
        reviewed_by=str(session["sub"]),
        reason=payload.reason,
    )


@router.post(
    "/work-orders/{work_order_id}/verify/keep-under-review",
    response_model=WorkOrderRecord,
)
def keep_work_order_under_review(
    work_order_id: str,
    payload: WorkOrderKeepUnderReviewRequest,
    session: Annotated[dict, Depends(require_authority)],
) -> WorkOrderRecord:
    return _run_verify_action(
        complaint_store.verify_keep_under_review,
        work_order_id,
        reviewed_by=str(session["sub"]),
        note=payload.note,
    )
