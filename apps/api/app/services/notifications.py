"""In-App Notification and Webhook Dispatch Service."""

from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import Notification, UserSettings
from app.services.webhook import trigger_webhook_background


async def dispatch_notification(
    db: AsyncSession,
    user_id: UUID,
    title: str,
    message: str,
    notif_type: str = "system",
    link_url: str | None = None,
) -> Notification:
    """Dispatches a notification to the specified user and relays to outbound webhooks if configured."""
    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        type=notif_type,
        link_url=link_url,
        is_read=False,
    )
    db.add(notif)
    await db.commit()
    await db.refresh(notif)

    # Relay to outbound webhook if configured
    try:
        stmt = select(UserSettings.webhook_url).where(UserSettings.user_id == user_id)
        webhook_url = (await db.execute(stmt)).scalar_one_or_none()
        if webhook_url:
            trigger_webhook_background(
                webhook_url=webhook_url,
                title=title,
                message=message,
                notif_type=notif_type,
                link_url=link_url,
            )
    except Exception as e:
        print(f"[Notifications] Webhook broadcast failed: {e}")

    return notif
