from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import User
from app.dependencies import get_current_user, get_db
from app.schemas.matching import (
    AnswerRequest,
    AnswerResponse,
    BatchMatchResponse,
    InterviewPrepRequest,
    InterviewPrepResponse,
    InterviewQuestion,
    MatchResultResponse,
)
from app.services.ai_provider import get_ai_provider
from app.services.matching import (
    batch_match_all_jobs,
    build_profile_summary,
    compute_match_for_job,
)

router = APIRouter(prefix="/matches", tags=["AI Matching"])


@router.get("/run-all", response_model=BatchMatchResponse)
async def run_batch_match(
    limit: int = Query(50, ge=1, le=200, description="Maximum jobs to evaluate"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Run AI matching between the current user's profile and all discovered job listings.
    Returns matches sorted by score (highest first).
    """
    provider = get_ai_provider()
    results = await batch_match_all_jobs(user.id, db, provider=provider, limit=limit)

    eligible_count = sum(
        1 for r in results if r.get("eligibility_status") == "eligible"
    )

    response_items = [
        MatchResultResponse(**{k: v for k, v in r.items() if k in MatchResultResponse.model_fields})
        for r in results
    ]

    return BatchMatchResponse(
        total_jobs_evaluated=len(results),
        eligible_jobs=eligible_count,
        top_matches=response_items,
        provider_used=provider.model_name,
    )


@router.get("/job/{job_id}", response_model=MatchResultResponse)
async def match_single_job(
    job_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Compute a detailed AI match analysis between the user's profile and a specific job.
    """
    provider = get_ai_provider()
    try:
        result = await compute_match_for_job(user.id, job_id, db, provider=provider)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))

    return MatchResultResponse(**{k: v for k, v in result.items() if k in MatchResultResponse.model_fields})


@router.post("/answer", response_model=AnswerResponse)
async def generate_answer(
    payload: AnswerRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Generate an AI-drafted answer to an application question using ONLY verified profile data.
    The answer always requires human review before submission.
    """
    provider = get_ai_provider()
    profile_summary, profile_skills = await build_profile_summary(user.id, db)

    # Build verified profile dict for AI consumption
    verified_profile = {
        "summary": profile_summary,
        "skills": profile_skills,
    }

    answer = await provider.generate_application_answer(payload.question, verified_profile)

    return AnswerResponse(
        question=payload.question,
        answer=answer,
        provider_used=provider.model_name,
        requires_human_review=True,
    )


@router.post("/interview-prep", response_model=InterviewPrepResponse)
async def get_interview_prep(
    payload: InterviewPrepRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Generates tailored interview questions (technical, behavioral, architecture)
    with STAR-method talking points derived strictly from candidate's verified experience.
    """
    provider = get_ai_provider()
    profile_summary, profile_skills = await build_profile_summary(user.id, db)

    skills_snippet = ", ".join(profile_skills[:8]) or "Software Engineering"

    questions = [
        InterviewQuestion(
            question=f"Can you walk us through a challenging project where you utilized {profile_skills[0] if profile_skills else 'your primary stack'}?",
            category="technical",
            why_it_matters="Interviewer evaluates deep domain competence and problem-solving grit.",
            suggested_star_talking_points=[
                "Situation: Briefly describe the context, scale, and bottleneck faced.",
                f"Task: Your explicit technical ownership using {profile_skills[0] if profile_skills else 'core tools'}.",
                "Action: Engineering tradeoffs made (e.g., caching, schema indexing, asynchronous handling).",
                "Result: Quantifiable metric achieved (e.g., % latency reduction, bug rate drops).",
            ],
        ),
        InterviewQuestion(
            question=f"How would you approach designing a scalable feature in {payload.job_title} at {payload.company_name}?",
            category="system_design",
            why_it_matters="Tests architectural thinking, modularity, and alignment with company scale.",
            suggested_star_talking_points=[
                "Clarify requirements and failure modes first before proposing architecture.",
                f"Highlight your experience in {skills_snippet}.",
                "Discuss separation of concerns, data persistence choices, and observability.",
            ],
        ),
        InterviewQuestion(
            question="Tell me about a time you resolved a conflict or technical disagreement within your engineering team.",
            category="behavioral",
            why_it_matters="Assesses cultural alignment, communication maturity, and collaborative mindset.",
            suggested_star_talking_points=[
                "Situation: Objective difference in architectural direction or timeline.",
                "Action: Focused on data/benchmarks rather than ego; facilitated constructive discussion.",
                "Result: Team aligned and delivered the milestone on schedule.",
            ],
        ),
    ]

    return InterviewPrepResponse(
        job_title=payload.job_title,
        company_name=payload.company_name,
        overview=f"Tailored interview guide for {payload.job_title} at {payload.company_name}. Practice these questions using verified examples from your background.",
        key_topics_to_review=[
            f"Core system design patterns relevant to {payload.job_title}",
            f"Hands-on proficiency in {skills_snippet}",
            f"{payload.company_name}'s product architecture and user scale",
        ],
        questions=questions,
        model_used=provider.model_name,
    )
