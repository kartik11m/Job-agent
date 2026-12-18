"""
Matching Engine — hybrid deterministic + AI match scorer.

Score formula:
  overall = 0.35 × skills + 0.20 × experience + 0.15 × education
          + 0.15 × preference + 0.10 × location + 0.05 × compensation

Hard gate: a mandatory requirement not met marks the job INELIGIBLE
regardless of semantic similarity score.
"""
from __future__ import annotations

from dataclasses import asdict
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import (
    CandidateProfile,
    Experience,
    JobListing,
    JobSource,
    JobPreference,
    Resume,
    Skill,
    User,
)
from app.services.ai_provider import AIProvider, JobRequirements, MatchExplanation, get_ai_provider


# ---------------------------------------------------------------------------
# Profile summary builder
# ---------------------------------------------------------------------------

async def build_profile_summary(
    user_id: UUID, db: AsyncSession, *, resume_character_limit: int = 1500
) -> tuple[str, list[str]]:
    """Return a text summary and skill list for the candidate."""
    profile_q = select(CandidateProfile).where(CandidateProfile.user_id == user_id)
    profile = (await db.execute(profile_q)).scalar_one_or_none()

    skills_q = select(Skill).where(Skill.profile_id == profile.id) if profile else None
    skills: list[Skill] = []
    if skills_q is not None:
        skills = list((await db.execute(skills_q)).scalars().all())

    exp_q = select(Experience).where(Experience.profile_id == profile.id) if profile else None
    experiences: list[Experience] = []
    if exp_q is not None:
        experiences = list((await db.execute(exp_q)).scalars().all())

    # Build text summary
    parts: list[str] = []
    if profile:
        if profile.full_name:
            parts.append(f"Candidate: {profile.full_name}")
        if profile.employment_status:
            parts.append(f"Status: {profile.employment_status}")
        if profile.current_location:
            parts.append(f"Location: {profile.current_location}")

    if skills:
        skill_names = [s.name for s in skills]
        parts.append(f"Skills: {', '.join(skill_names)}")

    if experiences:
        for exp in experiences[:3]:
            duration = "current" if exp.is_current else str(exp.end_date or "")
            parts.append(f"Experience: {exp.title} at {exp.company_name} ({exp.start_date} – {duration})")

    # Include primary resume text excerpt
    resume_q = select(Resume).where(
        Resume.user_id == user_id, Resume.is_primary == True  # noqa: E712
    )
    primary_resume = (await db.execute(resume_q)).scalar_one_or_none()
    if primary_resume and primary_resume.extracted_text:
        parts.append("Primary resume:\n" + primary_resume.extracted_text[:resume_character_limit])

    skill_names_list = [s.name for s in skills]
    return "\n".join(parts), skill_names_list


# ---------------------------------------------------------------------------
# Embedding helpers
# ---------------------------------------------------------------------------

async def embed_resume_if_needed(user_id: UUID, db: AsyncSession, provider: AIProvider) -> None:
    """Generate and store pgvector embedding for the primary resume if not already set."""
    resume_q = select(Resume).where(
        Resume.user_id == user_id, Resume.is_primary == True  # noqa: E712
    )
    resume = (await db.execute(resume_q)).scalar_one_or_none()
    if resume and resume.extracted_text and resume.embedding is None:
        embedding = await provider.generate_embedding(resume.extracted_text[:8000])
        resume.embedding = embedding
        await db.commit()


async def embed_job_if_needed(job: JobListing, db: AsyncSession, provider: AIProvider) -> None:
    """Generate and store pgvector embedding for a job listing if not already set."""
    if job.embedding is None:
        text = f"{job.title} {job.company_name} {job.description}"
        embedding = await provider.generate_embedding(text[:8000])
        job.embedding = embedding
        await db.commit()


# ---------------------------------------------------------------------------
# Core match computation
# ---------------------------------------------------------------------------

