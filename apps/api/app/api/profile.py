from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db import (
    CandidateProfile,
    Education,
    Experience,
    JobPreference,
    Resume,
    Skill,
    User,
)
from app.dependencies import get_current_user, get_db
from app.schemas.profile import (
    EducationCreate,
    EducationResponse,
    ExperienceCreate,
    ExperienceResponse,
    FullCandidateProfileResponse,
    JobPreferenceResponse,
    JobPreferenceUpdate,
    PersonalProfileUpdate,
    ProfileCompletenessResponse,
    SkillCreate,
    SkillResponse,
)
from app.services.profile import compute_profile_completeness

router = APIRouter(prefix="/profile", tags=["Profile"])


async def _get_or_create_profile(user_id: UUID, db: AsyncSession) -> CandidateProfile:
    query = (
        select(CandidateProfile)
        .where(CandidateProfile.user_id == user_id)
        .options(
            selectinload(CandidateProfile.educations),
            selectinload(CandidateProfile.experiences),
            selectinload(CandidateProfile.skills),
        )
    )
    result = await db.execute(query)
    profile = result.scalar_one_or_none()

    if profile is None:
        profile = CandidateProfile(user_id=user_id)
        db.add(profile)
        await db.commit()
        await db.refresh(profile)
        # re-query with options
        result = await db.execute(query)
        profile = result.scalar_one()

    return profile


async def _get_or_create_preferences(user_id: UUID, db: AsyncSession) -> JobPreference:
    query = select(JobPreference).where(JobPreference.user_id == user_id)
    result = await db.execute(query)
    prefs = result.scalar_one_or_none()

    if prefs is None:
        prefs = JobPreference(user_id=user_id)
        db.add(prefs)
        await db.commit()
        await db.refresh(prefs)

    return prefs


@router.get("", response_model=FullCandidateProfileResponse)
async def get_profile(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve the full candidate profile including educations, experiences, and skills."""
    return await _get_or_create_profile(user.id, db)


@router.put("/personal", response_model=FullCandidateProfileResponse)
async def update_personal_profile(
    payload: PersonalProfileUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update personal and professional contact details."""
    profile = await _get_or_create_profile(user.id, db)

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)

    # Re-calculate completeness
    prefs = await _get_or_create_preferences(user.id, db)
    resumes_query = select(Resume).where(Resume.user_id == user.id)
    resumes = list((await db.execute(resumes_query)).scalars().all())
    completeness = compute_profile_completeness(profile, prefs, resumes)
    profile.profile_completeness = completeness.overall_percentage

    await db.commit()
    await db.refresh(profile)
    return profile


@router.post("/education", response_model=EducationResponse, status_code=status.HTTP_201_CREATED)
async def add_education(
    payload: EducationCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add an education record to the candidate profile."""
    profile = await _get_or_create_profile(user.id, db)
    education = Education(profile_id=profile.id, **payload.model_dump())
    db.add(education)
    await db.commit()
    await db.refresh(education)
    return education


@router.delete("/education/{education_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_education(
    education_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete an education record."""
    profile = await _get_or_create_profile(user.id, db)
    query = select(Education).where(Education.id == education_id, Education.profile_id == profile.id)
    education = (await db.execute(query)).scalar_one_or_none()
    if not education:
        raise HTTPException(status_code=404, detail="Education record not found")
    await db.delete(education)
    await db.commit()


@router.post("/experience", response_model=ExperienceResponse, status_code=status.HTTP_201_CREATED)
async def add_experience(
    payload: ExperienceCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add a work or internship experience record."""
    profile = await _get_or_create_profile(user.id, db)
    experience = Experience(profile_id=profile.id, **payload.model_dump())
    db.add(experience)
    await db.commit()
    await db.refresh(experience)
    return experience


@router.delete("/experience/{experience_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_experience(
    experience_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete an experience record."""
    profile = await _get_or_create_profile(user.id, db)
    query = select(Experience).where(
        Experience.id == experience_id, Experience.profile_id == profile.id
    )
    experience = (await db.execute(query)).scalar_one_or_none()
    if not experience:
        raise HTTPException(status_code=404, detail="Experience record not found")
    await db.delete(experience)
    await db.commit()


@router.post("/skills", response_model=SkillResponse, status_code=status.HTTP_201_CREATED)
async def add_skill(
    payload: SkillCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add a technical skill to the candidate profile."""
    profile = await _get_or_create_profile(user.id, db)
    skill = Skill(profile_id=profile.id, **payload.model_dump())
    db.add(skill)
    await db.commit()
    await db.refresh(skill)
    return skill


@router.delete("/skills/{skill_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_skill(
    skill_id: UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a skill."""
    profile = await _get_or_create_profile(user.id, db)
    query = select(Skill).where(Skill.id == skill_id, Skill.profile_id == profile.id)
    skill = (await db.execute(query)).scalar_one_or_none()
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found")
    await db.delete(skill)
    await db.commit()


@router.get("/preferences", response_model=JobPreferenceResponse)
async def get_preferences(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get candidate job search preferences."""
    return await _get_or_create_preferences(user.id, db)


@router.put("/preferences", response_model=JobPreferenceResponse)
async def update_preferences(
    payload: JobPreferenceUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update job search preferences (titles, locations, salary, match threshold)."""
    prefs = await _get_or_create_preferences(user.id, db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(prefs, field, value)
    await db.commit()
    await db.refresh(prefs)
    return prefs


@router.get("/completeness", response_model=ProfileCompletenessResponse)
async def get_completeness(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Calculate profile completeness and retrieve a checklist of missing items."""
    profile = await _get_or_create_profile(user.id, db)
    prefs = await _get_or_create_preferences(user.id, db)
    resumes_query = select(Resume).where(Resume.user_id == user.id)
    resumes = list((await db.execute(resumes_query)).scalars().all())

    return compute_profile_completeness(profile, prefs, resumes)
