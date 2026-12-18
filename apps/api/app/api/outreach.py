"""
Recruiter Outreach & Cover Letter Router (Phase 7).
"""

import asyncio
import mimetypes
import os
import re
from datetime import datetime, timezone
from pathlib import PureWindowsPath
from uuid import UUID
from urllib.parse import urlsplit
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import CandidateProfile, JobListing, OutreachMessage, RecruiterContact, Resume, Experience, User
from app.dependencies import DEV_USER_EMAIL, get_current_user, get_db
from app.schemas.outreach import (
    CoverLetterRequest,
    CoverLetterResponse,
    LinkedInNoteRequest,
    LinkedInNoteResponse,
    OutreachEmailRequest,
    OutreachEmailResponse,
    OutreachSendRequest,
    RecruiterContactCreate,
    RecruiterContactResponse,
    RecruiterContactStatusUpdate,
)
from app.services.ai_provider import get_ai_provider
from app.services.email_service import deliver_outreach_email
from app.services.storage import read_file_bytes
from app.services.recruiting_contacts import fetch_board_listing, find_addresses, search_public_recruiting_contacts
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


def _append_outreach_signature(
    body: str, name: str, phone: str | None, email: str | None,
    github: str | None, linkedin: str | None,
) -> str:
    # Remove a model-added closing before adding the canonical signature.
    text = re.split(
        r"(?im)^\s*(?:best regards|kind regards|warm regards|regards|sincerely|best|thanks|thank you)[,!]?[^\S\n]*$",
        body.strip(),
        maxsplit=1,
    )[0].rstrip()

    def clean(value: str | None) -> str:
        return " ".join((value or "").split())

    lines = ["Best regards,", clean(name) or "Applicant"]
    contact_line = " | ".join(filter(None, (clean(phone), clean(email))))
    if contact_line:
        lines.append(contact_line)
    for label, value in (("GitHub", github), ("LinkedIn", linkedin)):
        if clean(value):
            lines.append(f"{label}: {clean(value)}")
    return text + "\n\n" + "\n".join(lines)


@router.post("/email", response_model=OutreachEmailResponse)
async def generate_outreach_email_endpoint(
    payload: OutreachEmailRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    provider = get_ai_provider()
    profile_data = await _get_candidate_profile_dict(user, db)

    experiences = await db.scalars(
        select(Experience).join(CandidateProfile, CandidateProfile.id == Experience.profile_id)
        .where(CandidateProfile.user_id == user.id)
        .order_by(Experience.start_date.desc(), Experience.id).limit(6)
    )
    resume_query = select(Resume).where(Resume.user_id == user.id)
    if payload.resume_id:
        resume_query = resume_query.where(Resume.id == payload.resume_id)
    else:
        resume_query = resume_query.order_by(Resume.is_primary.desc(), Resume.created_at.desc())
    resume = await db.scalar(resume_query.limit(1))
    if payload.resume_id and not resume:
        raise HTTPException(404, "Choose a résumé from your account.")

    requirements = payload.job_description or ""
    if not requirements and payload.job_id:
        try:
            listing_id = UUID(payload.job_id)
        except ValueError:
            raise HTTPException(422, "Invalid job listing ID.") from None
        listing = await db.get(JobListing, listing_id)
        if listing:
            requirements = listing.description
    profile_data["role_requirements"] = requirements[:2500]
    profile_data["outreach_intent"] = payload.intent
    profile_data["experiences"] = [
        {"title": item.title, "company": item.company_name, "description": (item.description or "")[:800]}
        for item in experiences
    ]
    profile_data["resume_excerpt"] = (resume.extracted_text or "")[:8500] if resume else ""
    # Explicit experience descriptions and the selected résumé already provide career evidence.
    profile_data.pop("summary", None)

    signature = await db.execute(
        select(CandidateProfile.phone, CandidateProfile.github_url)
        .where(CandidateProfile.user_id == user.id)
    )
    phone, github = signature.one_or_none() or (None, None)
    contact_email = user.email if user.email.casefold() != DEV_USER_EMAIL.casefold() else None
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
        body=_append_outreach_signature(
            email_data["body"], profile_data.get("full_name") or user.name or "",
            phone, contact_email, github, profile_data.get("linkedin_url"),
        ),
        model_used=provider.model_name,
    )


def smtp_account() -> tuple[str, int, str, str, str] | None:
    host = os.getenv("OUTREACH_SMTP_HOST", "").strip()
    sender = os.getenv("OUTREACH_SMTP_USER", "").strip()
    password = os.getenv("OUTREACH_SMTP_PASSWORD", "")
    owner = os.getenv("OUTREACH_OWNER_EMAIL", "").strip() or sender
    try:
        port = int(os.getenv("OUTREACH_SMTP_PORT", "587"))
    except ValueError:
        return None
    return (host, port, sender, password, owner) if host and sender and password and 0 < port <= 65535 else None


