"""
Applications API — Phase 4
--------------------------
Endpoints
  POST   /api/v1/applications/{job_id}/prepare        Create application record
  GET    /api/v1/applications                          List applications with status filter
  GET    /api/v1/applications/{id}                     Get single application with answers
  POST   /api/v1/applications/{id}/approve             Approve pending application (all answers)
  POST   /api/v1/applications/{id}/cancel              Cancel an application
  POST   /api/v1/applications/{id}/answers/{aid}/approve  Approve a single answer

  GET    /api/v1/action-required                       List unresolved action items
  POST   /api/v1/action-required/{id}/resolve          Resolve an action item
  POST   /api/v1/action-required/{id}/dismiss          Dismiss an action item
  GET    /api/v1/applications/stats                    Dashboard summary counts
"""

import csv
import hashlib
import io
from datetime import datetime, timezone
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import ActionRequiredItem, Application, ApplicationAnswer, CandidateProfile, InterviewEvent, JobListing, JobSource, Resume, User
from app.dependencies import DEV_USER_EMAIL, get_current_user, get_db, get_redis
from app.services.auth_service import AuthService
from app.services.notifications import dispatch_notification
from app.services.queue import enqueue_submission_job
from app.schemas.application import (
    ActionRequiredItemResponse,
    ApplicationCreate,
    ApplicationListResponse,
    ApplicationResponse,
    ApplicationResultUpdate,
    ApplicationStats,
    ApplicationStatusTransition,
    AnswerApprovalRequest,
    ChromeAppliedImportResult,
    ChromeAppliedJob,
    InterviewEventCreate,
    InterviewEventResponse,
    InterviewEventUpdate,
    ResolveActionRequest,
)

router = APIRouter(prefix="/applications", tags=["Applications"])
action_router = APIRouter(prefix="/action-required", tags=["Action Required"])


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _hash_question(question: str) -> str:
    return hashlib.sha256(question.strip().lower().encode()).hexdigest()


async def _get_application_or_404(
    app_id: UUID, user: User, db: AsyncSession
) -> Application:
    result = await db.execute(
        select(Application)
        .where(Application.id == app_id, Application.user_id == user.id)
        .options(
            selectinload(Application.answers),
            selectinload(Application.action_items),
            selectinload(Application.interviews),
        )
    )
    app = result.scalar_one_or_none()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    return app


# ─── Application endpoints ────────────────────────────────────────────────────

