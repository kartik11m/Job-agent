"""Unit tests for Cover Letter, Cold Email, and LinkedIn Note generation."""

try:
    import pytest
except ImportError:
    class _MockPytest:
        class mark:
            @staticmethod
            def asyncio(f):
                return f
    pytest = _MockPytest()
from app.services.ai_provider import MockAIProvider


@pytest.mark.asyncio
async def test_mock_cover_letter_generation():
    provider = MockAIProvider()
    profile_data = {
        "full_name": "Marcus Vance",
        "skills": ["Python", "FastAPI", "React", "PostgreSQL"],
    }
    letter = await provider.generate_cover_letter(
        job_title="Backend Developer",
        company_name="Acme Corp",
        job_description="Seeking a backend developer proficient in Python and FastAPI.",
        profile_data=profile_data,
    )

    assert "Acme Corp" in letter
    assert "Backend Developer" in letter
    assert "Marcus Vance" in letter
    assert "Python" in letter


@pytest.mark.asyncio
async def test_mock_outreach_email_generation():
    provider = MockAIProvider()
    profile_data = {
        "full_name": "Elena Rostova",
        "skills": ["TypeScript", "Next.js"],
    }
    result = await provider.generate_outreach_email(
        recruiter_name="David Miller",
        recruiter_role="Senior Tech Recruiter",
        company_name="Vercel",
        job_title="Frontend Architect",
        profile_data=profile_data,
    )

    assert "subject" in result
    assert "body" in result
    assert "David" in result["body"]
    assert "Elena Rostova" in result["body"]
    assert "Vercel" in result["subject"]


@pytest.mark.asyncio
async def test_mock_linkedin_note_character_constraint():
    provider = MockAIProvider()
    profile_data = {"full_name": "Elena Rostova"}
    note = await provider.generate_linkedin_note(
        recruiter_name="David Miller",
        company_name="Vercel",
        job_title="Frontend Architect",
        profile_data=profile_data,
    )

    # LinkedIn connection request note limit is strictly 300 characters
    assert len(note) <= 300
    assert "David" in note
    assert "Vercel" in note
