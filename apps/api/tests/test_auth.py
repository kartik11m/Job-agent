"""
tests/test_auth.py — Tests for auth service and schema validation.

Run: python apps/api/tests/test_auth.py
"""

import sys
import os

API_DIR = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, API_DIR)

try:
    import pytest
    HAS_PYTEST = True
except ImportError:
    HAS_PYTEST = False


# ─── Auth Service Tests ───────────────────────────────────────────────────────

def test_password_hash_and_verify():
    from app.services.auth_service import AuthService
    plain = "supersecret123"
    hashed = AuthService.hash_password(plain)
    assert hashed != plain, "Hash must differ from plaintext"
    assert AuthService.verify_password(plain, hashed), "Correct password must verify"
    assert not AuthService.verify_password("wrongpassword", hashed), "Wrong password must not verify"
    print("  password hash/verify OK")


def test_access_token_roundtrip():
    from uuid import uuid4
    from app.services.auth_service import AuthService

    uid = uuid4()
    email = "test@example.com"
    token, ttl = AuthService.create_access_token(uid, email)
    assert token, "Token must not be empty"
    assert ttl > 0, "TTL must be positive"

    payload = AuthService.verify_access_token(token)
    assert payload is not None, "Valid token must decode"
    assert payload["sub"] == str(uid), "sub claim must match user_id"
    assert payload["email"] == email, "email claim must match"
    print(f"  access token roundtrip OK (ttl={ttl}s)")


def test_expired_token_rejected():
    """Tokens with exp in the past must be rejected."""
    import time
    from uuid import uuid4
    from app.services.auth_service import AuthService, HAS_JOSE, JWT_SECRET, JWT_ALGORITHM

    if not HAS_JOSE:
        print("  Skipping expired token test (jose not installed)")
        return

    from jose import jwt
    uid = uuid4()
    payload = {
        "sub": str(uid),
        "email": "x@y.com",
        "type": "access",
        "iat": int(time.time()) - 3600,
        "exp": int(time.time()) - 1800,  # expired 30 min ago
    }
    expired_token = jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)
    result = AuthService.verify_access_token(expired_token)
    assert result is None, "Expired token must return None"
    print("  expired token rejected OK")


def test_refresh_token_hash():
    from uuid import uuid4
    from app.services.auth_service import AuthService

    uid = uuid4()
    raw, stored_hash = AuthService.create_refresh_token(uid)
    recomputed = AuthService.hash_refresh_token(uid, raw)
    assert recomputed == stored_hash, "Refresh token hash must be deterministic"

    wrong = AuthService.hash_refresh_token(uid, "wrong_token")
    assert wrong != stored_hash, "Wrong raw token must not match"
    print("  refresh token hash OK")


def test_register_schema_validation():
    from pydantic import ValidationError
    from app.schemas.auth import RegisterRequest

    # Valid
    r = RegisterRequest(email="user@example.com", password="password123", name="Alice")
    assert r.email == "user@example.com"

    # Too-short password
    try:
        RegisterRequest(email="user@example.com", password="short")
        assert False, "Should have raised"
    except (ValidationError, ValueError):
        pass

    print("  RegisterRequest validation OK")


def test_token_response_schema():
    from app.schemas.auth import TokenResponse
    t = TokenResponse(access_token="abc", refresh_token="xyz", expires_in=900)
    assert t.token_type == "bearer"
    print("  TokenResponse schema OK")


def test_user_public_schema():
    from datetime import datetime, timezone
    from uuid import uuid4
    from app.schemas.auth import UserPublic

    u = UserPublic(
        id=uuid4(),
        email="me@example.com",
        name="Me",
        auth_provider="email",
        is_email_verified=False,
        created_at=datetime.now(timezone.utc),
    )
    assert u.email == "me@example.com"
    print("  UserPublic schema OK")


# ─── Runner ──────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    tests = [
        test_password_hash_and_verify,
        test_access_token_roundtrip,
        test_expired_token_rejected,
        test_refresh_token_hash,
        test_register_schema_validation,
        test_token_response_schema,
        test_user_public_schema,
    ]

    passed = 0
    failed = 0
    for t in tests:
        try:
            t()
            print(f"  ✅  {t.__name__}")
            passed += 1
        except Exception as e:
            print(f"  ❌  {t.__name__}: {e}")
            failed += 1

    print(f"\n{'='*50}")
    print(f"Auth tests: {passed} passed, {failed} failed")
    if failed:
        sys.exit(1)
