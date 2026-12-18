import re
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query, status
from sqlalchemy import case, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import JobListing, JobSource, Resume, User
from app.dependencies import get_current_user, get_db
from app.schemas.job import (
    IngestionResponse,
    JobListResponse,
    JobListingResponse,
    JobSourceCreate,
    JobSourceResponse,
    JobSourceUpdate,
)
from app.services.google_jobs import list_saved_google_jobs, mark_google_job_applied, mark_google_jobs_applied, search_google_jobs, undo_google_job_applied
from app.services.ingestion import run_job_ingestion
from app.services.job_sources.greenhouse import extract_skills_from_text
from app.services.job_sources.workable import WorkableAdapter

router = APIRouter(prefix="/jobs", tags=["Jobs"])


# Match hosted application destinations, rather than the board that imported them.
AUTOFILL_URL_PATTERN = (
    r"^https://(([a-z0-9-]+\.)*greenhouse\.io/[^?#]*jobs/[0-9]+"
    r"|jobs\.(eu\.)?lever\.co/[^/?#]+/[a-f0-9-]+"
    r"|jobs\.ashbyhq\.com/[^/?#]+/[a-f0-9-]+"
    r"|apply\.workable\.com/([^/?#]+/)?j/[a-z0-9]+"
    r"|(www\.)?instahyre\.com/job-[0-9]+[^/?#]*)"
    r"([/?#]|$)"
)


