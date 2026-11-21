"""
Pydantic Schemas for Funnel Analytics & Insights (Phase 7).
"""

from typing import Any
from pydantic import BaseModel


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
