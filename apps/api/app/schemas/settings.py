from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class UserSettingsResponse(BaseModel):
    id: UUID
    user_id: UUID
    ai_provider: str = "mock"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"
    gemini_api_key_masked: str | None = None
    has_gemini_key: bool = False
    gemini_model: str = "gemini-1.5-flash"
    auto_apply: bool = False
    max_daily_applications: int = 10
    minimum_match_score: int = 75
    notify_email: bool = False
    notify_email_address: str | None = None
    email_backend: str = "mock"
    notify_in_app: bool = True
    webhook_url: str | None = None
    updated_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class UserSettingsUpdate(BaseModel):
    ai_provider: str | None = None
    ollama_base_url: str | None = None
    ollama_model: str | None = None
    gemini_api_key: str | None = None
    gemini_model: str | None = None
    auto_apply: bool | None = None
    max_daily_applications: int | None = Field(None, ge=1, le=100)
    minimum_match_score: int | None = Field(None, ge=0, le=100)
    notify_email: bool | None = None
    notify_email_address: str | None = None
    email_backend: str | None = None
    notify_in_app: bool | None = None
    webhook_url: str | None = None


class AITestRequest(BaseModel):
    provider: str = "mock"
    base_url: str | None = None
    model: str | None = None
    api_key: str | None = None


class AITestResponse(BaseModel):
    success: bool
    provider: str
    model: str
    latency_ms: int
    message: str


class WebhookTestRequest(BaseModel):
    webhook_url: str | None = None


class WebhookTestResponse(BaseModel):
    success: bool
    status_code: int
    latency_ms: int
    message: str


class EmailTestRequest(BaseModel):
    to_email: str | None = None
    backend: str | None = None


class EmailTestResponse(BaseModel):
    success: bool
    backend: str
    to_email: str
    latency_ms: int
    message: str