@router.get("", response_model=JobListResponse)
async def list_jobs(
    title: str | None = Query(None, description="Filter by title (case-insensitive substring)"),
    company: str | None = Query(None, description="Filter by company name"),
    work_mode: str | None = Query(None, description="Filter by work mode: Remote, Hybrid, On-site"),
    country: str | None = Query(None, max_length=80),
    skill: str | None = Query(None, description="Filter by required skill"),
    source_type: str | None = Query(None, description="Filter by job source type"),
    supports_autofill: bool = Query(False),
    sort: Literal["recent", "resume_fit"] = Query("recent"),
    authorization: str | None = Header(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """Search and browse discovered job listings with filters."""
    query = select(JobListing).options(selectinload(JobListing.source)).where(
        JobListing.source.has(JobSource.source_type.not_in(("chrome_history", "google_jobs_history")))
    )

    if title:
        query = query.where(JobListing.title.ilike(f"%{title}%"))
    if company:
        query = query.where(JobListing.company_name.ilike(f"%{company}%"))
    if work_mode:
        query = query.where(JobListing.work_mode.ilike(f"%{work_mode}%"))
    if country and country.strip():
        country_name = country.strip()
        aliases = {
            "united states": ("USA", "US", "U.S.", "United States of America"),
            "united kingdom": ("UK", "U.K.", "Great Britain", "England", "Scotland", "Wales", "Northern Ireland"),
            "united arab emirates": ("UAE", "U.A.E."),
        }
        terms = (country_name, *aliases.get(country_name.lower(), ()))
        pattern = r"\m(" + "|".join(re.escape(term).replace(r"\ ", r"[[:space:]]+") for term in terms) + r")(?![[:alnum:]_])"
        query = query.where(JobListing.location.op("~*")(pattern))
    if source_type:
        query = query.where(JobListing.source.has(JobSource.source_type == source_type))

    autofill_supported = JobListing.canonical_url.op("~*")(AUTOFILL_URL_PATTERN)
    if supports_autofill:
        query = query.where(autofill_supported)

    resume_skills = []
    if sort == "resume_fit":
        user = await get_current_user(db=db, authorization=authorization)
        resume_text = await db.scalar(select(Resume.extracted_text).where(
            Resume.user_id == user.id, Resume.is_primary.is_(True)
        ).order_by(Resume.updated_at.desc()).limit(1))
        resume_skills = extract_skills_from_text(resume_text or "")
        if not resume_skills:
            raise HTTPException(422, detail="Set a readable primary resume with technical skills on the Resumes page first.")

    # Total count query
    count_query = select(func.count()).select_from(query.subquery())
    total_count = (await db.execute(count_query)).scalar_one()

    # Pagination & sorting
    offset = (page - 1) * page_size
    query = query.add_columns(autofill_supported.label("supports_autofill"))
    if resume_skills:
        overlap = sum(case((JobListing.required_skills.has_key(name), 1), else_=0) for name in resume_skills)
        coverage = overlap * 1.0 / func.nullif(func.jsonb_array_length(JobListing.required_skills), 0)
        query = query.order_by(coverage.desc().nullslast(), overlap.desc())
    query = query.order_by(JobListing.posted_at.desc().nullslast(), JobListing.created_at.desc(), JobListing.id)
    query = query.offset(offset).limit(page_size)

    results = (await db.execute(query)).all()

    items: list[JobListingResponse] = []
    for job, autofill in results:
        items.append(
            JobListingResponse(
                id=job.id,
                source_id=job.source_id,
                supports_autofill=autofill,
                matched_resume_skills=[skill for skill in (job.required_skills or []) if skill in resume_skills],
                source_name=job.source.name if job.source else "Unknown",
                canonical_url=job.canonical_url,
                title=job.title,
                company_name=job.company_name,
                description=job.description,
                location=job.location,
                work_mode=job.work_mode,
                employment_type=job.employment_type,
                salary_min=float(job.salary_min) if job.salary_min is not None else None,
                salary_max=float(job.salary_max) if job.salary_max is not None else None,
                currency=job.currency,
                required_skills=job.required_skills or [],
                posted_at=job.posted_at,
                created_at=job.created_at,
            )
        )

    return JobListResponse(
        total=total_count,
        page=page,
        page_size=page_size,
        items=items,
    )


@router.get("/sources", response_model=list[JobSourceResponse])
async def list_sources(
    db: AsyncSession = Depends(get_db),
):
    """List all registered and configured job sources with active listing counts."""
    stmt = (
        select(JobSource, func.count(JobListing.id).label("job_count"))
        .outerjoin(JobListing, JobListing.source_id == JobSource.id)
        .where(JobSource.source_type.not_in(("chrome_history", "google_jobs_history")))
        .group_by(JobSource.id)
        .order_by(JobSource.name.asc())
    )
    rows = (await db.execute(stmt)).all()
    results = []
    for source, count in rows:
        res = JobSourceResponse.model_validate(source)
        res.job_count = count
        results.append(res)
    return results


@router.post("/sources", response_model=JobSourceResponse, status_code=status.HTTP_201_CREATED)
async def create_source(
    payload: JobSourceCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Register a new job source (e.g. custom Greenhouse company board or aggregator)."""
    existing = (
        await db.execute(select(JobSource).where(JobSource.name == payload.name))
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Job source with name '{payload.name}' already exists.",
        )

    new_source = JobSource(
        name=payload.name,
        source_type=payload.source_type,
        capabilities=payload.capabilities,
        is_enabled=payload.is_enabled,
    )
    db.add(new_source)
    await db.commit()
    await db.refresh(new_source)

    res = JobSourceResponse.model_validate(new_source)
    res.job_count = 0
    return res


@router.put("/sources/{source_id}", response_model=JobSourceResponse)
async def update_source(
    source_id: UUID,
    payload: JobSourceUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update job source configuration, name, or enabled status."""
    source = (
        await db.execute(select(JobSource).where(JobSource.id == source_id))
    ).scalar_one_or_none()
    if not source:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Job source not found."
        )

    if payload.name is not None:
        source.name = payload.name
    if payload.capabilities is not None:
        source.capabilities = payload.capabilities
    if payload.is_enabled is not None:
        source.is_enabled = payload.is_enabled

    await db.commit()
    await db.refresh(source)

    count = (
        await db.execute(
            select(func.count(JobListing.id)).where(JobListing.source_id == source.id)
        )
    ).scalar() or 0

    res = JobSourceResponse.model_validate(source)
    res.job_count = count
    return res


@router.post("/sources/{source_id}/toggle", response_model=JobSourceResponse)
async def toggle_source(
    source_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Quickly toggle a job source between enabled and disabled."""
    source = (
        await db.execute(select(JobSource).where(JobSource.id == source_id))
    ).scalar_one_or_none()
    if not source:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Job source not found."
        )

    source.is_enabled = not source.is_enabled
    await db.commit()
    await db.refresh(source)

    count = (
        await db.execute(
            select(func.count(JobListing.id)).where(JobListing.source_id == source.id)
        )
    ).scalar() or 0

    res = JobSourceResponse.model_validate(source)
    res.job_count = count
    return res


@router.delete("/sources/{source_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_source(
    source_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a configured job source and its associated listings."""
    source = (
        await db.execute(select(JobSource).where(JobSource.id == source_id))
    ).scalar_one_or_none()
    if not source:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Job source not found."
        )

    await db.delete(source)
    await db.commit()
    return None


@router.post("/ingest", response_model=IngestionResponse)
async def trigger_ingestion(
    source_type: str | None = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Trigger job ingestion from active platforms (Greenhouse, Arbeitnow open feeds) with deduplication."""
    adapters = None
    if source_type == "ats_workable":
        sources = (await db.scalars(select(JobSource).where(JobSource.source_type == source_type))).all()
        adapters = []
        for source in sources:
            if source.is_enabled:
                adapter = WorkableAdapter(board_tokens=(source.capabilities or {}).get("board_tokens"))
                adapter.name = source.name
                adapters.append(adapter)
        if not sources:
            adapters.append(WorkableAdapter())
    elif source_type is not None:
        raise HTTPException(status_code=400, detail="Unsupported ingestion source type")
    summary = await run_job_ingestion(db, adapters=adapters)

    return IngestionResponse(
        sources_contacted=summary.sources_contacted,
        jobs_discovered=summary.jobs_discovered,
        jobs_inserted=summary.jobs_inserted,
        duplicates_skipped=summary.duplicates_skipped,
        message=f"Ingestion complete: {summary.jobs_inserted} new jobs added, {summary.duplicates_skipped} duplicates skipped.",
    )


@router.post("/google-search")
async def google_jobs_search(
    role: str = Query(min_length=1, max_length=150),
    location: str = Query(min_length=1, max_length=150),
    next_page_token: str | None = Body(default=None, embed=True, min_length=1, max_length=8192),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await search_google_jobs(db, user.id, role.strip(), location.strip(), next_page_token)


@router.get("/google-saved")
async def saved_google_jobs(
    page: int = Query(1, ge=1, le=10000),
    query: str = Query("", max_length=150),
    unapplied_only: bool = False,
    application_status: Literal["all", "unapplied", "applied"] | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    selected_status = application_status or ("unapplied" if unapplied_only else "all")
    return await list_saved_google_jobs(db, user.id, page, query.strip(), selected_status)


@router.post("/google-saved/bulk-applied")
async def set_saved_google_jobs_applied(
    job_keys: list[str] = Body(embed=True, min_length=1, max_length=200),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if any(not re.fullmatch(r"[0-9a-f]{64}", key) for key in job_keys):
        raise HTTPException(422, "Invalid saved Google Jobs selection.")
    applications = await mark_google_jobs_applied(db, user.id, job_keys)
    return {"tracked": len(applications)}


@router.post("/google-saved/bulk-remove")
async def remove_saved_google_jobs(
    job_keys: list[str] = Body(embed=True, min_length=1, max_length=200),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if any(not re.fullmatch(r"[0-9a-f]{64}", key) for key in job_keys):
        raise HTTPException(422, "Invalid saved Google Jobs selection.")
    await db.execute(select(func.pg_advisory_xact_lock(682349145)))
    deleted = await db.execute(text("""
        DELETE FROM saved_google_jobs WHERE user_id = :user_id AND job_key = ANY(CAST(:job_keys AS text[]))
        RETURNING job_key
    """), {"user_id": user.id, "job_keys": job_keys})
    removed = len(deleted.scalars().all())
    await db.commit()
    return {"removed": removed}


@router.delete("/google-saved/{job_key}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_saved_google_job(
    job_key: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(text("""
        DELETE FROM saved_google_jobs WHERE user_id = :user_id AND job_key = :job_key
    """), {"user_id": user.id, "job_key": job_key})
    await db.commit()


@router.post("/google-saved/{job_key}/applied")
async def set_saved_google_job_applied(
    job_key: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return {"application_id": await mark_google_job_applied(db, user.id, job_key)}


@router.delete("/google-saved/{job_key}/applied")
async def undo_saved_google_job_applied(
    job_key: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return {"tracker_retained": await undo_google_job_applied(db, user.id, job_key)}


@router.get("/{job_id}", response_model=JobListingResponse)
async def get_job(
    job_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    """Retrieve full details for a single job listing."""
    query = select(JobListing).options(selectinload(JobListing.source)).where(JobListing.id == job_id)
    job = (await db.execute(query)).scalar_one_or_none()

    if not job:
        raise HTTPException(status_code=404, detail="Job listing not found")

    return JobListingResponse(
        id=job.id,
        source_id=job.source_id,
        source_name=job.source.name if job.source else "Unknown",
        canonical_url=job.canonical_url,
        title=job.title,
        company_name=job.company_name,
        description=job.description,
        location=job.location,
        work_mode=job.work_mode,
        employment_type=job.employment_type,
        salary_min=float(job.salary_min) if job.salary_min is not None else None,
        salary_max=float(job.salary_max) if job.salary_max is not None else None,
        currency=job.currency,
        required_skills=job.required_skills or [],
        posted_at=job.posted_at,
        created_at=job.created_at,
    )
