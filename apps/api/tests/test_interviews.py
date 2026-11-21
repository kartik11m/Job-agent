"""
tests/test_interviews.py — Test suite for Application Timeline & Interview Activity Tracker (Phase 24).

Validates:
  1. InterviewEventCreate schema validation (scheduled_at, duration_minutes, round_name).
  2. InterviewEventUpdate schema partial updating.
  3. InterviewEventResponse serialization.
  4. ApplicationStatusTransition schema validation.
  5. ApplicationStats schema with interview, offer, and rejection counts.

Run:
  python apps/api/tests/test_interviews.py
"""

from datetime import datetime, timezone
import os
import sys
from uuid import uuid4

API_DIR = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, API_DIR)

try:
    import pytest
    HAS_PYTEST = True
except ImportError:
    HAS_PYTEST = False


def test_interview_create_schema():
    from app.schemas.application import InterviewEventCreate

    now = datetime.now(timezone.utc)
    event = InterviewEventCreate(
        round_name="System Architecture Round",
        round_type="system_design",
        scheduled_at=now,
        duration_minutes=60,
        interviewer_names="Alice (Staff Eng)",
        meeting_url="https://meet.google.com/xyz-uvw-rst",
        notes="Prepare distributed systems notes and rate limiting discussion.",
        status="scheduled",
    )
    assert event.round_name == "System Architecture Round"
    assert event.duration_minutes == 60
    assert event.round_type == "system_design"
    print("  interview_create_schema: PASS")


def test_interview_update_schema():
    from app.schemas.application import InterviewEventUpdate

    update = InterviewEventUpdate(
        status="completed",
        notes="Went great! Waiting for recruiter feedback on team match.",
    )
    assert update.status == "completed"
    assert update.round_name is None, "Unspecified fields should be None"
    print("  interview_update_schema: PASS")


def test_interview_response_serialization():
    from app.schemas.application import InterviewEventResponse

    now = datetime.now(timezone.utc)
    res = InterviewEventResponse(
        id=uuid4(),
        application_id=uuid4(),
        round_name="Coding & Data Structures",
        round_type="technical",
        scheduled_at=now,
        duration_minutes=45,
        interviewer_names="Bob Smith",
        meeting_url="https://zoom.us/j/123456",
        notes="LeetCode medium practice",
        status="scheduled",
        created_at=now,
        updated_at=now,
    )
    assert res.round_name == "Coding & Data Structures"
    assert res.duration_minutes == 45
    assert str(res.meeting_url).startswith("https://zoom.us")
    print("  interview_response_serialization: PASS")


def test_application_status_transition():
    from app.schemas.application import ApplicationStatusTransition

    transition = ApplicationStatusTransition(
        status="interviewing",
        notes="Recruiter reached out on LinkedIn, scheduling round 1.",
    )
    assert transition.status == "interviewing"
    assert "LinkedIn" in transition.notes
    print("  application_status_transition: PASS")


def test_application_stats_includes_interviewing():
    from app.schemas.application import ApplicationStats

    stats = ApplicationStats(
        total=15,
        prepared=3,
        pending_approval=2,
        submitting=1,
        submitted=5,
        failed=1,
        cancelled=1,
        manual_required=2,
        interviewing=4,
        offered=1,
        rejected=2,
    )
    assert stats.total == 15
    assert stats.interviewing == 4
    assert stats.offered == 1
    assert stats.rejected == 2
    print("  application_stats_includes_interviewing: PASS")


if __name__ == "__main__":
    tests = [
        test_interview_create_schema,
        test_interview_update_schema,
        test_interview_response_serialization,
        test_application_status_transition,
        test_application_stats_includes_interviewing,
    ]

    passed = 0
    failed = 0
    for t in tests:
        try:
            t()
            passed += 1
        except Exception as e:
            print(f"  ❌  {t.__name__}: {e}")
            failed += 1

    print(f"\n{'='*50}")
    print(f"Interview tests: {passed} passed, {failed} failed")
    if failed:
        sys.exit(1)
