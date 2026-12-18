"""Email Notification Dispatcher Service.

Supports:
  1. Mock (Default, 100% Free/Offline):
     Captures messages into an in-memory outbox `MOCK_OUTBOX` and prints log entries.
     Zero external services or credentials required.
  2. SMTP (Standard Python smtplib):
     Delivers via any standard SMTP server (Gmail, SendGrid, Amazon SES, MailHog, etc.).
     Reads SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_USE_TLS.
  3. Resend (HTTP REST API):
     Sends transactional email via Resend API (https://api.resend.com/emails).
     Reads RESEND_API_KEY.
"""

from __future__ import annotations

import asyncio
import html
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
import time
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any

import httpx

logger = logging.getLogger("job_agent.email")

# In-memory record for testing and offline inspection
MOCK_OUTBOX: list[dict[str, Any]] = []


def render_html_email(
    title: str,
    message: str,
    notif_type: str = "system",
    link_url: str | None = None,
    action_label: str = "View in Dashboard",
) -> str:
    """Renders a clean, responsive dark-themed HTML email matching Job Agent design."""
    escaped_title = html.escape(title)
    escaped_message = html.escape(message).replace("\n", "<br/>")

    type_colors = {
        "match": {"bg": "rgba(56, 189, 248, 0.15)", "text": "#38bdf8", "border": "#0284c7", "icon": "🎯"},
        "application": {"bg": "rgba(99, 102, 241, 0.15)", "text": "#a5b4fc", "border": "#6366f1", "icon": "📋"},
        "action_required": {"bg": "rgba(245, 158, 11, 0.15)", "text": "#fbbf24", "border": "#d97706", "icon": "⚠️"},
        "system": {"bg": "rgba(34, 197, 94, 0.15)", "text": "#4ade80", "border": "#16a34a", "icon": "🔔"},
    }
    theme = type_colors.get(notif_type, type_colors["system"])

    cta_html = ""
    if link_url:
        escaped_url = html.escape(link_url)
        cta_html = f"""
        <div style="margin: 28px 0 12px 0; text-align: center;">
          <a href="{escaped_url}"
             style="background: linear-gradient(135deg, #0284c7 0%, #6366f1 100%);
                    color: #ffffff;
                    text-decoration: none;
                    padding: 12px 28px;
                    border-radius: 8px;
                    font-weight: 600;
                    font-size: 14px;
                    display: inline-block;
                    box-shadow: 0 4px 12px rgba(2, 132, 199, 0.35);">
            {html.escape(action_label)} &rarr;
          </a>
        </div>
        """

    return f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{escaped_title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #07090e; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f1f5f9;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #07090e; padding: 32px 16px;">
    <tr>
      <td align="center">
        <!-- Main Card Container -->
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 580px; background-color: #0f172a; border: 1px solid #1e293b; border-radius: 12px; overflow: hidden; box-shadow: 0 12px 32px rgba(0,0,0,0.5);">
          <!-- Header Bar -->
          <tr>
            <td style="background: linear-gradient(90deg, #0f172a 0%, #1e1b4b 100%); padding: 20px 24px; border-bottom: 1px solid #1e293b;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <span style="font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: -0.5px;">
                      ⚡ Job Agent
                    </span>
                    <span style="font-size: 12px; color: #94a3b8; margin-left: 8px;">
                      AI Application Automation
                    </span>
                  </td>
                  <td align="right">
                    <span style="display: inline-block; background-color: {theme['bg']}; color: {theme['text']}; border: 1px solid {theme['border']}; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 9999px; text-transform: uppercase;">
                      {theme['icon']} {html.escape(notif_type)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content Body -->
          <tr>
            <td style="padding: 28px 24px;">
              <h1 style="margin: 0 0 16px 0; font-size: 18px; font-weight: 700; color: #f8fafc; line-height: 1.4;">
                {escaped_title}
              </h1>

              <div style="background-color: #1e293b; border-radius: 8px; padding: 16px; border-left: 4px solid {theme['border']}; margin-bottom: 20px;">
                <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #cbd5e1;">
                  {escaped_message}
                </p>
              </div>

              {cta_html}
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #0a0f1d; padding: 16px 24px; border-top: 1px solid #1e293b; text-align: center;">
              <p style="margin: 0 0 6px 0; font-size: 11px; color: #64748b;">
                You received this alert because notifications are active in your Job Agent configuration.
              </p>
              <p style="margin: 0; font-size: 11px; color: #475569;">
                Zero-hallucination verified profile engine &bull; 100% self-hosted &amp; terms-compliant
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


async def deliver_email_payload(
    to_email: str,
    subject: str,
    title: str,
    message: str,
    notif_type: str = "system",
    link_url: str | None = None,
    backend: str = "mock",
) -> tuple[bool, int, str]:
    """Delivers an email using the configured backend.

    Returns:
        (success: bool, latency_ms: int, status_message: str)
    """
    start_time = time.perf_counter()
    from_email = os.getenv("EMAIL_FROM", "notifications@jobagent.local")
    html_content = render_html_email(
        title=title,
        message=message,
        notif_type=notif_type,
        link_url=link_url,
    )
    plain_text = f"{title}\n\n{message}\n\nLink: {link_url or 'N/A'}\n"

    # 1. Mock Backend (Free, Offline, Default)
    if backend.lower() == "mock":
        latency_ms = int((time.perf_counter() - start_time) * 1000)
        record = {
            "to": to_email,
            "from": from_email,
            "subject": subject,
            "title": title,
            "notif_type": notif_type,
            "link_url": link_url,
            "timestamp": time.time(),
        }
        MOCK_OUTBOX.append(record)
        logger.info(f"[MockEmail] Dispatched email to {to_email} | Subject: '{subject}'")
        return True, latency_ms, f"Delivered to in-memory mock outbox for {to_email}"

    # 2. Resend REST API Backend
    if backend.lower() == "resend":
        api_key = os.getenv("RESEND_API_KEY", "")
        if not api_key:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            return False, latency_ms, "RESEND_API_KEY environment variable is not configured."

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {api_key}"},
                    json={
                        "from": from_email,
                        "to": [to_email],
                        "subject": subject,
                        "html": html_content,
                        "text": plain_text,
                    },
                )
                latency_ms = int((time.perf_counter() - start_time) * 1000)
                if res.status_code in (200, 201):
                    return True, latency_ms, f"Delivered via Resend API (HTTP {res.status_code})"
                return False, latency_ms, f"Resend API error: {res.text}"
        except Exception as e:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            return False, latency_ms, f"Resend connection failed: {e}"

    # 3. SMTP Backend
    if backend.lower() == "smtp":
        smtp_host = os.getenv("SMTP_HOST", "localhost")
        smtp_port = int(os.getenv("SMTP_PORT", "587"))
        smtp_user = os.getenv("SMTP_USER", "")
        smtp_password = os.getenv("SMTP_PASSWORD", "")
        use_tls = os.getenv("SMTP_USE_TLS", "true").lower() in ("true", "1", "yes")

        def _send_sync():
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = from_email
            msg["To"] = to_email

            part1 = MIMEText(plain_text, "plain")
            part2 = MIMEText(html_content, "html")
            msg.attach(part1)
            msg.attach(part2)

            with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                if use_tls:
                    server.starttls()
                if smtp_user and smtp_password:
                    server.login(smtp_user, smtp_password)
                server.sendmail(from_email, [to_email], msg.as_string())

        try:
            await asyncio.to_thread(_send_sync)
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            return True, latency_ms, f"Delivered via SMTP ({smtp_host}:{smtp_port})"
        except Exception as e:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            return False, latency_ms, f"SMTP delivery failed: {e}"

    # Unknown backend fallback
    latency_ms = int((time.perf_counter() - start_time) * 1000)
    return False, latency_ms, f"Unknown email backend '{backend}'"


def trigger_email_background(
    to_email: str,
    subject: str,
    title: str,
    message: str,
    notif_type: str = "system",
    link_url: str | None = None,
    backend: str = "mock",
) -> None:
    """Schedules email delivery in the background event loop without blocking."""
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(
            deliver_email_payload(
                to_email=to_email,
                subject=subject,
                title=title,
                message=message,
                notif_type=notif_type,
                link_url=link_url,
                backend=backend,
            )
        )
    except RuntimeError:
        # No running loop (e.g. called from synchronous script)
        asyncio.run(
            deliver_email_payload(
                to_email=to_email,
                subject=subject,
                title=title,
                message=message,
                notif_type=notif_type,
                link_url=link_url,
                backend=backend,
            )
        )


def deliver_outreach_email(
    host: str, port: int, sender: str, password: str, recipient: str,
    subject: str, body: str, filename: str, attachment: bytes, content_type: str,
) -> None:
    message = EmailMessage()
    message["From"] = sender
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(body)
    main_type, _, subtype = content_type.partition("/")
    message.add_attachment(attachment, maintype=main_type, subtype=subtype, filename=filename)

    tls = ssl.create_default_context()
    if port == 465:
        server = smtplib.SMTP_SSL(host, port, timeout=15, context=tls)
    else:
        server = smtplib.SMTP(host, port, timeout=15)
    try:
        if port != 465:
            server.starttls(context=tls)
        server.login(sender, password)
        server.send_message(message, from_addr=sender, to_addrs=[recipient])
    finally:
        server.close()
