"""In-App Notification, Webhook, and Email Dispatch Service."""

from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import Notification, User, UserSettings
from app.services.email_service import trigger_email_background
from app.services.webhook import trigger_webhook_background


async def dispatch_notification(
    db: AsyncSession,
    user_id: UUID,
    title: str,
    message: str,
    notif_type: str = "system",
    link_url: str | None = None,
) -> Notification:
    """Dispatches a notification to the specified user and relays to outbound webhooks
    and email alerts if configured."""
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

    # 1. Relay to outbound webhook if configured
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

    # 2. Relay to email notification if configured
    try:
        stmt_settings = select(UserSettings).where(UserSettings.user_id == user_id)
        settings = (await db.execute(stmt_settings)).scalar_one_or_none()
        if settings and settings.notify_email:
            to_addr = settings.notify_email_address
            if not to_addr:
                stmt_user = select(User.email).where(User.id == user_id)
                to_addr = (await db.execute(stmt_user)).scalar_one_or_none()
            if to_addr:
                trigger_email_background(
                    to_email=to_addr,
                    subject=f"Job Agent: {title}",
                    title=title,
                    message=message,
                    notif_type=notif_type,
                    link_url=link_url,
                    backend=settings.email_backend or "mock",
                )
    except Exception as e:
        print(f"[Notifications] Email broadcast failed: {e}")

    return notif
