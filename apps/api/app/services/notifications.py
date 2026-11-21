"""
In-App Notification Service.
"""

from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession
from app.db import Notification


async def dispatch_notification(
    db: AsyncSession,
    user_id: UUID,
    title: str,
    message: str,
    type: str = "system",
    link_url: str | None = None,
) -> Notification:
    """Dispatches a notification to the specified user."""
    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        type=type,
        link_url=link_url,
        is_read=False,
    )
    db.add(notif)
    await db.commit()
    await db.refresh(notif)
    return notif
