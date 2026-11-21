from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import JobListing, JobSource, User
from app.dependencies import get_current_user, get_db
from app.schemas.job import (
    IngestionResponse,
    JobListResponse,
    JobListingResponse,
    JobSourceCreate,
    JobSourceResponse,
    JobSourceUpdate,
)
from app.services.ingestion import run_job_ingestion

router = APIRouter(prefix="/jobs", tags=["Jobs"])


@router.get("", response_model=JobListResponse)
async def list_jobs(
    title: str | None = Query(None, description="Filter by title (case-insensitive substring)"),
    company: str | None = Query(None, description="Filter by company name"),
    work_mode: str | None = Query(None, description="Filter by work mode: Remote, Hybrid, On-site"),
    skill: str | None = Query(None, description="Filter by required skill"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """Search and browse discovered job listings with filters."""
    query = select(JobListing).options(selectinload(JobListing.source))

    if title:
        query = query.where(JobListing.title.ilike(f"%{title}%"))
    if company:
        query = query.where(JobListing.company_name.ilike(f"%{company}%"))
    if work_mode:
        query = query.where(JobListing.work_mode.ilike(f"%{work_mode}%"))

    # Total count query
    count_query = select(func.count()).select_from(query.subquery())
    total_count = (await db.execute(count_query)).scalar_one()

    # Pagination & sorting
    offset = (page - 1) * page_size
    query = query.order_by(JobListing.posted_at.desc().nullslast(), JobListing.created_at.desc())
    query = query.offset(offset).limit(page_size)

    results = (await db.execute(query)).scalars().all()

    items: list[JobListingResponse] = []
    for job in results:
        items.append(
            JobListingResponse(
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
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Trigger job ingestion from active platforms (Greenhouse, Arbeitnow open feeds) with deduplication."""
    summary = await run_job_ingestion(db)

    return IngestionResponse(
        sources_contacted=summary.sources_contacted,
        jobs_discovered=summary.jobs_discovered,
        jobs_inserted=summary.jobs_inserted,
        duplicates_skipped=summary.duplicates_skipped,
        message=f"Ingestion complete: {summary.jobs_inserted} new jobs added, {summary.duplicates_skipped} duplicates skipped.",
    )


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
