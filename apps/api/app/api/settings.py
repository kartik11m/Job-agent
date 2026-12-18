import time
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import User, UserSettings
from app.dependencies import get_current_user, get_db
from app.schemas.settings import (
    AITestRequest,
    AITestResponse,
    EmailTestRequest,
    EmailTestResponse,
    UserSettingsResponse,
    UserSettingsUpdate,
    WebhookTestRequest,
    WebhookTestResponse,
)
from app.services.ai_provider import get_ai_provider
from app.services.audit import record_audit_event
from app.services.email_service import deliver_email_payload
from app.services.webhook import deliver_webhook_payload

router = APIRouter(prefix="/settings", tags=["Settings"])
DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"
RETIRED_GEMINI_MODELS = {"gemini-1.5-flash", "gemini-1.5-pro"}


def _mask_api_key(key: str | None) -> str | None:
    if not key:
        return None
    if len(key) <= 8:
        return "********"
    return f"{key[:4]}...{key[-4:]}"


async def _get_or_create_settings(user: User, db: AsyncSession) -> UserSettings:
    stmt = select(UserSettings).where(UserSettings.user_id == user.id)
    settings = (await db.execute(stmt)).scalar_one_or_none()
    if not settings:
        settings = UserSettings(
            id=uuid4(),
            user_id=user.id,
            ai_provider="mock",
            ollama_base_url="http://localhost:11434",
            ollama_model="llama3.2",
            gemini_model=DEFAULT_GEMINI_MODEL,
            auto_apply=False,
            max_daily_applications=10,
            minimum_match_score=75,
            notify_email=False,
            notify_email_address=None,
            email_backend="mock",
            notify_in_app=True,
        )
        db.add(settings)
        await db.commit()
        await db.refresh(settings)
    elif settings.gemini_model in RETIRED_GEMINI_MODELS:
        # Keep existing installations working after Google's Gemini 1.5 shutdown.
        settings.gemini_model = DEFAULT_GEMINI_MODEL
        await db.commit()
        await db.refresh(settings)
    return settings


def _format_settings_response(settings: UserSettings) -> UserSettingsResponse:
    has_key = bool(settings.gemini_api_key)
    masked_key = _mask_api_key(settings.gemini_api_key)

    return UserSettingsResponse(
        id=settings.id,
        user_id=settings.user_id,
        ai_provider=settings.ai_provider,
        ollama_base_url=settings.ollama_base_url,
        ollama_model=settings.ollama_model,
        gemini_api_key_masked=masked_key,
        has_gemini_key=has_key,
        gemini_model=settings.gemini_model,
        auto_apply=settings.auto_apply,
        max_daily_applications=settings.max_daily_applications,
        minimum_match_score=settings.minimum_match_score,
        notify_email=settings.notify_email,
        notify_email_address=settings.notify_email_address,
        email_backend=settings.email_backend,
        notify_in_app=settings.notify_in_app,
        webhook_url=settings.webhook_url,
        updated_at=settings.updated_at,
    )


