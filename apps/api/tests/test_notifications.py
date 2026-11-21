"""Unit tests for In-App Notifications Schema and Utilities."""

import uuid
from app.schemas.notification import NotificationCreate, NotificationResponse


def test_notification_create_schema():
    payload = NotificationCreate(
        title="Application Submitted ✓",
        message="Your application to Acme Corp was submitted successfully.",
        type="application_update",
        link_url="/applications",
    )
    assert payload.title == "Application Submitted ✓"
    assert payload.type == "application_update"
    assert payload.link_url == "/applications"


def test_notification_response_schema():
    u_id = uuid.uuid4()
    n_id = uuid.uuid4()
    resp = NotificationResponse(
        id=n_id,
        user_id=u_id,
        title="🎯 3 New Job Matches Found",
        message="New matching positions found matching your preferences.",
        type="job_match",
        link_url="/matches",
        is_read=False,
        created_at="2026-11-22T00:00:00Z",
    )
    assert resp.is_read is False
    assert resp.type == "job_match"
    assert resp.id == n_id
