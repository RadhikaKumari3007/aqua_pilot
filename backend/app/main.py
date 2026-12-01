"""FastAPI application entrypoint and router registration."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.authority import router as authority_router
from app.api.routes.complaints import router as complaints_router
from app.api.routes.engineer import router as engineer_router
from app.api.routes.health import router as health_router
from app.api.routes.network_data import router as network_data_router
from app.api.routes.network_intelligence import router as network_intelligence_router
from app.core.config import settings


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Decision-support API for AquaPilot — Simulate. Compare. Decide. "
            "Hydraulic simulation, burst detection, and valve isolation modules "
            "will be added in upcoming milestones."
        ),
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    application.include_router(health_router, prefix=settings.api_prefix)
    application.include_router(network_data_router, prefix=settings.api_prefix)
    application.include_router(network_intelligence_router, prefix=settings.api_prefix)
    application.include_router(complaints_router, prefix=settings.api_prefix)
    application.include_router(authority_router, prefix=settings.api_prefix)
    application.include_router(engineer_router, prefix=settings.api_prefix)
    return application


app = create_app()
