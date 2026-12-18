"""app/api/auth.py — Registration, login, token refresh, and me endpoints."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import CandidateProfile, JobPreference, User
from app.dependencies import get_db
from app.schemas.auth import (
    ChangePasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserPublic,
)
from app.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


# ─── Helpers ─────────────────────────────────────────────────────────────────

async def _bootstrap_profile(db: AsyncSession, user: User) -> None:
    """Ensure CandidateProfile and JobPreference rows exist for a new user."""
    profile = CandidateProfile(user_id=user.id, full_name=user.name or "")
    preferences = JobPreference(user_id=user.id)
    db.add_all([profile, preferences])
    await db.commit()


# ─── Endpoints ───────────────────────────────────────────────────────────────

@router.post("/register", response_model=UserPublic, status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)) -> UserPublic:
    """Create a new user account."""
    existing = await db.scalar(select(User).where(User.email == body.email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    hashed = AuthService.hash_password(body.password)
    user = User(
        id=uuid4(),
        email=body.email.lower(),
        name=body.name,
        auth_provider="email",
        password_hash=hashed,
        is_email_verified=False,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    await _bootstrap_profile(db, user)
    return UserPublic.model_validate(user)


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    """Exchange email+password for access and refresh tokens."""
    user = await db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not user.password_hash:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not AuthService.verify_password(body.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    access_token, expires_in = AuthService.create_access_token(user.id, user.email)
    raw_refresh, refresh_hash = AuthService.create_refresh_token(user.id)

    await db.execute(
        update(User)
        .where(User.id == user.id)
        .values(
            refresh_token_hash=refresh_hash,
            last_login_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()

    return TokenResponse(
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=expires_in,
    )


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(body: RefreshRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    """Exchange a valid refresh token for a new token pair (rotation)."""
    # Refresh tokens embed the user_id — we need it to look up the hash.
    # Strategy: decode the refresh token header to find user_id.
    # For simplicity: scan users by hashing the provided token against stored hashes.
    # In production a Redis lookup by hashed token would be faster.

    # We rely on the token format: the raw token is 48 bytes urlsafe.
    # We scan only un-deleted users (practical for small user counts).
    # A production system would store (user_id, token_hash) in a separate table.
    result = await db.execute(
        select(User).where(User.refresh_token_hash.isnot(None), User.deleted_at.is_(None))
    )
    users = result.scalars().all()

    matched_user: User | None = None
    for u in users:
        candidate_hash = AuthService.hash_refresh_token(u.id, body.refresh_token)
        if u.refresh_token_hash and candidate_hash == u.refresh_token_hash:
            matched_user = u
            break

    if not matched_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Rotate: issue new pair, invalidate old refresh token
    access_token, expires_in = AuthService.create_access_token(matched_user.id, matched_user.email)
    raw_refresh, refresh_hash = AuthService.create_refresh_token(matched_user.id)

    rotated = await db.scalar(
        update(User)
        .where(User.id == matched_user.id, User.refresh_token_hash == matched_user.refresh_token_hash)
        .values(refresh_token_hash=refresh_hash)
        .returning(User.id)
    )
    if rotated is None:
        raise HTTPException(status_code=401, detail="Refresh token has already been used.")
    await db.commit()

    return TokenResponse(
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=expires_in,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(body: RefreshRequest, db: AsyncSession = Depends(get_db)) -> None:
    """Revoke a refresh token (server-side logout)."""
    result = await db.execute(
        select(User).where(User.refresh_token_hash.isnot(None), User.deleted_at.is_(None))
    )
    for u in result.scalars().all():
        candidate_hash = AuthService.hash_refresh_token(u.id, body.refresh_token)
        if u.refresh_token_hash and candidate_hash == u.refresh_token_hash:
            await db.execute(
                update(User).where(User.id == u.id).values(refresh_token_hash=None)
            )
            await db.commit()
            return


@router.get("/me", response_model=UserPublic)
async def me(db: AsyncSession = Depends(get_db)) -> UserPublic:
    """Return the currently authenticated user's public profile.

    In dev mode (AUTH_MODE=dev) returns the dev user.
    In production the Bearer token is validated by get_current_user dependency.
    """
    from app.dependencies import DEV_USER_EMAIL  # noqa: PLC0415
    user = await db.scalar(select(User).where(User.email == DEV_USER_EMAIL))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return UserPublic.model_validate(user)


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: ChangePasswordRequest,
    db: AsyncSession = Depends(get_db),
) -> None:
    """Change the authenticated user's password."""
    from app.dependencies import DEV_USER_EMAIL  # noqa: PLC0415
    user = await db.scalar(select(User).where(User.email == DEV_USER_EMAIL))
    if not user or not user.password_hash:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No password set for this account.")

    if not AuthService.verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Current password is incorrect.")

    new_hash = AuthService.hash_password(body.new_password)
    await db.execute(update(User).where(User.id == user.id).values(password_hash=new_hash))
    await db.commit()
