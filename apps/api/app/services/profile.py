from typing import Any
from app.db import CandidateProfile, JobPreference, Resume
from app.schemas.profile import CompletenessBreakdown, ProfileCompletenessResponse


def compute_profile_completeness(
    profile: CandidateProfile | None,
    preferences: JobPreference | None,
    resumes: list[Resume],
) -> ProfileCompletenessResponse:
    missing: list[str] = []

    # 1. Personal Information (Weight: 20%)
    personal_score = 0.0
    if profile:
        if profile.full_name:
            personal_score += 5.0
        else:
            missing.append("Missing: Full name")

        if profile.phone:
            personal_score += 5.0
        else:
            missing.append("Missing: Phone number")

        if profile.current_location:
            personal_score += 5.0
        else:
            missing.append("Missing: Current location")

        if profile.linkedin_url or profile.github_url or profile.portfolio_url:
            personal_score += 5.0
        else:
            missing.append("Missing: At least one professional link (LinkedIn / GitHub / Portfolio)")
    else:
        missing.append("Missing: Personal details")

    # 2. Education (Weight: 15%)
    education_score = 0.0
    if profile and profile.educations and len(profile.educations) > 0:
        education_score = 15.0
    else:
        missing.append("Missing: Education details (degree and institution)")

    # 3. Experience (Weight: 20%)
    experience_score = 0.0
    if profile and profile.experiences and len(profile.experiences) > 0:
        experience_score = 20.0
    elif profile and profile.employment_status in ("Student", "Fresher", "Entry-level"):
        # If student/fresher without formal experience, give partial credit if projects are mentioned
        experience_score = 15.0
    else:
        missing.append("Missing: Work or internship experience")

    # 4. Skills (Weight: 20%)
    skills_score = 0.0
    if profile and profile.skills:
        skill_count = len(profile.skills)
        if skill_count >= 5:
            skills_score = 20.0
        elif skill_count >= 3:
            skills_score = 15.0
        elif skill_count >= 1:
            skills_score = 10.0
            missing.append("Missing: Add at least 3-5 technical skills for effective job matching")
        else:
            missing.append("Missing: Technical skills")
    else:
        missing.append("Missing: Technical skills")

    # 5. Job Preferences (Weight: 15%)
    pref_score = 0.0
    if preferences:
        if preferences.job_titles and len(preferences.job_titles) > 0:
            pref_score += 5.0
        else:
            missing.append("Missing: Preferred job titles")

        if preferences.locations and len(preferences.locations) > 0:
            pref_score += 5.0
        else:
            missing.append("Missing: Preferred job locations")

        if preferences.work_modes and len(preferences.work_modes) > 0:
            pref_score += 5.0
        else:
            missing.append("Missing: Work modes (Remote, Hybrid, On-site)")
    else:
        missing.append("Missing: Job search preferences")

    # 6. Resume (Weight: 10%)
    resume_score = 0.0
    if resumes and len(resumes) > 0:
        resume_score = 10.0
    else:
        missing.append("Missing: Resume upload (PDF or DOCX)")

    total_percentage = round(
        personal_score + education_score + experience_score + skills_score + pref_score + resume_score,
        1,
    )

    breakdown = CompletenessBreakdown(
        personal_info=personal_score,
        education=education_score,
        experience=experience_score,
        skills=skills_score,
        preferences=pref_score,
        resume=resume_score,
    )

    return ProfileCompletenessResponse(
        overall_percentage=min(total_percentage, 100.0),
        breakdown=breakdown,
        missing_items=missing,
        is_ready_for_applications=(total_percentage >= 70.0 and resume_score > 0),
    )
