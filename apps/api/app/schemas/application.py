"""Pydantic schemas for the Application State Machine & Interview Timeline (Phases 4 & 24)."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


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
    answer_text: str | None = None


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


# ─── Interview Events (Phase 24) ──────────────────────────────────────────────

class InterviewEventCreate(BaseModel):
    round_name: str = Field(..., max_length=100)
    round_type: str = Field("screening", max_length=50)
    scheduled_at: datetime
    duration_minutes: int = 45
    interviewer_names: str | None = None
    meeting_url: str | None = None
    notes: str | None = None
    status: str = "scheduled"


class InterviewEventUpdate(BaseModel):
    round_name: str | None = None
    round_type: str | None = None
    scheduled_at: datetime | None = None
    duration_minutes: int | None = None
    interviewer_names: str | None = None
    meeting_url: str | None = None
    notes: str | None = None
    status: str | None = None


class InterviewEventResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    application_id: UUID
    round_name: str
    round_type: str
    scheduled_at: datetime
    duration_minutes: int
    interviewer_names: str | None = None
    meeting_url: str | None = None
    notes: str | None = None
    status: str
    created_at: datetime
    updated_at: datetime


# ─── Application ──────────────────────────────────────────────────────────────

class ApplicationCreate(BaseModel):
    job_listing_id: UUID
    resume_id: UUID | None = None
    notes: str | None = None


class ApplicationStatusTransition(BaseModel):
    status: str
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
    job_title: str | None = None
    company_name: str | None = None
    job_url: str | None = None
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
    interviews: list[InterviewEventResponse] = []


class ApplicationListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[ApplicationResponse]


class ApplicationStats(BaseModel):
    total: int
    prepared: int
    pending_approval: int
    submitting: int
    submitted: int
    failed: int
    cancelled: int
    manual_required: int
    interviewing: int = 0
    offered: int = 0
    rejected: int = 0


class ChromeAppliedJob(BaseModel):
    key: str = Field(min_length=1, max_length=1000)
    url: str = Field(min_length=1, max_length=500)
    title: str = Field(min_length=1, max_length=200)
    company: str = Field(min_length=1, max_length=150)
    applied_at: datetime | None = None
    verified: bool = True
    shared_url: bool = False


class ChromeAppliedImportResult(BaseModel):
    imported: int
    existing: int
    needs_review: int
    invalid: int
