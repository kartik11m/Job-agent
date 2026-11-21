"""Unit tests for Candidate Profile Completeness scoring."""

try:
    import pytest
except ImportError:
    pytest = None
from app.services.profile import compute_profile_completeness


def test_empty_profile_completeness():
    result = compute_profile_completeness(
        personal=None,
        educations=[],
        experiences=[],
        skills=[],
        preferences=None,
        has_primary_resume=False,
    )
    assert result.overall_percentage == 0
    assert result.is_ready_for_applications is False
    assert len(result.missing_items) > 0


def test_partial_profile_completeness():
    personal = {
        "full_name": "Jane Doe",
        "phone": "+1 555-0199",
        "current_location": "San Francisco, CA",
    }
    educations = [
        {"institution": "UC Berkeley", "degree": "B.S.", "field_of_study": "CS", "graduation_year": 2024}
    ]
    skills = [
        {"name": "Python", "category": "Technical"},
        {"name": "TypeScript", "category": "Technical"},
        {"name": "FastAPI", "category": "Technical"},
    ]

    result = compute_profile_completeness(
        personal=personal,
        educations=educations,
        experiences=[],
        skills=skills,
        preferences=None,
        has_primary_resume=False,
    )

    assert result.overall_percentage > 0
    assert result.breakdown.personal_info > 0
    assert result.breakdown.education == 15
    assert result.breakdown.skills == 20
    assert result.breakdown.experience == 0
    assert result.breakdown.resume == 0


def test_complete_profile_readiness():
    personal = {
        "full_name": "Jane Doe",
        "phone": "+1 555-0199",
        "current_location": "San Francisco, CA",
        "linkedin_url": "https://linkedin.com/in/janedoe",
        "github_url": "https://github.com/janedoe",
    }
    educations = [
        {"institution": "UC Berkeley", "degree": "B.S.", "field_of_study": "CS", "graduation_year": 2024}
    ]
    experiences = [
        {"company_name": "Acme Inc", "title": "Software Engineer", "employment_type": "Full-time", "start_date": "2023-01-01", "is_current": True}
    ]
    skills = [
        {"name": "Python", "category": "Technical"},
        {"name": "TypeScript", "category": "Technical"},
        {"name": "React", "category": "Technical"},
    ]
    preferences = {
        "job_titles": ["Software Engineer"],
        "locations": ["San Francisco, CA"],
        "work_modes": ["Remote", "Hybrid"],
    }

    result = compute_profile_completeness(
        personal=personal,
        educations=educations,
        experiences=experiences,
        skills=skills,
        preferences=preferences,
        has_primary_resume=True,
    )

    assert result.overall_percentage >= 75
    assert result.is_ready_for_applications is True
