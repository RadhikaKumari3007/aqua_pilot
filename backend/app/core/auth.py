"""Shared HMAC-signed token authentication helpers for Authority and Engineer roles."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Annotated

from fastapi import Depends, Header, HTTPException

from app.core.config import settings

TOKEN_TTL_SECONDS = 8 * 60 * 60


def hash_password(password: str, salt: str | None = None) -> str:
    """Hash a password using SHA-256 with a per-record salt."""
    use_salt = salt or secrets.token_hex(8)
    digest = hashlib.sha256(f"{use_salt}:{password}".encode()).hexdigest()
    return f"{use_salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a salted SHA-256 hash."""
    if "$" not in stored_hash:
        return False
    salt, _ = stored_hash.split("$", 1)
    expected = hash_password(password, salt=salt)
    return hmac.compare_digest(expected, stored_hash)


def sign_role_token(subject: str, role: str, engineer_id: str | None = None) -> str:
    """Create a signed bearer token carrying subject, role, and optional engineer_id."""
    payload: dict[str, object] = {
        "sub": subject,
        "role": role,
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    if engineer_id:
        payload["engineer_id"] = engineer_id

    payload_b64 = (
        base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    )
    sig = hmac.new(
        settings.authority_token_secret.encode(),
        payload_b64.encode(),
        hashlib.sha256,
    ).hexdigest()
    return f"{payload_b64}.{sig}"


def decode_role_token(token: str) -> dict:
    """Verify token signature and expiration."""
    try:
        payload_b64, sig = token.split(".", 1)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid session token format.") from exc

    expected_sig = hmac.new(
        settings.authority_token_secret.encode(),
        payload_b64.encode(),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        raise HTTPException(status_code=401, detail="Invalid session token.")

    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    try:
        payload = json.loads(base64.urlsafe_b64decode(padded.encode()).decode())
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Malformed session token.") from exc

    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=401, detail="Session expired.")
    return payload


def _extract_bearer(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required.")
    return authorization.split(" ", 1)[1].strip()


def require_authority(
    authorization: Annotated[str | None, Header()] = None,
) -> dict:
    """Restrict access to authenticated municipal authority accounts."""
    payload = decode_role_token(_extract_bearer(authorization))
    if payload.get("role") != "authority":
        raise HTTPException(status_code=403, detail="Authority role required.")
    return payload


def require_engineer(
    authorization: Annotated[str | None, Header()] = None,
) -> dict:
    """Restrict access to authenticated registered engineer accounts."""
    payload = decode_role_token(_extract_bearer(authorization))
    if payload.get("role") != "engineer" or not payload.get("engineer_id"):
        raise HTTPException(status_code=403, detail="Engineer role required.")
    return payload