@router.post("/{job_id}/prepare", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED)
async def prepare_application(
    job_id: UUID,
    payload: ApplicationCreate | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Create a new application record for a job.

    Sets status to 'prepared'. The caller can pass resume_id or notes.
    If the job's apply_url suggests a manual-only platform (e.g. LinkedIn),
    application_mode is set to 'manual_link' automatically.
    """
    # Verify job exists
    job_result = await db.execute(select(JobListing).where(JobListing.id == job_id))
    job: JobListing | None = job_result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job listing not found")

    # Prevent duplicate 'prepared' applications for the same job
    existing = await db.execute(
        select(Application).where(
            Application.user_id == user.id,
            Application.job_listing_id == job_id,
            Application.status.in_(["prepared", "pending_approval", "submitting"]),
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=409,
            detail="An active application for this job already exists.",
        )

    # Decide application mode from job URL
    url = (job.canonical_url or "").lower()
    if "linkedin.com" in url:
        mode = "manual_link"
    else:
        mode = "manual_link"  # Default; automation worker will update when it claims the job

    # Validate resume if provided
    resume_id = payload.resume_id if payload else None
    if resume_id:
        res_result = await db.execute(
            select(Resume).where(Resume.id == resume_id, Resume.user_id == user.id)
        )
        if not res_result.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Resume not found")

    app = Application(
        user_id=user.id,
        job_listing_id=job_id,
        resume_id=resume_id,
        application_mode=mode,
        status="prepared",
        notes=payload.notes if payload else None,
    )
    db.add(app)

    # If manual link, create an action required item immediately
    if mode == "manual_link":
        action = ActionRequiredItem(
            user_id=user.id,
            application_id=app.id,
            type="manual_apply",
            title=f"Manually apply to: {job.title} at {job.company_name}",
            description=(
                f"This platform requires you to apply directly. "
                f"Visit: {job.canonical_url}"
            ),
            required_input_schema={"apply_url": {"type": "string", "description": "Application confirmation URL"}},
            status="pending",
        )
        db.add(action)

    await db.commit()
    await db.refresh(app)

    # Re-load with relationships
    return await _get_application_or_404(app.id, user, db)


@router.get("/stats", response_model=ApplicationStats)
async def get_application_stats(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return counts per status for the dashboard."""
    result = await db.execute(
        select(Application.status, func.count(Application.id))
        .where(Application.user_id == user.id)
        .group_by(Application.status)
    )
    rows = result.all()
    counts: dict[str, int] = {r[0]: r[1] for r in rows}
    total = sum(counts.values())
    return ApplicationStats(
        total=total,
        prepared=counts.get("prepared", 0),
        pending_approval=counts.get("pending_approval", 0),
        submitting=counts.get("submitting", 0),
        submitted=counts.get("submitted", 0),
        failed=counts.get("failed", 0),
        cancelled=counts.get("cancelled", 0),
        manual_required=counts.get("manual_required", 0),
        interviewing=counts.get("interviewing", 0),
        offered=counts.get("offered", 0),
        rejected=counts.get("rejected", 0),
    )


@router.get("/chrome-account")
async def chrome_account(user: User = Depends(get_current_user)):
    return chrome_identity(user)


def chrome_identity(user: User) -> dict[str, str]:
    return {
        "id": "local" if user.email.casefold() == DEV_USER_EMAIL.casefold() else str(user.id),
        "label": "Local Chrome history" if user.email.casefold() == DEV_USER_EMAIL.casefold() else user.email,
    }


@router.get("/chrome-account/verify")
async def verify_chrome_account(
    authorization: str | None = Header(None),
    db: AsyncSession = Depends(get_db),
):
    scheme, _, token = (authorization or "").partition(" ")
    claims = AuthService.verify_chrome_sync_token(token) if scheme.lower() == "bearer" and token else None
    if not claims:
        raise HTTPException(401, detail="Invalid Chrome account token.")
    try:
        account_id = UUID(claims["tracker_user"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(401, detail="Invalid Chrome account identity.") from None
    user = await db.scalar(select(User).where(User.id == account_id, User.deleted_at.is_(None)))
    if not user:
        raise HTTPException(401, detail="Account not found.")
    return chrome_identity(user)


@router.post("/chrome-sync-token")
async def create_chrome_sync_token(user: User = Depends(get_current_user)):
    return {"token": AuthService.create_chrome_sync_token(user.id)}


@router.post("/chrome-sync", response_model=ChromeAppliedImportResult)
async def background_chrome_sync(
    records: list[ChromeAppliedJob],
    authorization: str | None = Header(None),
    db: AsyncSession = Depends(get_db),
):
    scheme, _, token = (authorization or "").partition(" ")
    claims = AuthService.verify_chrome_sync_token(token) if scheme.lower() == "bearer" and token else None
    if not claims:
        raise HTTPException(401, detail="Reconnect Chrome sync from the web tracker.")
    try:
        user_id = UUID(claims.get("tracker_user", ""))
    except (ValueError, TypeError):
        raise HTTPException(401, detail="Invalid Chrome sync identity.")
    user = await db.scalar(select(User).where(User.id == user_id, User.deleted_at.is_(None)))
    if user is None:
        raise HTTPException(401, detail="Tracker account not found.")
    return await import_chrome_applied(records, user, db)


@router.post("/import-chrome-applied", response_model=ChromeAppliedImportResult)
async def import_chrome_applied(
    records: list[ChromeAppliedJob],
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    chrome_account_id: str | None = Header(None, alias="X-Job-Agent-Chrome-Account"),
):
    if chrome_account_id is not None and chrome_account_id != chrome_identity(user)["id"]:
        raise HTTPException(409, detail="The signed-in account changed. Reconnect Chrome before importing.")
    if len(records) > 500:
        raise HTTPException(422, detail="Import at most 500 Chrome records at a time.")

    counts = ChromeAppliedImportResult(imported=0, existing=0, needs_review=0, invalid=0)
    if not records:
        return counts

    # Serialize imports so repeat clicks and concurrent requests reuse the same records.
    await db.execute(select(func.pg_advisory_xact_lock(682349145)))
    source = await db.scalar(select(JobSource).where(JobSource.source_type == "chrome_history"))
    if source is None:
        source = JobSource(name="Chrome application history", source_type="chrome_history", is_enabled=False)
        db.add(source)
        await db.flush()

    for record in records:
        try:
            url = urlsplit(record.url)
            if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password:
                raise ValueError("Invalid application URL")
            query = urlencode(sorted(
                (key, value) for key, value in parse_qsl(url.query, keep_blank_values=True)
                if not key.lower().startswith("utm_") and key.lower() not in {"gh_src", "lever-source"}
            ))
            canonical = urlunsplit((url.scheme, url.netloc.lower(), url.path.rstrip("/"), query, ""))
            trailing_slash = urlunsplit((url.scheme, url.netloc.lower(), url.path.rstrip("/") + "/", query, ""))
        except ValueError:
            counts.invalid += 1
            continue

        identity = record.key if record.shared_url else canonical
        job_key = hashlib.sha256(identity.encode()).hexdigest()
        application_key = f"chrome:{user.id}:{job_key}"
        already_imported = await db.scalar(select(Application.id).where(Application.idempotency_key == application_key))
        if already_imported is not None:
            counts.existing += 1
            continue
        listing = await db.scalar(select(JobListing).where(
            JobListing.source_id == source.id, JobListing.external_id == job_key,
        ))
        if not record.shared_url:
            matching = select(JobListing).where(JobListing.canonical_url.in_((
                record.url, canonical, trailing_slash,
            )))
            existing_application = await db.scalar(
                select(Application.id).join(JobListing, Application.job_listing_id == JobListing.id)
                .where(Application.user_id == user.id, JobListing.id.in_(matching.with_only_columns(JobListing.id)))
                .limit(1)
            )
            if existing_application is not None:
                counts.existing += 1
                continue
            if listing is None:
                listing = await db.scalar(matching.order_by(JobListing.created_at, JobListing.id).limit(1))

        if listing is None:
            listing = JobListing(source_id=source.id, external_id=job_key,
                canonical_url=canonical, title=record.title, company_name=record.company,
                description="", work_mode="Unknown", employment_type="Unknown", content_hash=job_key)
            db.add(listing)
            await db.flush()

        applied_at = record.applied_at
        if applied_at and applied_at.tzinfo is None:
            applied_at = applied_at.replace(tzinfo=timezone.utc)
        db.add(Application(
            user_id=user.id, job_listing_id=listing.id,
            application_mode="manual_link", idempotency_key=application_key,
            status="submitted" if record.verified else "manual_required",
            submitted_at=applied_at if record.verified else None,
            notes="Imported from Chrome." if record.verified else "Imported from Chrome. Submission was not confirmed.",
        ))
        counts.imported += 1
        counts.needs_review += int(not record.verified)
    await db.commit()
    return counts


@router.get("/export")
async def export_applications_csv(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Export all applications for the current user to a downloadable CSV spreadsheet.
    """
    result = await db.execute(
        select(Application, JobListing)
        .join(JobListing, Application.job_listing_id == JobListing.id)
        .where(Application.user_id == user.id)
        .order_by(Application.created_at.desc())
    )
    rows = result.all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Application ID",
        "Job Title",
        "Company",
        "Location",
        "Status",
        "Mode",
        "Match Score",
        "Created Date",
        "Submitted Date",
        "Job URL",
        "Notes",
    ])

    for app, job in rows:
        writer.writerow([
            str(app.id)[:8],
            job.title,
            job.company_name,
            job.location or "Remote",
            app.status,
            app.application_mode,
            app.match_score or "",
            app.created_at.strftime("%Y-%m-%d %H:%M") if app.created_at else "",
            app.submitted_at.strftime("%Y-%m-%d %H:%M") if app.submitted_at else "",
            job.canonical_url,
            app.notes or "",
        ])

    csv_data = output.getvalue()
    filename = f"job_agent_applications_{datetime.now().strftime('%Y%m%d')}.csv"

    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("", response_model=ApplicationListResponse)
async def list_applications(
    status_filter: str | None = Query(None, alias="status"),
    search: str | None = Query(None, max_length=160),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all applications for the current user, optionally filtered by status."""
    base_q = (
        select(Application, JobListing.title, JobListing.company_name, JobListing.canonical_url)
        .join(JobListing, Application.job_listing_id == JobListing.id)
        .where(Application.user_id == user.id)
        .options(
            selectinload(Application.answers),
            selectinload(Application.action_items),
            selectinload(Application.interviews),
        )
        .order_by(Application.created_at.desc(), Application.id)
    )
    if status_filter:
        statuses = [value.strip() for value in status_filter.split(",") if value.strip()]
        base_q = base_q.where(Application.status.in_(statuses))

    if search and search.strip():
        term = search.strip()
        base_q = base_q.where(
            JobListing.title.icontains(term, autoescape=True) |
            JobListing.company_name.icontains(term, autoescape=True)
        )
    total = await db.scalar(select(func.count()).select_from(base_q.order_by(None).subquery()))

    paged_q = base_q.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(paged_q)
    items = [
        ApplicationResponse.model_validate(app).model_copy(update={
            "job_title": title, "company_name": company, "job_url": url,
        })
        for app, title, company, url in result
    ]

    return ApplicationListResponse(
        total=total,
        page=page,
        page_size=page_size,
        items=items,
    )


@router.get("/{app_id}", response_model=ApplicationResponse)
async def get_application(
    app_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    app = await _get_application_or_404(app_id, user, db)
    listing = await db.get(JobListing, app.job_listing_id)
    return ApplicationResponse.model_validate(app).model_copy(update={
        "job_title": listing.title if listing else None,
        "company_name": listing.company_name if listing else None,
        "job_url": listing.canonical_url if listing else None,
    })


@router.post("/{app_id}/approve", response_model=ApplicationResponse)
async def approve_application(
    app_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    redis = Depends(get_redis),
):
    """
    Approve all pending answers and transition the application to pending_approval → submitting.
    Enqueues the submission job to the BullMQ Redis queue if automated.
    """
    app = await _get_application_or_404(app_id, user, db)

    if app.status not in ("prepared", "pending_approval"):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot approve an application with status '{app.status}'",
        )

    # Approve all unapproved answers
    for answer in app.answers:
        if not answer.approved:
            answer.approved = True
            answer.approved_at = datetime.now(tz=timezone.utc)

    # If automated, enqueue to Redis worker
    if app.application_mode == "automated":
        # Load job listing
        job_res = await db.execute(select(JobListing).where(JobListing.id == app.job_listing_id))
        job = job_res.scalar_one_or_none()

        # Load profile
        prof_res = await db.execute(select(CandidateProfile).where(CandidateProfile.user_id == user.id))
        profile = prof_res.scalar_one_or_none()

        if job and profile:
            payload = {
                "applicationId": str(app.id),
                "userId": str(user.id),
                "jobListingId": str(job.id),
                "applyUrl": job.canonical_url,
                "candidateProfile": {
                    "fullName": profile.full_name or user.name or "Applicant",
                    "email": user.email,
                    "phone": profile.phone,
                    "currentLocation": profile.current_location,
                    "linkedinUrl": profile.linkedin_url,
                    "githubUrl": profile.github_url,
                    "portfolioUrl": profile.portfolio_url,
                },
                "answers": [
                    {
                        "questionText": a.question_text,
                        "answerText": a.answer_text or "",
                        "approved": a.approved,
                    }
                    for a in app.answers
                ],
            }
            job_queued = await enqueue_submission_job(redis, payload)
            if job_queued:
                app.status = "submitting"
            else:
                app.status = "pending_approval"
        else:
            app.status = "pending_approval"
    else:
        app.status = "manual_required"

    await db.commit()
    return await _get_application_or_404(app_id, user, db)


@router.post("/{app_id}/cancel", response_model=ApplicationResponse)
async def cancel_application(
    app_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    app = await _get_application_or_404(app_id, user, db)

    if app.status in ("submitted", "cancelled"):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot cancel an application with status '{app.status}'",
        )

    app.status = "cancelled"
    await db.commit()
    return await _get_application_or_404(app_id, user, db)


@router.post("/{app_id}/answers/{answer_id}/approve", response_model=ApplicationResponse)
async def approve_answer(
    app_id: UUID,
    answer_id: UUID,
    payload: AnswerApprovalRequest | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Approve a single AI-drafted answer, optionally overriding the answer text."""
    app = await _get_application_or_404(app_id, user, db)

    target = next((a for a in app.answers if a.id == answer_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Answer not found")

    if payload and payload.answer_text is not None:
        target.answer_text = payload.answer_text
        target.answer_source = "user_provided"
    target.approved = True
    target.approved_at = datetime.now(tz=timezone.utc)

    await db.commit()
    return await _get_application_or_404(app_id, user, db)


@router.post("/{app_id}/result", response_model=ApplicationResponse)
async def update_application_result(
    app_id: UUID,
    payload: ApplicationResultUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Called by the automation worker to report completion, failure, or manual intervention required.
    """
    app = await _get_application_or_404(app_id, user, db)

    app.status = payload.status
    if payload.status == "submitted":
        app.submitted_at = datetime.now(tz=timezone.utc)
        if payload.platform_application_id:
            app.platform_application_id = payload.platform_application_id
        await dispatch_notification(
            db=db,
            user_id=user.id,
            title="Application Submitted ✓",
            message=f"Your application was successfully submitted.",
            notif_type="application_update",
            link_url="/applications",
        )
    elif payload.status == "failed":
        app.failure_reason = payload.failure_reason
        await dispatch_notification(
            db=db,
            user_id=user.id,
            title="Application Submission Failed",
            message=payload.failure_reason or "Automated submission encountered an error.",
            notif_type="application_update",
            link_url="/applications",
        )
    elif payload.status == "manual_required" and payload.requires_manual_intervention:
        # Create an action required item
        action = ActionRequiredItem(
            user_id=user.id,
            application_id=app.id,
            type="manual_apply",
            title=f"Manual intervention required for application #{str(app.id)[:8]}",
            description=payload.manual_intervention_reason or "Automated submission blocked by platform.",
            status="pending",
        )
        db.add(action)
        await dispatch_notification(
            db=db,
            user_id=user.id,
            title="⚠️ Action Required",
            message=payload.manual_intervention_reason or "An application requires your manual attention.",
            notif_type="action_required",
            link_url="/applications",
        )

    await db.commit()
    return await _get_application_or_404(app_id, user, db)


@router.put("/{app_id}/status", response_model=ApplicationResponse)
async def update_application_status(
    app_id: UUID,
    payload: ApplicationStatusTransition,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Manually update the status of an application in the pipeline (e.g. interviewing, offered, rejected).
    """
    app = await _get_application_or_404(app_id, user, db)
    app.status = payload.status
    if payload.notes is not None:
        app.notes = payload.notes
    if payload.status == "submitted" and not app.submitted_at:
        app.submitted_at = datetime.now(tz=timezone.utc)

    await db.commit()
    return await _get_application_or_404(app_id, user, db)


# ─── Interview Activity & Timeline Endpoints (Phase 24) ──────────────────────

@router.get("/{app_id}/interviews", response_model=list[InterviewEventResponse])
async def list_interviews_for_application(
    app_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all scheduled and completed interview rounds for an application."""
    await _get_application_or_404(app_id, user, db)
    result = await db.execute(
        select(InterviewEvent)
        .where(InterviewEvent.application_id == app_id)
        .order_by(InterviewEvent.scheduled_at.asc())
    )
    return result.scalars().all()


@router.post("/{app_id}/interviews", response_model=InterviewEventResponse, status_code=status.HTTP_201_CREATED)
async def schedule_interview_round(
    app_id: UUID,
    payload: InterviewEventCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Log or schedule an interview round for an application.
    Automatically advances application status to 'interviewing' if it was submitted/prepared.
    """
    app = await _get_application_or_404(app_id, user, db)

    interview = InterviewEvent(
        application_id=app.id,
        round_name=payload.round_name,
        round_type=payload.round_type,
        scheduled_at=payload.scheduled_at,
        duration_minutes=payload.duration_minutes,
        interviewer_names=payload.interviewer_names,
        meeting_url=payload.meeting_url,
        notes=payload.notes,
        status=payload.status,
    )
    db.add(interview)

    if app.status in ("prepared", "submitted", "manual_required"):
        app.status = "interviewing"

    await db.commit()
    await db.refresh(interview)

    await dispatch_notification(
        db=db,
        user_id=user.id,
        title=f"🎯 Interview Logged: {payload.round_name}",
        message=f"Round '{payload.round_name}' scheduled for {payload.scheduled_at.strftime('%b %d, %Y at %H:%M UTC')}.",
        notif_type="application_update",
        link_url="/applications",
    )

    return interview


@router.put("/interviews/{event_id}", response_model=InterviewEventResponse)
async def update_interview_event(
    event_id: UUID,
    payload: InterviewEventUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update details, status, notes, or time for a scheduled interview round."""
    result = await db.execute(
        select(InterviewEvent)
        .join(Application, Application.id == InterviewEvent.application_id)
        .where(InterviewEvent.id == event_id, Application.user_id == user.id)
    )
    event = result.scalar_one_or_none()
    if not event:
        raise HTTPException(status_code=404, detail="Interview round not found")

    if payload.round_name is not None:
        event.round_name = payload.round_name
    if payload.round_type is not None:
        event.round_type = payload.round_type
    if payload.scheduled_at is not None:
        event.scheduled_at = payload.scheduled_at
    if payload.duration_minutes is not None:
        event.duration_minutes = payload.duration_minutes
    if payload.interviewer_names is not None:
        event.interviewer_names = payload.interviewer_names
    if payload.meeting_url is not None:
        event.meeting_url = payload.meeting_url
    if payload.notes is not None:
        event.notes = payload.notes
    if payload.status is not None:
        event.status = payload.status

    await db.commit()
    await db.refresh(event)
    return event


@router.delete("/interviews/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_interview_event(
    event_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove a logged interview event."""
    result = await db.execute(
        select(InterviewEvent)
        .join(Application, Application.id == InterviewEvent.application_id)
        .where(InterviewEvent.id == event_id, Application.user_id == user.id)
    )
    event = result.scalar_one_or_none()
    if not event:
        raise HTTPException(status_code=404, detail="Interview round not found")

    await db.delete(event)
    await db.commit()
    return None


# ─── Action Required endpoints ────────────────────────────────────────────────

@action_router.get("", response_model=list[ActionRequiredItemResponse])
async def list_action_required(
    status_filter: str = Query("pending", alias="status"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List action required items for the current user."""
    result = await db.execute(
        select(ActionRequiredItem)
        .where(
            ActionRequiredItem.user_id == user.id,
            ActionRequiredItem.status == status_filter,
        )
        .order_by(ActionRequiredItem.created_at.desc())
    )
    return result.scalars().all()


@action_router.post("/{item_id}/resolve", response_model=ActionRequiredItemResponse)
async def resolve_action_item(
    item_id: UUID,
    payload: ResolveActionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mark an action item as resolved and store the user's input."""
    result = await db.execute(
        select(ActionRequiredItem).where(
            ActionRequiredItem.id == item_id,
            ActionRequiredItem.user_id == user.id,
        )
    )
    item: ActionRequiredItem | None = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Action item not found")

    item.status = "resolved"
    item.resolved_at = datetime.now(tz=timezone.utc)
    item.resolved_input = payload.resolved_input
    await db.commit()
    await db.refresh(item)
    return item


@action_router.post("/{item_id}/dismiss", response_model=ActionRequiredItemResponse)
async def dismiss_action_item(
    item_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(ActionRequiredItem).where(
            ActionRequiredItem.id == item_id,
            ActionRequiredItem.user_id == user.id,
        )
    )
    item: ActionRequiredItem | None = result.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Action item not found")

    item.status = "dismissed"
    item.resolved_at = datetime.now(tz=timezone.utc)
    await db.commit()
    await db.refresh(item)
    return item
