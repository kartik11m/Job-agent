from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class JobSourceCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    source_type: str = Field(..., description="ats_greenhouse, ats_lever, or aggregator_arbeitnow")
    capabilities: dict[str, Any] = Field(default_factory=dict)
    is_enabled: bool = True


class JobSourceUpdate(BaseModel):
    name: str | None = None
    capabilities: dict[str, Any] | None = None
    is_enabled: bool | None = None


class JobSourceResponse(BaseModel):
    id: UUID
    name: str
    source_type: str
    capabilities: dict[str, Any]
    is_enabled: bool
    job_count: int = 0
    created_at: datetime | None = None
    model_config = ConfigDict(from_attributes=True)


class JobListingResponse(BaseModel):
    id: UUID
    source_id: UUID
    source_name: str | None = None
    supports_autofill: bool = False
    matched_resume_skills: list[str] = Field(default_factory=list)
    canonical_url: str
    title: str
    company_name: str
    description: str
    location: str | None
    work_mode: str
    employment_type: str
    salary_min: float | None
    salary_max: float | None
    currency: str
    required_skills: list[str]
    posted_at: datetime | None
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class JobListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[JobListingResponse]


class IngestionResponse(BaseModel):
    sources_contacted: list[str]
    jobs_discovered: int
    jobs_inserted: int
    duplicates_skipped: int
    message: str
