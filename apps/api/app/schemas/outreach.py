"""
Pydantic Schemas for Recruiter Outreach & Cover Letter Generation (Phase 7).
"""

from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, ConfigDict


# ─── Cover Letter ─────────────────────────────────────────────────────────────

class CoverLetterRequest(BaseModel):
    job_id: str | None = None
    job_title: str
    company_name: str
    job_description: str | None = None


class CoverLetterResponse(BaseModel):
    job_title: str
    company_name: str
    cover_letter_text: str
    model_used: str


# ─── Recruiter Cold Email ─────────────────────────────────────────────────────

class OutreachEmailRequest(BaseModel):
    recruiter_name: str
    recruiter_role: str | None = "Recruiter"
    company_name: str
    job_title: str
    job_id: str | None = None


class OutreachEmailResponse(BaseModel):
    recruiter_name: str
    company_name: str
    job_title: str
    subject: str
    body: str
    model_used: str


# ─── LinkedIn Note ────────────────────────────────────────────────────────────

class LinkedInNoteRequest(BaseModel):
    recruiter_name: str
    company_name: str
    job_title: str


class LinkedInNoteResponse(BaseModel):
    recruiter_name: str
    company_name: str
    note_text: str
    character_count: int
    model_used: str


# ─── Recruiter Contact CRUD ───────────────────────────────────────────────────

class RecruiterContactCreate(BaseModel):
    company_name: str
    name: str
    role_title: str | None = None
    email: str | None = None
    linkedin_url: str | None = None
    job_listing_id: UUID | None = None
    notes: str | None = None


class RecruiterContactStatusUpdate(BaseModel):
    status: str  # discovered | drafted | contacted | replied | no_reply
    notes: str | None = None


class RecruiterContactResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    job_listing_id: UUID | None = None
    company_name: str
    name: str
    role_title: str | None = None
    email: str | None = None
    linkedin_url: str | None = None
    status: str
    notes: str | None = None
    created_at: datetime
    updated_at: datetime
