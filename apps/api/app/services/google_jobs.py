import hashlib
import json
import os
from datetime import datetime, timezone
from typing import Literal
from urllib.parse import urlencode, urlsplit
from uuid import UUID

import httpx
from fastapi import HTTPException
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import Application, JobListing, JobSource

MONTHLY_LIMIT = 250


def apply_link(job: dict) -> str | None:
    for option in job.get("apply_options") or []:
        link = option.get("link")
        if not isinstance(link, str):
            continue
        try:
            url = urlsplit(link)
            if url.scheme == "https" and url.hostname and not url.username and not url.password:
                return link
        except ValueError:
            continue
    return None


async def search_google_jobs(
    db: AsyncSession, user_id: UUID, role: str, location: str, next_page_token: str | None = None
) -> dict:
    if not role or not location:
        raise HTTPException(422, "Enter both a role and a location.")
    key = os.getenv("SERPAPI_API_KEY", "").strip()
    if not key:
        raise HTTPException(503, "Set SERPAPI_API_KEY in the server .env and restart the API.")

    month = datetime.now(timezone.utc).date().replace(day=1)
    reservation = await db.execute(
        text("""
            INSERT INTO google_jobs_usage (month, requests) VALUES (:month, 1)
            ON CONFLICT (month) DO UPDATE SET requests = google_jobs_usage.requests + 1
            WHERE google_jobs_usage.requests < :limit
            RETURNING requests
        """),
        {"month": month, "limit": MONTHLY_LIMIT},
    )
    used = reservation.scalar_one_or_none()
    await db.commit()
    if used is None:
        raise HTTPException(429, "Job Agent has reached its Google Jobs limit for this UTC calendar month.")

    params = {"engine": "google_jobs", "q": role, "location": location, "hl": "en", "api_key": key}
    if next_page_token:
        params["next_page_token"] = next_page_token
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get("https://serpapi.com/search.json", params=params)
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "SerpApi could not complete the search. Check your key and quota in SerpApi.") from None

    jobs = [
        {"job_key": job_key(job), "title": job["title"], "company": job.get("company_name") or "",
         "location": job.get("location") or "", "apply_url": apply_link(job)}
        for job in data.get("jobs_results", []) if job.get("title")
    ]
    saved = await db.execute(
        text("""
            INSERT INTO saved_google_jobs (user_id, job_key, title, company, location, apply_url)
            SELECT :user_id, job_key, title, company, location, apply_url
            FROM jsonb_to_recordset(CAST(:jobs AS jsonb))
                AS items(job_key text, title text, company text, location text, apply_url text)
            ON CONFLICT (user_id, job_key) DO NOTHING
            RETURNING job_key
        """),
        {"user_id": user_id, "jobs": json.dumps(jobs)},
    )
    added = len(saved.scalars().all())
    await db.commit()
    next_token = (data.get("serpapi_pagination") or {}).get("next_page_token")
    return {
        "found": len(jobs), "added": added, "remaining": MONTHLY_LIMIT - used, "limit": MONTHLY_LIMIT,
        "next_page_token": next_token if isinstance(next_token, str) and next_token != next_page_token else None,
    }


def job_key(job: dict) -> str:
    identity = job.get("job_id") or json.dumps([
        " ".join(str(job.get(field) or "").casefold().split())
        for field in ("title", "company_name", "location")
    ])
    return hashlib.sha256(identity.encode()).hexdigest()


async def list_saved_google_jobs(
    db: AsyncSession, user_id: UUID, page: int, query: str = "",
    application_status: Literal["all", "unapplied", "applied"] = "all",
) -> dict:
    results = await db.execute(
        text("""
            SELECT job_key, title, company, location, apply_url, saved_at, application_id
            FROM saved_google_jobs
            WHERE user_id = :user_id
              AND (
                :application_status = 'all'
                OR (:application_status = 'unapplied' AND application_id IS NULL)
                OR (:application_status = 'applied' AND application_id IS NOT NULL)
              )
              AND strpos(lower(concat_ws(' ', title, company, location)), lower(:query)) > 0
            ORDER BY saved_at DESC, job_key
            LIMIT 21 OFFSET :offset
        """),
        {"user_id": user_id, "query": query, "application_status": application_status, "offset": (page - 1) * 20},
    )
    jobs = [dict(row) for row in results.mappings()]
    return {"jobs": jobs[:20], "has_more": len(jobs) > 20}



async def mark_google_jobs_applied(db: AsyncSession, user_id: UUID, keys: list[str]) -> dict[str, UUID]:
    # Share the import lock with Chrome sync so both paths can reuse tracker rows.
    await db.execute(select(func.pg_advisory_xact_lock(682349145)))
    application_ids = {}
    for key in sorted(set(keys)):
        application_ids[key] = await _mark_google_job_applied(db, user_id, key)
    return application_ids


