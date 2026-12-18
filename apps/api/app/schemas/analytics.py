"""
Pydantic Schemas for Funnel Analytics, Source ROI & Success Metrics (Phases 7 & 23).
"""

from datetime import datetime
from typing import Any
from uuid import UUID
from pydantic import BaseModel, Field


class SkillFrequency(BaseModel):
    skill: str
    count: int


class AnalyticsFunnelResponse(BaseModel):
    total_jobs_discovered: int
    matched_jobs: int
    prepared_applications: int
    submitted_applications: int
    manual_action_applications: int
    work_mode_breakdown: dict[str, int]
    top_demanded_skills: list[SkillFrequency]


class JobSourceROI(BaseModel):
    source_id: str
    source_name: str
    adapter_type: str
    is_enabled: bool
    jobs_discovered: int
    matches_found: int
    applications_created: int
    applications_submitted: int
    interviews_scheduled: int
    offers_received: int
    yield_rate_pct: float
    interview_rate_pct: float
    performance_rating: str


class ApplicationSuccessMetrics(BaseModel):
    total_submitted: int
    active_in_pipeline: int
    total_responses: int
    interviews_scheduled: int
    offers_received: int
    rejections: int
    response_rate_pct: float
    interview_rate_pct: float
    offer_rate_pct: float


class AnalyticsROIResponse(BaseModel):
    sources: list[JobSourceROI]
    success_metrics: ApplicationSuccessMetrics
    best_source_by_yield: str | None
    best_source_by_conversion: str | None
    recommended_focus: str



class MonthlyActivity(BaseModel):
    month: str
    tracked: int = 0
    submitted: int = 0
    statuses: dict[str, int] = Field(default_factory=dict)
    transitions: dict[str, int] = Field(default_factory=dict)


class AnalyticsMonthlyResponse(BaseModel):
    months: list[MonthlyActivity]
    statuses: dict[str, int]



class StatusChangeDetail(BaseModel):
    id: int
    application_id: UUID
    title: str
    company_name: str
    status: str
    occurred_at: datetime