@router.get("", response_model=UserSettingsResponse)
async def get_settings(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve the current user's system preferences, AI provider, and automation safeguards."""
    settings = await _get_or_create_settings(user, db)
    return _format_settings_response(settings)


@router.put("", response_model=UserSettingsResponse)
async def update_settings(
    payload: UserSettingsUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update system preferences, active AI engine, safety thresholds, and notification webhooks."""
    settings = await _get_or_create_settings(user, db)

    if payload.ai_provider is not None:
        settings.ai_provider = payload.ai_provider
    if payload.ollama_base_url is not None:
        settings.ollama_base_url = payload.ollama_base_url
    if payload.ollama_model is not None:
        settings.ollama_model = payload.ollama_model
    if payload.gemini_api_key is not None:
        val = payload.gemini_api_key.strip()
        settings.gemini_api_key = val if val and val != "CLEAR" else None
    if payload.gemini_model is not None:
        settings.gemini_model = (
            DEFAULT_GEMINI_MODEL
            if payload.gemini_model in RETIRED_GEMINI_MODELS
            else payload.gemini_model
        )
    if payload.auto_apply is not None:
        settings.auto_apply = payload.auto_apply
    if payload.max_daily_applications is not None:
        settings.max_daily_applications = payload.max_daily_applications
    if payload.minimum_match_score is not None:
        settings.minimum_match_score = payload.minimum_match_score
    if payload.notify_email is not None:
        settings.notify_email = payload.notify_email
    if payload.notify_email_address is not None:
        val = payload.notify_email_address.strip()
        settings.notify_email_address = val if val else None
    if payload.email_backend is not None:
        val = payload.email_backend.strip().lower()
        if val in ("mock", "smtp", "resend"):
            settings.email_backend = val
    if payload.notify_in_app is not None:
        settings.notify_in_app = payload.notify_in_app
    if payload.webhook_url is not None:
        settings.webhook_url = payload.webhook_url.strip() or None

    await db.commit()
    await db.refresh(settings)

    await record_audit_event(
        db=db,
        action="settings.updated",
        entity_type="user_settings",
        actor_type="user",
        user_id=user.id,
        details={
            "ai_provider": settings.ai_provider,
            "auto_apply": settings.auto_apply,
            "max_daily_applications": settings.max_daily_applications,
            "minimum_match_score": settings.minimum_match_score,
            "notify_email": settings.notify_email,
            "email_backend": settings.email_backend,
        },
    )

    return _format_settings_response(settings)


@router.post("/test-ai", response_model=AITestResponse)
async def test_ai_connection(
    payload: AITestRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Test connectivity and round-trip latency to the specified AI model provider.
    Verifies API keys, local Ollama socket connectivity, or Mock provider offline operation.
    """
    settings = await _get_or_create_settings(user, db)

    provider_type = payload.provider or settings.ai_provider
    api_key = payload.api_key or settings.gemini_api_key
    base_url = payload.base_url or settings.ollama_base_url
    model = payload.model or (settings.gemini_model if provider_type == "gemini" else settings.ollama_model)

    start_time = time.perf_counter()
    try:
        provider = get_ai_provider(
            provider_type=provider_type,
            api_key=api_key,
            base_url=base_url,
            model=model,
        )

        answer = await provider.generate_application_answer(
            "Reply with exactly: OK",
            {"summary": "Connectivity check; no candidate data."},
        )
        if not answer or answer.strip().lower().startswith((
            "[gemini error", "[gemini temporarily unavailable", "[no gemini_api_key"
        )):
            raise RuntimeError(answer or "The provider returned an empty answer.")
        embedding = await provider.generate_embedding("Ping connectivity test")
        latency_ms = int((time.perf_counter() - start_time) * 1000)

        if not embedding or len(embedding) == 0:
            raise RuntimeError("Model returned empty embedding vector.")

        return AITestResponse(
            success=True,
            provider=provider_type,
            model=provider.model_name,
            latency_ms=latency_ms,
            message=f"Successfully connected to {provider.model_name} (latency: {latency_ms}ms, vector_dim: {len(embedding)})",
        )
    except Exception as e:
        latency_ms = int((time.perf_counter() - start_time) * 1000)
        error_text = str(e)
        if "503" in error_text and provider_type == "gemini":
            error_text = "Gemini is temporarily overloaded (HTTP 503). Retry the connection test in a moment."
        return AITestResponse(
            success=False,
            provider=provider_type,
            model=model or "unknown",
            latency_ms=latency_ms,
            message=f"Connection failed: {error_text}",
        )


@router.post("/test-webhook", response_model=WebhookTestResponse)
async def test_webhook(
    payload: WebhookTestRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Dispatches a test ping payload to verify outbound webhook delivery.
    Supports Discord, Slack, Zapier, n8n, and custom webhook HTTP endpoints.
    """
    settings = await _get_or_create_settings(user, db)
    url = (payload.webhook_url or settings.webhook_url or "").strip()

    if not url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No webhook URL provided in request or configured in user settings.",
        )

    success, status_code, latency_ms, msg = await deliver_webhook_payload(
        webhook_url=url,
        title="Webhook Test Event",
        message="Your outbound webhook integration with Job Agent is connected and active!",
        event_type="test.ping",
        notif_type="system",
        link_url="http://localhost:3000/settings",
    )

    return WebhookTestResponse(
        success=success,
        status_code=status_code,
        latency_ms=latency_ms,
        message=f"Dispatched test webhook ({msg}, latency: {latency_ms}ms)",
    )


@router.post("/test-email", response_model=EmailTestResponse)
async def test_email(
    payload: EmailTestRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Dispatches a test notification email using the configured or requested backend.
    Supports mock (offline outbox), SMTP, and Resend API.
    """
    settings = await _get_or_create_settings(user, db)
    to_email = (payload.to_email or settings.notify_email_address or user.email or "").strip()
    backend = (payload.backend or settings.email_backend or "mock").strip().lower()

    if not to_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No recipient email address specified or configured.",
        )

    success, latency_ms, msg = await deliver_email_payload(
        to_email=to_email,
        subject="⚡ Job Agent: Email Notification Test",
        title="Email Notifications Connected",
        message=(
            "This is a test notification from Job Agent. Your email dispatch pipeline "
            f"is configured and operating via backend '{backend}'. "
            "You will receive alerts here when new high-match jobs are discovered."
        ),
        notif_type="system",
        link_url="http://localhost:3000/settings",
        backend=backend,
    )

    return EmailTestResponse(
        success=success,
        backend=backend,
        to_email=to_email,
        latency_ms=latency_ms,
        message=msg,
    )
