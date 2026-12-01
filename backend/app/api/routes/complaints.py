"""Public citizen complaint submission and tracking endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.core.config import settings
from app.schemas.complaints import (
    ComplaintIssueType,
    ComplaintRecord,
    PublicComplaintTrackingResponse,
)
from app.storage.complaints_store import (
    complaint_store,
    compute_priority_recommendation,
)

router = APIRouter(prefix="/complaints", tags=["public-complaints"])

ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
MAX_PHOTO_BYTES = 5 * 1024 * 1024


@router.post(
    "",
    response_model=ComplaintRecord,
    status_code=201,
    summary="Submit a public water-issue complaint",
)
async def submit_complaint(
    issue_type: ComplaintIssueType = Form(...),
    location_text: str = Form(...),
    description: str = Form(...),
    contact_number: str | None = Form(None),
    latitude: float | None = Form(None),
    longitude: float | None = Form(None),
    photo: UploadFile | None = File(None),
) -> ComplaintRecord:
    clean_location = location_text.strip()
    clean_desc = description.strip()
    if not clean_location:
        raise HTTPException(status_code=400, detail="Location is required.")
    if not clean_desc:
        raise HTTPException(status_code=400, detail="Description is required.")

    tracking_id = f"AQP-{uuid.uuid4().hex[:6].upper()}"
    now_iso = datetime.now(timezone.utc).isoformat()
    has_photo = False
    saved_filename: str | None = None

    if photo is not None and photo.filename:
        ext = Path(photo.filename).suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail="Unsupported image format. Please upload JPG, PNG, WEBP, or GIF.",
            )
        img_bytes = await photo.read()
        if len(img_bytes) > MAX_PHOTO_BYTES:
            raise HTTPException(
                status_code=400,
                detail="Uploaded image exceeds the 5 MB size limit.",
            )
        if len(img_bytes) > 0:
            photo_dir = Path(settings.upload_dir) / "complaints"
            photo_dir.mkdir(parents=True, exist_ok=True)
            saved_filename = f"{tracking_id}{ext}"
            (photo_dir / saved_filename).write_bytes(img_bytes)
            has_photo = True

    rec_priority, rec_reason = compute_priority_recommendation(
        issue_type=issue_type,
        description=clean_desc,
        location_text=clean_location,
        latitude=latitude,
        longitude=longitude,
    )

    record = ComplaintRecord(
        tracking_id=tracking_id,
        issue_type=issue_type,
        location_text=clean_location,
        latitude=latitude,
        longitude=longitude,
        description=clean_desc,
        contact_number=contact_number.strip() if contact_number and contact_number.strip() else None,
        has_photo=has_photo,
        photo_filename=saved_filename,
        status="Submitted",
        priority=None,
        recommended_priority=rec_priority,
        recommendation_reason=rec_reason,
        authority_notes=None,
        created_at_utc=now_iso,
        updated_at_utc=now_iso,
    )
    complaint_store.create(record)
    return record


@router.get(
    "/{tracking_id}",
    response_model=PublicComplaintTrackingResponse,
    summary="Track a citizen complaint by tracking ID (public-safe view)",
)
def get_complaint_status(tracking_id: str) -> PublicComplaintTrackingResponse:
    record = complaint_store.get_public_tracking(tracking_id)
    if not record:
        raise HTTPException(
            status_code=404,
            detail=f"No complaint found with tracking ID '{tracking_id.strip()}'.",
        )
    return record


@router.get(
    "/{tracking_id}/photo",
    summary="Retrieve uploaded complaint photograph",
)
def get_complaint_photo(tracking_id: str) -> FileResponse:
    record = complaint_store.get_by_tracking_id(tracking_id)
    if not record or not record.has_photo or not record.photo_filename:
        raise HTTPException(status_code=404, detail="Complaint photo not found.")
    photo_path = Path(settings.upload_dir) / "complaints" / record.photo_filename
    if not photo_path.exists():
        raise HTTPException(status_code=404, detail="Complaint photo file missing.")
    return FileResponse(photo_path)
