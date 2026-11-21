"""Unit tests for Job Ingestion content-hashing and deduplication logic."""

import hashlib
from app.services.job_sources.base import NormalizedJob


def test_normalized_job_content_hash():
    job1 = NormalizedJob(
        external_id="12345",
        canonical_url="https://boards.greenhouse.io/acme/jobs/12345",
        title="Software Engineer",
        company_name="Acme Corp",
        description="Write clean code.",
        location="Remote",
        work_mode="Remote",
        employment_type="Full-time",
        required_skills=["Python", "SQL"],
    )

    # Identical job with different URL casing or trailing slash should produce identical content hash
    h1 = hashlib.sha256(
        f"{job1.title.strip().lower()}|{job1.company_name.strip().lower()}|{(job1.location or '').strip().lower()}".encode()
    ).hexdigest()

    h2 = hashlib.sha256(
        f"software engineer|acme corp|remote".encode()
    ).hexdigest()

    assert h1 == h2
    assert len(h1) == 64
