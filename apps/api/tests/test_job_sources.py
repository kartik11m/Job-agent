"""Unit tests for Job Sources configuration and dynamic adapter resolution."""

import uuid
from app.schemas.job import JobSourceCreate, JobSourceResponse, JobSourceUpdate
from app.services.ingestion import compute_job_hash


def test_job_source_create_schema():
    payload = JobSourceCreate(
        name="Stripe Career Board",
        source_type="ats_greenhouse",
        capabilities={"board_tokens": ["stripe"]},
        is_enabled=True,
    )
    assert payload.name == "Stripe Career Board"
    assert payload.source_type == "ats_greenhouse"
    assert payload.capabilities["board_tokens"] == ["stripe"]
    assert payload.is_enabled is True


def test_job_source_update_schema():
    payload = JobSourceUpdate(
        name="Updated Name",
        is_enabled=False,
    )
    assert payload.name == "Updated Name"
    assert payload.is_enabled is False
    assert payload.capabilities is None


def test_job_source_response_schema():
    s_id = uuid.uuid4()
    resp = JobSourceResponse(
        id=s_id,
        name="Datadog Greenhouse",
        source_type="ats_greenhouse",
        capabilities={"board_tokens": ["datadog"]},
        is_enabled=True,
        job_count=42,
    )
    assert resp.id == s_id
    assert resp.job_count == 42


def test_compute_job_hash_deterministic():
    h1 = compute_job_hash("Datadog", "Senior Python Engineer", "Build telemetry pipelines with high reliability.")
    h2 = compute_job_hash("datadog  ", "senior python engineer", "Build telemetry pipelines with high reliability. Extra trailing details")
    # First 250 chars of description match
    assert h1 == h2
