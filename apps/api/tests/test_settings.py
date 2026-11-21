"""Unit tests for User Settings schemas and AI testing utilities."""

import uuid
from app.api.settings import _mask_api_key
from app.schemas.settings import (
    AITestRequest,
    AITestResponse,
    UserSettingsResponse,
    UserSettingsUpdate,
)
from app.services.ai_provider import MockAIProvider, get_ai_provider


def test_mask_api_key_utility():
    assert _mask_api_key(None) is None
    assert _mask_api_key("") is None
    assert _mask_api_key("short") == "********"
    assert _mask_api_key("AIzaSyB1234567890abcdef") == "AIza...cdef"


def test_user_settings_response_schema():
    u_id = uuid.uuid4()
    s_id = uuid.uuid4()
    resp = UserSettingsResponse(
        id=s_id,
        user_id=u_id,
        ai_provider="gemini",
        ollama_base_url="http://localhost:11434",
        ollama_model="llama3.2",
        gemini_api_key_masked="AIza...cdef",
        has_gemini_key=True,
        gemini_model="gemini-1.5-flash",
        auto_apply=False,
        max_daily_applications=15,
        minimum_match_score=80,
        notify_email=False,
        notify_in_app=True,
        webhook_url="https://discord.com/api/webhooks/123",
    )
    assert resp.ai_provider == "gemini"
    assert resp.has_gemini_key is True
    assert resp.max_daily_applications == 15
    assert resp.minimum_match_score == 80


def test_user_settings_update_schema():
    payload = UserSettingsUpdate(
        ai_provider="ollama",
        auto_apply=True,
        max_daily_applications=25,
        minimum_match_score=70,
    )
    assert payload.ai_provider == "ollama"
    assert payload.auto_apply is True
    assert payload.max_daily_applications == 25
    assert payload.minimum_match_score == 70


def test_ai_test_response_schema():
    resp = AITestResponse(
        success=True,
        provider="mock",
        model="mock-deterministic",
        latency_ms=12,
        message="Connected successfully!",
    )
    assert resp.success is True
    assert resp.latency_ms == 12


def test_get_ai_provider_explicit_mock():
    provider = get_ai_provider(provider_type="mock")
    assert isinstance(provider, MockAIProvider)
    assert provider.model_name == "mock-deterministic"
