"""Application configuration loaded from environment variables or defaults."""

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Typed runtime configuration for the AquaPilot backend."""

    app_name: str = "AquaPilot Backend"
    service_id: str = "aquapilot-backend"
    app_version: str = "0.1.0"
    environment: str = "development"
    api_prefix: str = "/api"
    database_path: str = str(BACKEND_ROOT / "data" / "aquapilot.db")
    upload_dir: str = str(BACKEND_ROOT / "data" / "uploads")
    max_upload_file_bytes: int = 25 * 1024 * 1024
    max_zip_uncompressed_bytes: int = 80 * 1024 * 1024
    default_spatial_tolerance_m: float = 1.5
    authority_username: str = "authority"
    authority_password: str = "aquapilot-auth"
    authority_token_secret: str = "aquapilot-prototype-authority-secret-2026"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]

    model_config = SettingsConfigDict(
        env_prefix="AQUAPILOT_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
