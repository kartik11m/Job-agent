"""
Recruiter Outreach & Cover Letter Router (Phase 7).
"""

from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import CandidateProfile, JobListing, RecruiterContact, User
from app.dependencies import get_current_user, get_db
from app.schemas.outreach import (
    CoverLetterRequest,
    CoverLetterResponse,
    LinkedInNoteRequest,
    LinkedInNoteResponse,
    OutreachEmailRequest,
    OutreachEmailResponse,
    RecruiterContactCreate,
    RecruiterContactResponse,
    RecruiterContactStatusUpdate,
)
from app.services.ai_provider import get_ai_provider
from app.services.matching import build_profile_summary

router = APIRouter(prefix="/outreach", tags=["Recruiter Outreach"])


async def _get_candidate_profile_dict(user: User, db: AsyncSession) -> dict:
    summary, skills = await build_profile_summary(user.id, db)
    prof_res = await db.execute(select(CandidateProfile).where(CandidateProfile.user_id == user.id))
    profile = prof_res.scalar_one_or_none()

    return {
        "full_name": profile.full_name if profile else (user.name or "Applicant"),
        "summary": summary,
        "skills": skills,
        "current_location": profile.current_location if profile else None,
        "linkedin_url": profile.linkedin_url if profile else None,
    }


@router.post("/cover-letter", response_model=CoverLetterResponse)
async def generate_cover_letter_endpoint(
    payload: CoverLetterRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    provider = get_ai_provider()
    profile_data = await _get_candidate_profile_dict(user, db)

    job_desc = payload.job_description or ""
    if not job_desc and payload.job_id:
        job_res = await db.execute(select(JobListing).where(JobListing.id == UUID(payload.job_id)))
        job = job_res.scalar_one_or_none()
        if job:
            job_desc = job.description

    letter = await provider.generate_cover_letter(
        job_title=payload.job_title,
        company_name=payload.company_name,
        job_description=job_desc,
        profile_data=profile_data,
    )

    return CoverLetterResponse(
        job_title=payload.job_title,
        company_name=payload.company_name,
        cover_letter_text=letter,
        model_used=provider.model_name,
    )


@router.post("/email", response_model=OutreachEmailResponse)
async def generate_outreach_email_endpoint(
    payload: OutreachEmailRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    provider = get_ai_provider()
    profile_data = await _get_candidate_profile_dict(user, db)

    email_data = await provider.generate_outreach_email(
        recruiter_name=payload.recruiter_name,
        recruiter_role=payload.recruiter_role or "Recruiter",
        company_name=payload.company_name,
        job_title=payload.job_title,
        profile_data=profile_data,
    )

    return OutreachEmailResponse(
        recruiter_name=payload.recruiter_name,
        company_name=payload.company_name,
        job_title=payload.job_title,
        subject=email_data["subject"],
        body=email_data["body"],
        model_used=provider.model_name,
    )


@router.post("/linkedin-note", response_model=LinkedInNoteResponse)
async def generate_linkedin_note_endpoint(
    payload: LinkedInNoteRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    provider = get_ai_provider()
    profile_data = await _get_candidate_profile_dict(user, db)

    note = await provider.generate_linkedin_note(
        recruiter_name=payload.recruiter_name,
        company_name=payload.company_name,
        job_title=payload.job_title,
        profile_data=profile_data,
    )

    return LinkedInNoteResponse(
        recruiter_name=payload.recruiter_name,
        company_name=payload.company_name,
        note_text=note,
        character_count=len(note),
        model_used=provider.model_name,
    )


# ─── Recruiter Contacts CRUD ───────────────────────────────────────────────────

@router.get("/contacts", response_model=list[RecruiterContactResponse])
async def list_recruiter_contacts(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(RecruiterContact)
        .where(RecruiterContact.user_id == user.id)
        .order_by(RecruiterContact.created_at.desc())
    )
    return result.scalars().all()


@router.post("/contacts", response_model=RecruiterContactResponse, status_code=status.HTTP_201_CREATED)
async def add_recruiter_contact(
    payload: RecruiterContactCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    contact = RecruiterContact(
        user_id=user.id,
        company_name=payload.company_name,
        name=payload.name,
        role_title=payload.role_title,
        email=payload.email,
        linkedin_url=payload.linkedin_url,
        job_listing_id=payload.job_listing_id,
        notes=payload.notes,
        status="discovered",
    )
    db.add(contact)
    await db.commit()
    await db.refresh(contact)
    return contact


@router.put("/contacts/{contact_id}/status", response_model=RecruiterContactResponse)
async def update_contact_status(
    contact_id: UUID,
    payload: RecruiterContactStatusUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RecruiterContact).where(
            RecruiterContact.id == contact_id,
            RecruiterContact.user_id == user.id,
        )
    )
    contact = res.scalar_one_or_none()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    contact.status = payload.status
    if payload.notes is not None:
        contact.notes = payload.notes

    await db.commit()
    await db.refresh(contact)
    return contact


@router.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_recruiter_contact(
    contact_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RecruiterContact).where(
            RecruiterContact.id == contact_id,
            RecruiterContact.user_id == user.id,
        )
    )
    contact = res.scalar_one_or_none()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    await db.delete(contact)
    await db.commit()