async def mark_google_job_applied(db: AsyncSession, user_id: UUID, key: str) -> UUID:
    return (await mark_google_jobs_applied(db, user_id, [key]))[key]


async def _mark_google_job_applied(db: AsyncSession, user_id: UUID, key: str) -> UUID:
    params = {"user_id": user_id, "key": key}
    job = (await db.execute(
        text("SELECT * FROM saved_google_jobs WHERE user_id = :user_id AND job_key = :key FOR UPDATE"),
        params,
    )).mappings().one_or_none()
    if job is None:
        raise HTTPException(404, "Saved job not found.")
    if job["application_id"]:
        return job["application_id"]

    url = job["apply_url"]
    application = None
    listing = None
    if url:
        matching = select(JobListing).where(JobListing.canonical_url == url).order_by(JobListing.created_at)
        application = await db.scalar(
            select(Application).join(JobListing, Application.job_listing_id == JobListing.id)
            .where(Application.user_id == user_id, JobListing.canonical_url == url)
            .order_by(Application.created_at).limit(1).with_for_update(of=Application)
        )
        if application is None:
            listing = await db.scalar(matching.limit(1))

    if application is None and listing is None:
        source = await db.scalar(select(JobSource).where(JobSource.name == "Saved Google Jobs history"))
        if source is None:
            source = JobSource(name="Saved Google Jobs history", source_type="google_jobs_history", is_enabled=False)
            db.add(source)
            await db.flush()
        listing = await db.scalar(select(JobListing).where(
            JobListing.source_id == source.id, JobListing.external_id == key,
        ))
        if listing is None:
            fallback = "https://www.google.com/search?" + urlencode({"q": job["title"][:65], "udm": 8})
            listing = JobListing(
                source_id=source.id, external_id=key, canonical_url=url if url and len(url) <= 500 else fallback,
                title=job["title"][:200], company_name=job["company"][:150], location=job["location"][:150],
                description="", work_mode="Unknown", employment_type="Unknown", content_hash=key,
            )
            db.add(listing)
            await db.flush()

    submitted_at = datetime.now(timezone.utc)
    if application is None:
        application = await db.scalar(
            select(Application).where(Application.user_id == user_id, Application.job_listing_id == listing.id)
            .order_by(Application.created_at).limit(1).with_for_update()
        )
    if application is None:
        application = Application(
            user_id=user_id, job_listing_id=listing.id, status="submitted",
            application_mode="manual_link", submitted_at=submitted_at,
            idempotency_key=f"google:{user_id}:{key}",
        )
        db.add(application)
    elif not application.submitted_at and application.status in {"prepared", "pending_approval", "manual_required", "failed"}:
        application.submitted_at = submitted_at
        application.status = "submitted"

    await db.flush()
    application_id = application.id
    await db.execute(text("""
        UPDATE saved_google_jobs SET application_id = :application_id
        WHERE user_id = :user_id AND job_key = :key
    """), {**params, "application_id": application_id})
    await db.commit()
    return application_id


async def undo_google_job_applied(db: AsyncSession, user_id: UUID, key: str) -> bool:
    await db.execute(select(func.pg_advisory_xact_lock(682349145)))
    params = {"user_id": user_id, "key": key}
    job = (await db.execute(text("""
        SELECT application_id FROM saved_google_jobs
        WHERE user_id = :user_id AND job_key = :key FOR UPDATE
    """), params)).one_or_none()
    if job is None:
        raise HTTPException(404, "Saved job not found.")
    application_id = job.application_id
    if application_id is None:
        return False

    # Lock the tracker row before checking its state and dependent records.
    await db.execute(select(Application.id).where(
        Application.id == application_id, Application.user_id == user_id,
    ).with_for_update())
    await db.execute(text("""
        UPDATE saved_google_jobs SET application_id = NULL
        WHERE user_id = :user_id AND job_key = :key
    """), params)

    # Remove only an untouched tracker entry created by this exact Google Jobs action.
    deleted = await db.execute(text("""
        DELETE FROM applications AS app
        WHERE app.id = :application_id AND app.user_id = :user_id
          AND app.idempotency_key = :origin AND app.status = 'submitted'
          AND app.updated_at = app.created_at
          AND NOT EXISTS (SELECT 1 FROM saved_google_jobs WHERE application_id = app.id)
          AND NOT EXISTS (SELECT 1 FROM interview_events WHERE application_id = app.id)
          AND NOT EXISTS (SELECT 1 FROM application_answers WHERE application_id = app.id)
          AND NOT EXISTS (SELECT 1 FROM action_required_items WHERE application_id = app.id)
          AND NOT EXISTS (SELECT 1 FROM outreach_messages WHERE application_id = app.id)
        RETURNING app.id
    """), {"application_id": application_id, "user_id": user_id, "origin": f"google:{user_id}:{key}"})
    removed = deleted.scalar_one_or_none() is not None
    await db.commit()
    return not removed
