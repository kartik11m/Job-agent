import os
from typing import AsyncGenerator
from uuid import UUID, uuid4

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db import CandidateProfile, JobPreference, User


def get_session_factory(request: Request) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(request.app.state.db, expire_on_commit=False)


async def get_db(request: Request) -> AsyncGenerator[AsyncSession, None]:
    session_factory = get_session_factory(request)
    async with session_factory() as session:
        try:
            yield session
        finally:
            await session.close()


async def get_redis(request: Request):
    """Provides the async Redis client instance if available."""
    return getattr(request.app.state, "redis", None)


# Development fallback UUID for single-user local setups
DEV_USER_EMAIL = os.getenv("DEV_USER_EMAIL", "developer@jobagent.local")
AUTH_MODE = os.getenv("AUTH_MODE", "dev")


async def get_current_user(
    db: AsyncSession = Depends(get_db),
    authorization: str | None = Header(None),
) -> User:
    """Derives the current user from a JWT Bearer token when one is supplied,
    or falls back to the local dev user (AUTH_MODE=dev).

    Production flow:
      Authorization: Bearer <access_token>
      Token is verified with app/services/auth_service.AuthService.verify_access_token()
      and the user is loaded from the sub (user_id) claim.

    Development flow (AUTH_MODE=dev):
      If no Authorization header is present, auto-create and return the dev user.
      This mode must NEVER be used in public deployments.
    """
    from app.services.auth_service import AuthService  # noqa: PLC0415

    # Honor signed-in accounts in dev mode too. The local dev user remains the
    # no-token fallback, but must not shadow a user's explicit login token.
    if authorization:
        scheme, _, token = (authorization or "").partition(" ")
        if scheme.lower() != "bearer" or not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid Authorization header format. Expected: Bearer <token>",
                headers={"WWW-Authenticate": "Bearer"},
            )

        payload = AuthService.verify_access_token(token)
        if payload is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Access token is invalid or has expired.",
                headers={"WWW-Authenticate": "Bearer"},
            )

        user_id_str = payload.get("sub")
        if not user_id_str:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token missing subject claim.")

        try:
            user_id = UUID(user_id_str)
        except ValueError:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid user ID in token.")

        user = await db.scalar(select(User).where(User.id == user_id, User.deleted_at.is_(None)))
        if user is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found.")
        return user

    # ── Development fallback ─────────────────────────────────────────────────
    if AUTH_MODE.lower() != "dev":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Dev mode: auto-create and return the dev user
    query = select(User).where(User.email == DEV_USER_EMAIL)
    result = await db.execute(query)
    user = result.scalar_one_or_none()

    if user is None:
        user = User(
            id=uuid4(),
            email=DEV_USER_EMAIL,
            name="Developer User",
            auth_provider="local",
            is_email_verified=True,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

        # Ensure associated profile and preferences exist
        profile = CandidateProfile(user_id=user.id, full_name="Developer User")
        preferences = JobPreference(user_id=user.id)
        db.add_all([profile, preferences])
        await db.commit()

    return user
