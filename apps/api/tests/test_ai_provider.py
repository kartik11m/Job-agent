"""Unit tests for the AI Provider protocol and MockAIProvider implementation."""

try:
    import pytest
except ImportError:
    class _MockPytest:
        class mark:
            @staticmethod
            def asyncio(f):
                return f
    pytest = _MockPytest()
from app.services.ai_provider import MockAIProvider, JobRequirements


@pytest.mark.asyncio
async def test_mock_embedding_shape_and_magnitude():
    provider = MockAIProvider()
    embedding = await provider.generate_embedding("Senior Full-Stack Engineer with Python and React")

    assert len(embedding) == 1536
    # Vector magnitude should be approximately 1.0 (normalized)
    magnitude = sum(x * x for x in embedding) ** 0.5
    assert 0.99 <= magnitude <= 1.01


@pytest.mark.asyncio
async def test_mock_analyze_job_requirements():
    provider = MockAIProvider()
    job_desc = """
    We are looking for a Senior Software Engineer with at least 5 years of experience.
    Must be proficient in Python, FastAPI, Docker, and PostgreSQL. Bachelor's in CS preferred.
    """
    reqs = await provider.analyze_job_requirements(job_desc)

    assert isinstance(reqs, JobRequirements)
    assert "python" in [s.lower() for s in reqs.required_skills]
    assert "fastapi" in [s.lower() for s in reqs.required_skills]


@pytest.mark.asyncio
async def test_mock_compute_match():
    provider = MockAIProvider()
    profile_summary = "Full-Stack Engineer skilled in Python, React, and PostgreSQL with 3 years of experience."
    job_desc = "Seeking a developer skilled in Python, React, and Redis."
    profile_skills = ["Python", "React", "PostgreSQL"]
    job_requirements = JobRequirements(
        required_skills=["Python", "React", "Redis"],
        min_years_experience=2.0,
    )
    preferences = {"work_modes": ["Remote"]}

    match = await provider.compute_match(
        profile_summary=profile_summary,
        job_description=job_desc,
        profile_skills=profile_skills,
        job_requirements=job_requirements,
        preferences=preferences,
    )

    assert match.overall_score >= 60
    assert "Python" in match.matched_skills or "python" in match.matched_skills
    assert "Redis" in match.missing_skills or "redis" in match.missing_skills
    assert match.eligibility_status in ("eligible", "review")


@pytest.mark.asyncio
async def test_mock_zero_hallucination_answer():
    provider = MockAIProvider()
    verified_profile = {"full_name": "Alex Smith", "skills": ["Python"]}
    question = "Do you have 10 years of Kubernetes experience?"

    answer = await provider.generate_application_answer(question, verified_profile)
    assert isinstance(answer, str)
    assert len(answer) > 0
    # Confirms it explicitly mentions candidate's verified profile
    assert "Alex Smith" in answer or "verified profile" in answer
