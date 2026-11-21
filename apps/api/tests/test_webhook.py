"""Unit tests for Outbound Webhook Delivery Service."""

import pytest
import asyncio
from app.schemas.settings import WebhookTestRequest, WebhookTestResponse
from app.services.webhook import deliver_webhook_payload


def test_webhook_test_schemas():
    req = WebhookTestRequest(webhook_url="https://discord.com/api/webhooks/123/abc")
    assert req.webhook_url == "https://discord.com/api/webhooks/123/abc"

    resp = WebhookTestResponse(
        success=True,
        status_code=204,
        latency_ms=85,
        message="Dispatched test webhook (HTTP 204, latency: 85ms)",
    )
    assert resp.success is True
    assert resp.status_code == 204
    assert resp.latency_ms == 85


def test_webhook_empty_url_handling():
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)
    try:
        success, status_code, latency_ms, msg = loop.run_until_complete(
            deliver_webhook_payload(
                webhook_url="",
                title="Test Event",
                message="Testing empty URL",
            )
        )
        assert success is False
        assert status_code == 0
        assert "No webhook URL" in msg
    finally:
        loop.close()
