"""Protected Engineer Portal routes for viewing assigned work orders and field workflow checkpoints."""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.core.auth import require_engineer, sign_role_token
from app.core.config import settings
from app.schemas.complaints import (
    BlockerReason,
    EngineerCreateRequest,
    EngineerDashboardResponse,
    EngineerDashboardSummary,
    EngineerLoginRequest,
    EngineerSessionResponse,
    PhotoCategory,
    WorkOrderArrivalRequest,
    WorkOrderBlockerRecord,
    WorkOrderDeclineRequest,
    WorkOrderInspectionRequest,
    WorkOrderPhotoRecord,
    WorkOrderRecord,
    WorkOrderSubmitFindingsRequest,
    WorkOrderSubmitRepairRequest,
)
from app.storage.complaints_store import complaint_store

router = APIRouter(prefix="/engineer", tags=["engineer"])

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
MAX_PHOTO_BYTES = 5 * 1024 * 1024

IN_PROGRESS_STATUSES = {
    "En Route",
    "Arrived at Site",
    "Inspection in Progress",
    "Findings Submitted",
    "Awaiting Repair Approval",
    "Repair in Progress",
    "Rework Requested",
}
AWAITING_VERIFICATION_STATUSES = {
    "Repair Submitted",
    "Awaiting Verification",
    "Resolved",
    "Completed",
}


def _map_store_errors(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


async def _validate_upload_bytes(photo: UploadFile) -> tuple[str, bytes]:
    if not photo.filename:
        raise HTTPException(status_code=400, detail="Photograph file is required.")
    ext = Path(photo.filename).suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format. Please upload JPG, PNG, WEBP, or GIF.",
        )
    img_bytes = await photo.read()
    if len(img_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded photograph is empty.")
    if len(img_bytes) > MAX_PHOTO_BYTES:
        raise HTTPException(
            status_code=400,
            detail="Uploaded image exceeds the 5 MB size limit.",
        )
    return ext, img_bytes


def _write_work_order_photo_file(work_order_id: str, filename: str, img_bytes: bytes) -> None:
    photo_dir = Path(settings.upload_dir) / "work_orders" / work_order_id
    photo_dir.mkdir(parents=True, exist_ok=True)
    (photo_dir / filename).write_bytes(img_bytes)


@router.post("/login", response_model=EngineerSessionResponse)
def engineer_login(payload: EngineerLoginRequest) -> EngineerSessionResponse:
    engineer = complaint_store.authenticate_engineer(
        payload.engineer_id.strip(), payload.password
    )
    if not engineer:
        raise HTTPException(status_code=401, detail="Invalid Engineer ID or password.")
    if not engineer.is_active:
        raise HTTPException(
            status_code=403,
            detail="This engineer account is inactive. Contact the municipal authority.",
        )

    token = sign_role_token(
        engineer.full_name,
        role="engineer",
        engineer_id=engineer.engineer_id,
    )
    return EngineerSessionResponse(
        access_token=token,
        engineer=engineer,
        role="engineer",
    )


@router.post("/register", response_model=EngineerSessionResponse, status_code=201)
def engineer_self_register(payload: EngineerCreateRequest) -> EngineerSessionResponse:
    clean_name = payload.full_name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Full name is required.")
    existing = [
        e for e in complaint_store.list_engineers()
        if e.full_name.strip().lower() == clean_name.lower()
    ]
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"Engineer '{clean_name}' already exists ({existing[0].engineer_id}). Sign in instead.",
        )
    engineer = complaint_store.create_engineer(payload)
    token = sign_role_token(
        engineer.full_name,
        role="engineer",
        engineer_id=engineer.engineer_id,
    )
    return EngineerSessionResponse(
        access_token=token,
        engineer=engineer,
        role="engineer",
    )


