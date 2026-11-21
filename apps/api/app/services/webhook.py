"""Outbound Webhook Delivery Service.

Supports:
- Generic REST / JSON webhook endpoints (n8n, Zapier, Make, custom servers)
- Discord Incoming Webhooks (via embeds & content)
- Slack Incoming Webhooks (via text)
"""

import asyncio
import time
from datetime import datetime, timezone
from typing import Any
import httpx


async def deliver_webhook_payload(
    webhook_url: str,
    title: str,
    message: str,
    event_type: str = "notification.created",
    notif_type: str = "system",
    link_url: str | None = None,
    extra_data: dict[str, Any] | None = None,
    timeout_seconds: float = 4.0,
) -> tuple[bool, int, int, str]:
    """
    Sends an outbound HTTP POST webhook.
    Returns: (success: bool, status_code: int, latency_ms: int, message: str)
    """
    if not webhook_url:
        return False, 0, 0, "No webhook URL provided."

    # Color codes for Discord embeds:
    # Green for submission/success (2278750), Blue for matches (3717112), Orange for action required (15631086)
    color = 3717112
    if notif_type == "action_required":
        color = 15631086
    elif notif_type == "application_update":
        color = 2278750

    now_iso = datetime.now(tz=timezone.utc).isoformat()
    clean_url = link_url or "http://localhost:3000"

    payload = {
        "event": event_type,
        "title": title,
        "message": message,
        "type": notif_type,
        "link_url": link_url,
        "timestamp": now_iso,
        "data": extra_data or {},
        # Discord Incoming Webhook compatibility
        "content": f"⚡ **[Job Agent] {title}**\n{message}",
        "embeds": [
            {
                "title": title,
                "description": message,
                "color": color,
                "url": clean_url,
                "timestamp": now_iso,
                "footer": {"text": "Job Agent Autonomous Platform"},
            }
        ],
        # Slack Incoming Webhook compatibility
        "text": f"⚡ *[Job Agent] {title}*\n{message}",
    }

    start = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            response = await client.post(
                webhook_url,
                json=payload,
                headers={
                    "Content-Type": "application/json",
                    "User-Agent": "JobAgent-Webhook-Dispatcher/1.0",
                },
            )
            latency_ms = int((time.perf_counter() - start) * 1000)
            success = 200 <= response.status_code < 300
            msg = f"HTTP {response.status_code}" if success else f"HTTP {response.status_code}: {response.text[:120]}"
            return success, response.status_code, latency_ms, msg
    except Exception as e:
        latency_ms = int((time.perf_counter() - start) * 1000)
        return False, 0, latency_ms, str(e)


def trigger_webhook_background(
    webhook_url: str,
    title: str,
    message: str,
    event_type: str = "notification.created",
    notif_type: str = "system",
    link_url: str | None = None,
    extra_data: dict[str, Any] | None = None,
) -> None:
    """Dispatches a webhook asynchronously in the background loop without awaiting."""
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(
            deliver_webhook_payload(
                webhook_url=webhook_url,
                title=title,
                message=message,
                event_type=event_type,
                notif_type=notif_type,
                link_url=link_url,
                extra_data=extra_data,
            )
        )
    except RuntimeError:
        pass
