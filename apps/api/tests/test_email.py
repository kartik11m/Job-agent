"""
tests/test_email.py — Test suite for Email Notification Dispatcher Service.

Validates:
  1. Responsive HTML email template rendering & HTML escaping.
  2. Mock email delivery (in-memory outbox, 100% offline, zero external dependencies).
  3. Resend fallback when RESEND_API_KEY is not set.
  4. Unknown backend graceful error handling.
  5. EmailTestRequest and EmailTestResponse schema serialization.

Run:
  python apps/api/tests/test_email.py
"""

import asyncio
import os
import sys

API_DIR = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, API_DIR)

try:
    import pytest
    HAS_PYTEST = True
except ImportError:
    HAS_PYTEST = False


def test_render_html_email():
    from app.services.email_service import render_html_email

    title = "New 92% Match: Senior Python Engineer"
    message = "Found at Acme Corp.\nRequired skills: Python, FastAPI, Postgres."
    link_url = "http://localhost:3000/matches"

    html = render_html_email(
        title=title,
        message=message,
        notif_type="match",
        link_url=link_url,
    )

    assert "Senior Python Engineer" in html, "Job title missing from HTML email"
    assert "Acme Corp" in html, "Message body missing from HTML email"
    assert "<br/>" in html, "Newlines should be converted to HTML linebreaks"
    assert "http://localhost:3000/matches" in html, "CTA link URL missing"
    assert "Job Agent" in html, "Brand title missing"
    assert "match" in html.lower(), "Notification type badge missing"
    print("  render_html_email: PASS")


def test_html_email_escaping():
    from app.services.email_service import render_html_email

    nasty_title = "<script>alert('xss')</script> & Senior Developer"
    nasty_msg = "Hello <img src=x onerror=alert(1)> & 'quoted'"

    html = render_html_email(
        title=nasty_title,
        message=nasty_msg,
        notif_type="system",
    )

    assert "<script>" not in html, "Raw script tag must be escaped"
    assert "&lt;script&gt;" in html, "Script tag should be HTML escaped"
    assert "<img src=x" not in html, "Raw img tag must be escaped"
    print("  html_email_escaping: PASS")


def test_mock_email_delivery():
    from app.services.email_service import MOCK_OUTBOX, deliver_email_payload

    initial_count = len(MOCK_OUTBOX)

    success, latency_ms, msg = asyncio.run(
        deliver_email_payload(
            to_email="candidate@example.com",
            subject="Job Match Alert",
            title="Senior Staff Engineer",
            message="Match rating: 95%",
            notif_type="match",
            link_url="http://localhost:3000/matches/123",
            backend="mock",
        )
    )

    assert success is True, "Mock email delivery should always succeed"
    assert latency_ms >= 0, "Latency must be non-negative"
    assert len(MOCK_OUTBOX) == initial_count + 1, "Mock outbox count should increment"

    last_record = MOCK_OUTBOX[-1]
    assert last_record["to"] == "candidate@example.com"
    assert last_record["subject"] == "Job Match Alert"
    assert last_record["notif_type"] == "match"
    print("  mock_email_delivery: PASS")


def test_resend_missing_api_key_handled():
    from app.services.email_service import deliver_email_payload

    # Ensure no key is set
    old_key = os.environ.pop("RESEND_API_KEY", None)
    try:
        success, latency_ms, msg = asyncio.run(
            deliver_email_payload(
                to_email="test@example.com",
                subject="Test Ping",
                title="Ping",
                message="Testing",
                backend="resend",
            )
        )
        assert success is False, "Resend without API key should fail gracefully"
        assert "RESEND_API_KEY" in msg, "Error message should mention RESEND_API_KEY"
    finally:
        if old_key is not None:
            os.environ["RESEND_API_KEY"] = old_key

    print("  resend_missing_api_key_handled: PASS")


def test_unknown_backend_handled():
    from app.services.email_service import deliver_email_payload

    success, latency_ms, msg = asyncio.run(
        deliver_email_payload(
            to_email="test@example.com",
            subject="Test Ping",
            title="Ping",
            message="Testing",
            backend="carrier_pigeon",
        )
    )
    assert success is False, "Unknown backend must return success=False"
    assert "Unknown email backend" in msg
    print("  unknown_backend_handled: PASS")


def test_email_test_schemas():
    from app.schemas.settings import EmailTestRequest, EmailTestResponse

    req = EmailTestRequest(to_email="user@test.org", backend="smtp")
    assert req.to_email == "user@test.org"
    assert req.backend == "smtp"

    resp = EmailTestResponse(
        success=True,
        backend="mock",
        to_email="user@test.org",
        latency_ms=12,
        message="Delivered to in-memory mock outbox",
    )
    assert resp.success is True
    assert resp.latency_ms == 12
    print("  email_test_schemas: PASS")


if __name__ == "__main__":
    tests = [
        test_render_html_email,
        test_html_email_escaping,
        test_mock_email_delivery,
        test_resend_missing_api_key_handled,
        test_unknown_backend_handled,
        test_email_test_schemas,
    ]

    passed = 0
    failed = 0
    for t in tests:
        try:
            t()
            passed += 1
        except Exception as e:
            print(f"  ❌  {t.__name__}: {e}")
            failed += 1

    print(f"\n{'='*50}")
    print(f"Email tests: {passed} passed, {failed} failed")
    if failed:
        sys.exit(1)
