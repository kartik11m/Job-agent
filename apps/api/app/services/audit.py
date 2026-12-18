"""Audit and Platform Compliance Logging Service."""

from typing import Any
from uuid import UUID, uuid4
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import AuditLog


async def record_audit_event(
    db: AsyncSession,
    action: str,
    entity_type: str,
    actor_type: str = "user",
    user_id: UUID | None = None,
    details: dict[str, Any] | None = None,
    entity_id: UUID | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Records a tamper-evident audit event in the database."""
    log_entry = AuditLog(
        id=uuid4(),
        user_id=user_id,
        action=action,
        actor_type=actor_type,
        entity_type=entity_type,
        entity_id=entity_id,
        audit_metadata=details or {},
        ip_address=ip_address,
    )
    db.add(log_entry)
    await db.commit()
    await db.refresh(log_entry)
    return log_entry
