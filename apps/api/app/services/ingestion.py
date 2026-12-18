import hashlib
from dataclasses import asdict, dataclass
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import JobListing, JobSource
from app.services.job_sources.arbeitnow import ArbeitnowAdapter
from app.services.job_sources.base import (
    JobSearchQuery,
    JobSourceAdapter,
    NormalizedJob,
)
from app.services.job_sources.greenhouse import GreenhouseAdapter
from app.services.job_sources.public_boards import BOARD_FEEDS, PublicBoardAdapter
from app.services.job_sources.remote_feeds import REMOTE_FEEDS, RemoteFeedAdapter
from app.services.job_sources.workable import WorkableAdapter


@dataclass
class IngestionSummary:
    sources_contacted: list[str]
    jobs_discovered: int
    jobs_inserted: int
    duplicates_skipped: int


def compute_job_hash(company: str, title: str, description: str) -> str:
    raw = f"{company.lower().strip()}::{title.lower().strip()}::{description[:250].strip()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


async def get_or_create_source(adapter: JobSourceAdapter, db: AsyncSession) -> JobSource:
    query = select(JobSource).where(JobSource.name == adapter.name)
    source = (await db.execute(query)).scalar_one_or_none()

    if source is None:
        source = JobSource(
            id=uuid4(),
            name=adapter.name,
            source_type=adapter.source_type,
            capabilities=asdict(adapter.capabilities()),
            is_enabled=True,
        )
        db.add(source)
        await db.commit()
        await db.refresh(source)

    return source


async def resolve_adapters(
    db: AsyncSession,
    explicit_adapters: list[JobSourceAdapter] | None = None,
) -> list[tuple[JobSource, JobSourceAdapter]]:
    """
    Resolves the list of active (source_model, adapter) pairs.
    If explicit adapters are passed, maps them to JobSource records.
    Otherwise, loads all enabled JobSource records from the database and instantiates the proper adapters.
    """
    if explicit_adapters is not None:
        pairs = []
        for adp in explicit_adapters:
            src = await get_or_create_source(adp, db)
            if src.is_enabled:
                pairs.append((src, adp))
        return pairs

    # Query enabled sources from the DB
    stmt = select(JobSource).where(JobSource.is_enabled == True)
    db_sources = list((await db.execute(stmt)).scalars().all())

    # If no sources exist yet, initialize default sources
    if not db_sources:
        default_greenhouse = GreenhouseAdapter()
        default_arbeitnow = ArbeitnowAdapter()
        gh_src = await get_or_create_source(default_greenhouse, db)
        ab_src = await get_or_create_source(default_arbeitnow, db)
        return [(gh_src, default_greenhouse), (ab_src, default_arbeitnow)]

    pairs = []
    for src in db_sources:
        if src.source_type in ("ats_greenhouse", "ats_greenhouse_board"):
            tokens = src.capabilities.get("board_tokens")
            if not tokens and "token" in src.capabilities:
                tokens = [src.capabilities["token"]]
            if not tokens:
                tokens = ["cloudflare", "gitlab", "stripe"]
            adapter = GreenhouseAdapter(board_tokens=tokens)
            adapter.name = src.name
            pairs.append((src, adapter))
        elif src.source_type in ("aggregator_arbeitnow", "api_open_feed"):
            adapter = ArbeitnowAdapter()
            adapter.name = src.name
            pairs.append((src, adapter))
        elif src.source_type == "ats_workable":
            adapter = WorkableAdapter(board_tokens=src.capabilities.get("board_tokens"))
            adapter.name = src.name
            pairs.append((src, adapter))
        elif src.source_type in REMOTE_FEEDS:
            adapter = RemoteFeedAdapter(src.source_type)
            adapter.name = src.name
            pairs.append((src, adapter))
        elif src.source_type in BOARD_FEEDS:
            adapter = PublicBoardAdapter(src.source_type, (src.capabilities or {}).get("board_tokens") or [])
            adapter.name = src.name
            pairs.append((src, adapter))

    return pairs


async def run_job_ingestion(
    db: AsyncSession,
    adapters: list[JobSourceAdapter] | None = None,
    query: JobSearchQuery | None = None,
) -> IngestionSummary:
    """Orchestrates job fetching from platform adapters with SHA-256 deduplication."""
    source_adapter_pairs = await resolve_adapters(db, explicit_adapters=adapters)

    contacted_names: list[str] = []
    total_discovered = 0
    total_inserted = 0
    total_duplicates = 0

    for source, adapter in source_adapter_pairs:
        contacted_names.append(source.name)

        try:
            discovered_jobs: list[NormalizedJob] = await adapter.fetch_jobs(query)
        except Exception as e:
            print(f"[Ingestion] Error fetching from {source.name}: {e}")
            continue

        total_discovered += len(discovered_jobs)

        for job in discovered_jobs:
            content_hash = compute_job_hash(job.company_name, job.title, job.description or job.canonical_url)

            # Check for existing duplicate by content hash or external ID
            existing_query = select(JobListing.id).where(
                (JobListing.content_hash == content_hash)
                | (
                    (JobListing.source_id == source.id)
                    & (JobListing.external_id == job.external_id)
                )
            )
            exists = (await db.execute(existing_query.limit(1))).scalar_one_or_none()

            if exists:
                total_duplicates += 1
                continue

            # Insert new listing
            new_listing = JobListing(
                id=uuid4(),
                source_id=source.id,
                external_id=job.external_id,
                canonical_url=job.canonical_url,
                title=job.title,
                company_name=job.company_name,
                description=job.description,
                location=job.location,
                work_mode=job.work_mode,
                employment_type=job.employment_type,
                salary_min=job.salary_min,
                salary_max=job.salary_max,
                currency=job.currency,
                required_skills=job.required_skills,
                content_hash=content_hash,
                raw_data=job.raw_data,
                posted_at=job.posted_at,
            )
            db.add(new_listing)
            total_inserted += 1

        await db.commit()

    return IngestionSummary(
        sources_contacted=contacted_names,
        jobs_discovered=total_discovered,
        jobs_inserted=total_inserted,
        duplicates_skipped=total_duplicates,
    )
