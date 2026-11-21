from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ResumeResponse(BaseModel):
    id: UUID
    user_id: UUID
    storage_key: str
    original_filename: str
    mime_type: str
    file_size_bytes: int | None
    version_label: str
    status: str
    is_primary: bool
    text_preview: str | None = None
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


class ResumeUploadResponse(BaseModel):
    resume: ResumeResponse
    extracted_character_count: int
    profile_completeness_percentage: float
    message: str


class ResumeTailorRequest(BaseModel):
    job_id: str | None = None
    job_title: str
    company_name: str
    job_description: str | None = None
    resume_id: str | None = None


class ResumeTailorResponse(BaseModel):
    ats_score: int
    matched_keywords: list[str]
    missing_keywords: list[str]
    suggested_bullet_rewrites: list[dict[str, str]]
    tailored_resume_markdown: str
    model_used: str


class ResumeExportRequest(BaseModel):
    markdown: str
    filename: str = "tailored_resume.md"
