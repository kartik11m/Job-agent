"""app/services/auth_service.py — JWT-based authentication service.

Uses:
  - passlib[bcrypt] for password hashing
  - python-jose[cryptography] for JWT sign/verify (HS256)
  - Falls back gracefully when neither is installed (dev mode only)

Environment Variables:
  JWT_SECRET_KEY    : HMAC secret for signing tokens (required in production)
  JWT_ALGORITHM     : default HS256
  ACCESS_TOKEN_TTL  : access token lifetime in seconds (default 900 = 15 min)
  REFRESH_TOKEN_TTL : refresh token lifetime in seconds (default 604800 = 7 days)
  AUTH_MODE         : set to "dev" to skip JWT verification and use dev fallback
"""

from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import tempfile
from functools import lru_cache
from pathlib import Path
import time
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

# ── Optional deps — degrade gracefully for compile-time checks ───────────────

try:
    from passlib.context import CryptContext
    _pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
    HAS_PASSLIB = True
except ImportError:
    _pwd_context = None  # type: ignore[assignment]
    HAS_PASSLIB = False

try:
    from jose import JWTError, jwt
    HAS_JOSE = True
except ImportError:
    jwt = None  # type: ignore[assignment]
    JWTError = Exception  # type: ignore[assignment]
    HAS_JOSE = False

# ─────────────────────────────────────────────────────────────────────────────

def _load_signing_key(filename: str) -> bytes:
    path = Path(filename)
    try:
        return path.read_bytes()
    except FileNotFoundError:
        with tempfile.NamedTemporaryFile(dir=path.parent) as temp:
            temp.write(secrets.token_bytes(32))
            temp.flush()
            try:
                os.link(temp.name, path)
            except FileExistsError:
                pass
        return path.read_bytes()


def _jwt_secret() -> str:
    configured = os.getenv("JWT_SECRET_KEY")
    if configured:
        return configured
    filename = os.getenv("JWT_SECRET_FILE")
    return _load_signing_key(filename).hex() if filename else secrets.token_hex(32)


JWT_SECRET = _jwt_secret()
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
ACCESS_TTL = int(os.getenv("ACCESS_TOKEN_TTL", "900"))
REFRESH_TTL = int(os.getenv("REFRESH_TOKEN_TTL", "604800"))
AUTH_MODE = os.getenv("AUTH_MODE", "dev")


@lru_cache(maxsize=1)
def _chrome_sync_signing_key() -> bytes:
    filename = os.getenv("CHROME_SYNC_KEY_FILE")
    return _load_signing_key(filename) if filename else JWT_SECRET.encode()


class AuthService:
    """Stateless JWT auth helpers."""

    # ── Password ─────────────────────────────────────────────────────────────

    @staticmethod
    def hash_password(plain: str) -> str:
        if HAS_PASSLIB and _pwd_context:
            return _pwd_context.hash(plain)
        # Fallback: PBKDF2-HMAC-SHA256 (stdlib only)
        salt = secrets.token_hex(16)
        dk = hashlib.pbkdf2_hmac("sha256", plain.encode(), salt.encode(), 260000)
        return f"pbkdf2${salt}${dk.hex()}"

    @staticmethod
    def verify_password(plain: str, hashed: str) -> bool:
        if HAS_PASSLIB and _pwd_context and not hashed.startswith("pbkdf2$"):
            return _pwd_context.verify(plain, hashed)
        # Fallback for stdlib hashes
        try:
            _, salt, dk_stored = hashed.split("$")
            dk = hashlib.pbkdf2_hmac("sha256", plain.encode(), salt.encode(), 260000)
            return hmac.compare_digest(dk.hex(), dk_stored)
        except Exception:
            return False

    # ── JWT ──────────────────────────────────────────────────────────────────

    @staticmethod
    def create_access_token(user_id: UUID, email: str) -> tuple[str, int]:
        """Return (token, expires_in_seconds)."""
        now = int(time.time())
        payload: dict[str, Any] = {
            "sub": str(user_id),
            "email": email,
            "type": "access",
            "iat": now,
            "exp": now + ACCESS_TTL,
        }
        if HAS_JOSE:
            token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
        else:
            # Fallback: unsigned token (dev mode only — not for production!)
            import base64
            import json
            token = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode()
        return token, ACCESS_TTL

    @staticmethod
    def create_chrome_sync_token(user_id: UUID) -> str:
        expires = int(time.time()) + 90 * 24 * 60 * 60
        message = f"chrome-sync:{user_id}:{expires}:{secrets.token_hex(16)}"
        signature = hmac.new(_chrome_sync_signing_key(), message.encode(), hashlib.sha256).hexdigest()
        return f"{message}:{signature}"

    @staticmethod
    def verify_chrome_sync_token(token: str) -> dict[str, Any] | None:
        try:
            scope, user_id, expires, nonce, signature = token.split(":")
            if scope != "chrome-sync" or int(expires) <= time.time():
                return None
            user = UUID(user_id)
        except (TypeError, ValueError):
            return None
        message = f"{scope}:{user_id}:{expires}:{nonce}"
        expected = hmac.new(_chrome_sync_signing_key(), message.encode(), hashlib.sha256).hexdigest()
        if not signature.isascii() or not hmac.compare_digest(signature, expected):
            return None
        return {"tracker_user": str(user)}

    @staticmethod
    def create_refresh_token(user_id: UUID) -> tuple[str, str]:
        """Return (raw_token, hashed_token) — store the hash in DB."""
        raw = secrets.token_urlsafe(48)
        token_hash = hashlib.sha256(f"{user_id}:{raw}".encode()).hexdigest()
        return raw, token_hash

    @staticmethod
    def verify_access_token(token: str) -> dict[str, Any] | None:
        """Return decoded payload or None if invalid/expired."""
        if not HAS_JOSE:
            # Dev fallback: decode unsigned token
            import base64
            import json
            try:
                payload = json.loads(base64.urlsafe_b64decode(token + "==").decode())
                if payload.get("exp", 0) < int(time.time()):
                    return None
                return payload
            except Exception:
                return None
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
            return payload
        except JWTError:
            return None

    @staticmethod
    def hash_refresh_token(user_id: UUID, raw_token: str) -> str:
        return hashlib.sha256(f"{user_id}:{raw_token}".encode()).hexdigest()

    @staticmethod
    def is_dev_mode() -> bool:
        return AUTH_MODE.lower() == "dev"