async def compute_match_for_job(
    user_id: UUID,
    job_id: UUID,
    db: AsyncSession,
    provider: AIProvider | None = None,
) -> dict:
    """
    Compute a detailed match between a user profile and a specific job listing.
    Returns a dictionary ready for JSON serialization.
    """
    if provider is None:
        provider = get_ai_provider()

    # Load job
    job_q = select(JobListing).where(JobListing.id == job_id)
    job = (await db.execute(job_q)).scalar_one_or_none()
    if not job:
        raise ValueError(f"Job {job_id} not found")

    # Load preferences
    pref_q = select(JobPreference).where(JobPreference.user_id == user_id)
    prefs = (await db.execute(pref_q)).scalar_one_or_none()
    preferences: dict = {}
    if prefs:
        preferences = {
            "job_titles": prefs.job_titles,
            "locations": prefs.locations,
            "work_modes": prefs.work_modes,
            "minimum_salary": float(prefs.minimum_salary) if prefs.minimum_salary else None,
            "minimum_match_score": prefs.minimum_match_score,
        }

    # Build candidate context
    profile_summary, profile_skills = await build_profile_summary(user_id, db)

    # Analyze job requirements
    job_requirements: JobRequirements = await provider.analyze_job_requirements(job.description)

    # Merge requirements with pre-extracted tags
    if job.required_skills:
        combined = list({s.lower() for s in (job_requirements.required_skills + job.required_skills)})
        job_requirements.required_skills = combined

    # Compute match
    match: MatchExplanation = await provider.compute_match(
        profile_summary=profile_summary,
        job_description=job.description,
        profile_skills=profile_skills,
        job_requirements=job_requirements,
        preferences=preferences,
    )

    # Build result dict
    return {
        "job_id": str(job_id),
        "user_id": str(user_id),
        "job_title": job.title,
        "company_name": job.company_name,
        "canonical_url": job.canonical_url,
        "work_mode": job.work_mode,
        "location": job.location,
        "overall_score": match.overall_score,
        "skills_score": match.skills_score,
        "experience_score": match.experience_score,
        "education_score": match.education_score,
        "preference_score": match.preference_score,
        "location_score": match.location_score,
        "compensation_score": match.compensation_score,
        "matched_skills": match.matched_skills,
        "missing_skills": match.missing_skills,
        "eligibility_status": match.eligibility_status,
        "ineligibility_reasons": match.ineligibility_reasons,
        "explanation_text": match.explanation_text,
        "model_used": match.model_used,
        "meets_minimum_threshold": match.overall_score >= preferences.get("minimum_match_score", 75),
    }


async def batch_match_all_jobs(
    user_id: UUID,
    db: AsyncSession,
    provider: AIProvider | None = None,
    limit: int = 50,
) -> list[dict]:
    """
    Match a user's profile against all discovered job listings.
    Returns sorted list of match results (highest score first).
    """
    if provider is None:
        provider = get_ai_provider()

    # Load all jobs (limit to most recent)
    jobs_q = (
        select(JobListing)
        .where(JobListing.source.has(JobSource.source_type != "chrome_history"))
        .order_by(JobListing.created_at.desc())
        .limit(limit)
    )
    jobs = list((await db.execute(jobs_q)).scalars().all())

    results: list[dict] = []
    for job in jobs:
        try:
            match_result = await compute_match_for_job(user_id, job.id, db, provider)
            results.append(match_result)
        except Exception as e:
            results.append({
                "job_id": str(job.id),
                "job_title": job.title,
                "company_name": job.company_name,
                "canonical_url": job.canonical_url,
                "overall_score": 0,
                "eligibility_status": "error",
                "explanation_text": f"Match computation failed: {e}",
                "matched_skills": [],
                "missing_skills": [],
            })

    # Sort by score descending
    results.sort(key=lambda x: x.get("overall_score", 0), reverse=True)
    return results
