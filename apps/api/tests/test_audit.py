"""Unit tests for Audit Trail and Compliance Logging Schemas."""

import uuid
from datetime import datetime, timezone
from app.schemas.audit import AuditListResponse, AuditLogResponse, AuditSummaryResponse


def test_audit_log_response_schema():
    log_id = uuid.uuid4()
    user_id = uuid.uuid4()
    now = datetime.now(tz=timezone.utc)

    resp = AuditLogResponse(
        id=log_id,
        user_id=user_id,
        action="application.submitted",
        actor_type="worker",
        details={"platform": "greenhouse", "application_id": "app_123"},
        ip_address="127.0.0.1",
        created_at=now,
    )

    assert resp.id == log_id
    assert resp.action == "application.submitted"
    assert resp.actor_type == "worker"
    assert resp.details["platform"] == "greenhouse"
    assert resp.ip_address == "127.0.0.1"


def test_audit_summary_response_schema():
    resp = AuditSummaryResponse(
        total_events=142,
        events_last_24h=18,
        action_breakdown={
            "application.prepared": 50,
            "application.submitted": 40,
            "anti_bot.detected": 2,
        },
        actor_breakdown={"user": 60, "worker": 50, "system": 32},
    )

    assert resp.total_events == 142
    assert resp.events_last_24h == 18
    assert resp.action_breakdown["anti_bot.detected"] == 2
    assert resp.actor_breakdown["worker"] == 50


def test_audit_list_response_schema():
    resp = AuditListResponse(
        total=1,
        page=1,
        page_size=25,
        items=[
            AuditLogResponse(
                id=uuid.uuid4(),
                user_id=None,
                action="system.scheduler_cycle",
                actor_type="system",
                details={"jobs_discovered": 12},
                created_at=datetime.now(tz=timezone.utc),
            )
        ],
    )
    assert resp.total == 1
    assert len(resp.items) == 1
    assert resp.items[0].action == "system.scheduler_cycle"
