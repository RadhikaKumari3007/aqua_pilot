"""Response schema for the backend health-check endpoint."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Structured health status returned by GET /api/health."""

    status: Literal["ok"] = Field(description="Operational status of the API service.")
    service: str = Field(description="Service identifier.")
    version: str = Field(description="Backend application version.")
    environment: str = Field(description="Current runtime environment name.")
    timestamp_utc: datetime = Field(description="Current UTC timestamp from the server.")
    simulation_engine_ready: bool = Field(
        description=(
            "Whether hydraulic simulation (WNTR/EPANET) is initialized. "
            "False in Milestone 1 until hydraulic modules are built."
        )
    )
