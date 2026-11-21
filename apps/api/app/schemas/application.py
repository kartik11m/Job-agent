"""Pydantic schemas for the Application State Machine (Phase 4)."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict


# ─── Application Answer ───────────────────────────────────────────────────────

class ApplicationAnswerBase(BaseModel):
    question_text: str
    answer_text: str | None = None
    answer_source: str = "ai_draft"
    requires_confirmation: bool = True


class ApplicationAnswerCreate(ApplicationAnswerBase):
    pass


class ApplicationAnswerResponse(ApplicationAnswerBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    application_id: UUID
    question_hash: str
    approved: bool
    approved_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class AnswerApprovalRequest(BaseModel):
    answer_text: str | None = None  # Optional override before approving


# ─── Action Required Items ────────────────────────────────────────────────────

class ActionRequiredItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    application_id: UUID | None = None
    type: str
    title: str
    description: str | None = None
    required_input_schema: dict[str, Any] | None = None
    status: str
    resolved_at: datetime | None = None
    resolved_input: dict[str, Any] | None = None
    created_at: datetime
    updated_at: datetime


class ResolveActionRequest(BaseModel):
    resolved_input: dict[str, Any]


# ─── Application ──────────────────────────────────────────────────────────────

class ApplicationCreate(BaseModel):
    job_listing_id: UUID
    resume_id: UUID | None = None
    notes: str | None = None


class ApplicationResultUpdate(BaseModel):
    status: str
    platform_application_id: str | None = None
    failure_reason: str | None = None
    requires_manual_intervention: bool = False
    manual_intervention_reason: str | None = None


class ApplicationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    job_listing_id: UUID
    resume_id: UUID | None = None
    status: str
    application_mode: str
    idempotency_key: str | None = None
    match_score: int | None = None
    submitted_at: datetime | None = None
    failure_reason: str | None = None
    platform_application_id: str | None = None
    notes: str | None = None
    created_at: datetime
    updated_at: datetime
    answers: list[ApplicationAnswerResponse] = []
    action_items: list[ActionRequiredItemResponse] = []


class ApplicationListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[ApplicationResponse]


# Status summary for the dashboard
class ApplicationStats(BaseModel):
    total: int
    prepared: int
    pending_approval: int
    submitting: int
    submitted: int
    failed: int
    cancelled: int
    manual_required: int