@router.get("/mailbox")
async def outreach_mailbox(
    user: User = Depends(get_current_user),
    authorization: str | None = Header(None),
):
    mailbox = smtp_account()
    if not mailbox:
        return {"state": "unconfigured", "sender": None}
    if not authorization or user.email.casefold() != mailbox[4].casefold():
        return {"state": "sign_in", "sender": None}
    return {"state": "ready", "sender": mailbox[2]}


@router.post("/send")
async def send_outreach(
    payload: OutreachSendRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    authorization: str | None = Header(None),
):
    mailbox = smtp_account()
    if not mailbox:
        raise HTTPException(503, "Configure the outreach SMTP account first.")
    host, port, sender, password, owner = mailbox
    if not authorization or user.email.casefold() != owner.casefold():
        raise HTTPException(403, "Sign in to the Job Agent account that owns this mailbox.")
    existing = await db.get(OutreachMessage, payload.request_id)
    if existing:
        if existing.user_id == user.id and existing.status == "sent" and existing.contact_id == payload.contact_id:
            return {"status": "sent"}
        raise HTTPException(409, "This send was already attempted. Check your mailbox before sending again.")

    contact = None
    if payload.contact_id:
        contact = await db.scalar(select(RecruiterContact).where(
            RecruiterContact.id == payload.contact_id, RecruiterContact.user_id == user.id,
        ))
        if not contact:
            raise HTTPException(404, "This recruiter is no longer in your CRM.")
        if (contact.email or "").strip().casefold() != str(payload.recipient).casefold():
            raise HTTPException(409, "The recipient must match the recruiter's saved CRM email.")

    resume = await db.scalar(select(Resume).where(Resume.id == payload.resume_id, Resume.user_id == user.id))
    if not resume:
        raise HTTPException(404, "Choose a résumé from your account.")
    filename = PureWindowsPath(resume.original_filename).name or "resume"
    content_type = mimetypes.guess_type(filename)[0] or "application/octet-stream"
    try:
        attachment = await asyncio.to_thread(read_file_bytes, resume.storage_key, 10 * 1024 * 1024)
    except Exception:
        raise HTTPException(422, "Could not attach the résumé. Check that the file is available and at most 10 MB.") from None

    message = OutreachMessage(
        id=payload.request_id, user_id=user.id, type="cold_email",
        subject=payload.subject, body=payload.body, status="sending",
        contact_id=contact.id if contact else None,
        job_listing_id=contact.job_listing_id if contact else None,
    )
    db.add(message)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "This email is already being processed.") from None
    try:
        await asyncio.to_thread(
            deliver_outreach_email, host, port, sender, password, str(payload.recipient),
            payload.subject, payload.body, filename, attachment, content_type,
        )
    except Exception:
        message.status = "delivery_unknown"
        await db.commit()
        raise HTTPException(502, "Delivery could not be confirmed. Check your mailbox before trying again.") from None
    message.status = "sent"
    message.sent_at = datetime.now(timezone.utc)
    if payload.contact_id:
        await db.execute(
            update(RecruiterContact)
            .where(
                RecruiterContact.id == payload.contact_id,
                RecruiterContact.user_id == user.id,
                RecruiterContact.status.in_(["discovered", "drafted", "no_reply"]),
            )
            .values(status="contacted")
        )
    await db.commit()
    return {"status": "sent"}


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

@router.get("/recruiting-contacts/{job_id}")
async def find_recruiting_contacts(
    job_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(JobListing, job_id)
    if not job:
        raise HTTPException(404, "Job listing not found.")
    async def check_listing() -> str | None:
        try:
            url = urlsplit(job.canonical_url)
            if url.scheme not in {"https", "http"} or not url.hostname or url.username or url.password:
                return None
        except ValueError:
            return None
        return await fetch_board_listing(job.canonical_url)

    published, (web_status, web_contacts) = await asyncio.gather(
        check_listing(), search_public_recruiting_contacts(job.company_name, job.title),
    )
    contacts = {item["email"]: item for item in web_contacts}
    try:
        url = urlsplit(job.canonical_url)
        valid_source = url.scheme in {"https", "http"} and url.hostname and not (url.username or url.password)
    except ValueError:
        valid_source = False
    if valid_source:
        for content, kind in ((job.description, "imported_listing"), (published or "", "live_listing")):
            for email, excerpt in find_addresses(content):
                contacts[email] = {
                    "email": email, "excerpt": excerpt, "source_url": job.canonical_url,
                    "source_title": job.title, "source_kind": kind,
                }
    saved_emails = set(await db.scalars(
        select(func.lower(RecruiterContact.email)).where(
            RecruiterContact.user_id == user.id,
            func.lower(RecruiterContact.company_name) == job.company_name.lower(),
            func.lower(RecruiterContact.email).in_(list(contacts)),
        )
    )) if contacts else set()
    return {
        "checked_live_listing": published is not None,
        "web_search": web_status,
        "contacts": [{**item, "saved": item["email"] in saved_emails} for item in contacts.values()],
    }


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
