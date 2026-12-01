"""Health-check routes for verifying backend availability."""

from datetime import datetime, timezone

from fastapi import APIRouter

from app.core.config import settings
from app.schemas.health import HealthResponse

router = APIRouter(tags=["system"])


@router.get("/health", response_model=HealthResponse, summary="Backend health check")
def get_health() -> HealthResponse:
    """Return live backend availability and basic service metadata."""
    return HealthResponse(
        status="ok",
        service=settings.service_id,
        version=settings.app_version,
        environment=settings.environment,
        timestamp_utc=datetime.now(timezone.utc),
        simulation_engine_ready=False,
    )
