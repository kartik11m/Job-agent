from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class AuditLogResponse(BaseModel):
    id: UUID
    user_id: UUID | None = None
    action: str
    actor_type: str
    details: dict[str, Any]
    ip_address: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AuditListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[AuditLogResponse]


class AuditSummaryResponse(BaseModel):
    total_events: int
    events_last_24h: int
    action_breakdown: dict[str, int]
    actor_breakdown: dict[str, int]
