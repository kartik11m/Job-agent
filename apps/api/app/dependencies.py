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


async def get_current_user(
    db: AsyncSession = Depends(get_db),
    authorization: str | None = Header(None),
) -> User:
    """Derives current user from session token or falls back to local dev user."""
    # When Better Auth JWT verification is wired, token will be validated here.
    # For local bootstrap, ensure a primary dev user exists.
    query = select(User).where(User.email == DEV_USER_EMAIL)
    result = await db.execute(query)
    user = result.scalar_one_or_none()

    if user is None:
        user = User(
            id=uuid4(),
            email=DEV_USER_EMAIL,
            name="Developer User",
            auth_provider="local",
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
