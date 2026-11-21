"""Unit tests for Resume export schemas and functionality."""

from app.schemas.resume import ResumeExportRequest


def test_resume_export_request_schema():
    payload = ResumeExportRequest(
        markdown="# Software Engineer Resume\n\n- Python, FastAPI, Next.js",
        filename="custom_resume.md",
    )
    assert payload.filename == "custom_resume.md"
    assert "FastAPI" in payload.markdown


def test_resume_export_filename_defaults():
    payload = ResumeExportRequest(
        markdown="# Minimal",
    )
    assert payload.filename == "tailored_resume.md"