@router.get("/dashboard", response_model=EngineerDashboardResponse)
def get_engineer_dashboard(
    session: Annotated[dict, Depends(require_engineer)],
) -> EngineerDashboardResponse:
    eng_id = str(session["engineer_id"])
    engineer = complaint_store.get_engineer(eng_id)
    if not engineer:
        raise HTTPException(status_code=404, detail="Engineer account not found.")

    work_orders = complaint_store.list_work_orders(engineer_id=eng_id)
    notifications = complaint_store.list_engineer_notifications(eng_id)
    summary = EngineerDashboardSummary(
        total_assigned=len(work_orders),
        pending_acceptance=sum(1 for w in work_orders if w.status == "Pending Acceptance"),
        accepted=sum(1 for w in work_orders if w.status == "Accepted"),
        in_progress=sum(1 for w in work_orders if w.status in IN_PROGRESS_STATUSES),
        completed_awaiting_verification=sum(
            1 for w in work_orders if w.status in AWAITING_VERIFICATION_STATUSES
        ),
    )
    return EngineerDashboardResponse(
        engineer=engineer,
        summary=summary,
        work_orders=work_orders,
        notifications=notifications,
    )


@router.post("/notifications/{notification_id}/read")
def mark_engineer_notification_read(
    notification_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> dict:
    ok = complaint_store.mark_engineer_notification_read(
        notification_id,
        engineer_id=str(session["engineer_id"]),
    )
    if not ok:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return {"ok": True}


@router.get("/work-orders/{work_order_id}", response_model=WorkOrderRecord)
def get_engineer_work_order(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    eng_id = str(session["engineer_id"])
    wo = complaint_store.get_work_order(work_order_id)
    if not wo:
        raise HTTPException(status_code=404, detail=f"Work order '{work_order_id}' not found.")
    if wo.engineer_id.upper() != eng_id.upper():
        raise HTTPException(
            status_code=403,
            detail="You are only authorised to view work orders assigned to your account.",
        )
    return wo


@router.get("/work-orders/{work_order_id}/photo")
def get_engineer_work_order_photo(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> FileResponse:
    eng_id = str(session["engineer_id"])
    wo = complaint_store.get_work_order(work_order_id)
    if not wo:
        raise HTTPException(status_code=404, detail="Work order not found.")
    if wo.engineer_id.upper() != eng_id.upper():
        raise HTTPException(status_code=403, detail="Access denied to unassigned work order.")
    comp = complaint_store.get_by_tracking_id(wo.complaint_tracking_id)
    if not comp or not comp.has_photo or not comp.photo_filename:
        raise HTTPException(status_code=404, detail="No photograph attached to complaint.")
    photo_path = Path(settings.upload_dir) / "complaints" / comp.photo_filename
    if not photo_path.exists():
        raise HTTPException(status_code=404, detail="Photograph file missing.")
    return FileResponse(photo_path)


@router.post("/work-orders/{work_order_id}/accept", response_model=WorkOrderRecord)
def accept_work_order(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.accept_work_order,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
    )


@router.post("/work-orders/{work_order_id}/decline", response_model=WorkOrderRecord)
def decline_work_order(
    work_order_id: str,
    payload: WorkOrderDeclineRequest,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.decline_work_order,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
        reason=payload.reason,
        explanation=payload.explanation,
    )


@router.post("/work-orders/{work_order_id}/en-route", response_model=WorkOrderRecord)
def mark_en_route(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.mark_en_route,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
    )


@router.post(
    "/work-orders/{work_order_id}/checkpoints/arrival",
    response_model=WorkOrderRecord,
)
def checkpoint_arrival(
    work_order_id: str,
    payload: WorkOrderArrivalRequest,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.mark_arrived,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
        latitude=payload.latitude,
        longitude=payload.longitude,
    )


@router.post(
    "/work-orders/{work_order_id}/checkpoints/inspection",
    response_model=WorkOrderRecord,
)
def checkpoint_inspection(
    work_order_id: str,
    payload: WorkOrderInspectionRequest,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.save_inspection,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
        observations=payload.observations,
        identified_issue=payload.identified_issue,
    )


@router.post(
    "/work-orders/{work_order_id}/checkpoints/submit-findings",
    response_model=WorkOrderRecord,
)
def checkpoint_submit_findings(
    work_order_id: str,
    payload: WorkOrderSubmitFindingsRequest,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.submit_findings,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
        observations=payload.observations,
        identified_issue=payload.identified_issue,
    )


@router.post(
    "/work-orders/{work_order_id}/checkpoints/request-authorisation",
    response_model=WorkOrderRecord,
)
def checkpoint_request_authorisation(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.request_repair_approval,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
    )


@router.post(
    "/work-orders/{work_order_id}/checkpoints/repair-start",
    response_model=WorkOrderRecord,
)
def checkpoint_repair_start(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.start_repair,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
    )


@router.post(
    "/work-orders/{work_order_id}/checkpoints/repair-submit",
    response_model=WorkOrderRecord,
)
def checkpoint_repair_submit(
    work_order_id: str,
    payload: WorkOrderSubmitRepairRequest,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.submit_repair,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
        repair_description=payload.repair_description,
        materials_used=payload.materials_used,
    )


@router.post(
    "/work-orders/{work_order_id}/checkpoints/awaiting-verification",
    response_model=WorkOrderRecord,
)
def checkpoint_awaiting_verification(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> WorkOrderRecord:
    return _map_store_errors(
        complaint_store.mark_awaiting_verification,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
    )


@router.post(
    "/work-orders/{work_order_id}/photos",
    response_model=WorkOrderPhotoRecord,
    status_code=201,
)
async def upload_work_order_photo(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
    category: PhotoCategory = Form(...),
    photo: UploadFile = File(...),
) -> WorkOrderPhotoRecord:
    ext, img_bytes = await _validate_upload_bytes(photo)
    filename = f"{category}_{uuid.uuid4().hex[:8]}{ext}"
    record = _map_store_errors(
        complaint_store.add_work_order_photo,
        work_order_id,
        engineer_id=str(session["engineer_id"]),
        category=category,
        filename=filename,
    )
    _write_work_order_photo_file(record.work_order_id, filename, img_bytes)
    return record


@router.get("/work-orders/{work_order_id}/photos/{photo_id}")
def get_engineer_field_photo(
    work_order_id: str,
    photo_id: str,
    session: Annotated[dict, Depends(require_engineer)],
) -> FileResponse:
    eng_id = str(session["engineer_id"])
    wo = complaint_store.get_work_order(work_order_id)
    if not wo:
        raise HTTPException(status_code=404, detail="Work order not found.")
    if wo.engineer_id.upper() != eng_id.upper():
        raise HTTPException(status_code=403, detail="Access denied to unassigned work order.")
    photo = complaint_store.get_work_order_photo(photo_id)
    if not photo or photo.work_order_id != wo.work_order_id:
        raise HTTPException(status_code=404, detail="Field photograph not found.")
    photo_path = Path(settings.upload_dir) / "work_orders" / wo.work_order_id / photo.filename
    if not photo_path.exists():
        raise HTTPException(status_code=404, detail="Photograph file missing.")
    return FileResponse(photo_path)


@router.post(
    "/work-orders/{work_order_id}/blockers",
    response_model=WorkOrderBlockerRecord,
    status_code=201,
)
async def raise_work_order_blocker(
    work_order_id: str,
    session: Annotated[dict, Depends(require_engineer)],
    reason: BlockerReason = Form(...),
    note: str | None = Form(None),
    photo: UploadFile | None = File(None),
) -> WorkOrderBlockerRecord:
    eng_id = str(session["engineer_id"])
    photo_record: WorkOrderPhotoRecord | None = None
    if photo is not None and photo.filename:
        ext, img_bytes = await _validate_upload_bytes(photo)
        filename = f"blocker_{uuid.uuid4().hex[:8]}{ext}"
        photo_record = _map_store_errors(
            complaint_store.add_work_order_photo,
            work_order_id,
            engineer_id=eng_id,
            category="blocker",
            filename=filename,
        )
        _write_work_order_photo_file(photo_record.work_order_id, filename, img_bytes)

    return _map_store_errors(
        complaint_store.raise_blocker,
        work_order_id,
        engineer_id=eng_id,
        reason=reason,
        note=note,
        photo_id=photo_record.photo_id if photo_record else None,
    )
