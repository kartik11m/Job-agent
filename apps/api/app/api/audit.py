from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import AuditLog, User
from app.dependencies import get_current_user, get_db
from app.schemas.audit import AuditListResponse, AuditLogResponse, AuditSummaryResponse

router = APIRouter(prefix="/audit", tags=["Audit & Compliance"])


@router.get("", response_model=AuditListResponse)
async def list_audit_logs(
    action: str | None = Query(None, description="Filter by action name e.g. application.submitted"),
    actor_type: str | None = Query(None, description="Filter by actor type: user, worker, system"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List paginated audit log entries for the current user and system actions."""
    base_filter = [
        (AuditLog.user_id == user.id) | (AuditLog.user_id.is_(None))
    ]

    if action:
        base_filter.append(AuditLog.action.ilike(f"%{action}%"))
    if actor_type:
        base_filter.append(AuditLog.actor_type == actor_type)

    # Count total
    count_stmt = select(func.count(AuditLog.id)).where(*base_filter)
    total_count = (await db.execute(count_stmt)).scalar() or 0

    # Fetch rows
    stmt = (
        select(AuditLog)
        .where(*base_filter)
        .order_by(AuditLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    rows = (await db.execute(stmt)).scalars().all()

    return AuditListResponse(
        total=total_count,
        page=page,
        page_size=page_size,
        items=list(rows),
    )


@router.get("/summary", response_model=AuditSummaryResponse)
async def get_audit_summary(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve compliance summary metrics including 24-hour activity and action distributions."""
    user_filter = (AuditLog.user_id == user.id) | (AuditLog.user_id.is_(None))

    # Total events
    total_events = (
        await db.execute(select(func.count(AuditLog.id)).where(user_filter))
    ).scalar() or 0

    # Events in last 24h
    cutoff = datetime.now(tz=timezone.utc) - timedelta(hours=24)
    events_24h = (
        await db.execute(
            select(func.count(AuditLog.id)).where(user_filter, AuditLog.created_at >= cutoff)
        )
    ).scalar() or 0

    # Action breakdown
    action_stmt = (
        select(AuditLog.action, func.count(AuditLog.id))
        .where(user_filter)
        .group_by(AuditLog.action)
        .order_by(func.count(AuditLog.id).desc())
        .limit(10)
    )
    action_rows = (await db.execute(action_stmt)).all()
    action_breakdown = {row[0]: row[1] for row in action_rows}

    # Actor breakdown
    actor_stmt = (
        select(AuditLog.actor_type, func.count(AuditLog.id))
        .where(user_filter)
        .group_by(AuditLog.actor_type)
    )
    actor_rows = (await db.execute(actor_stmt)).all()
    actor_breakdown = {row[0]: row[1] for row in actor_rows}

    return AuditSummaryResponse(
        total_events=total_events,
        events_last_24h=events_24h,
        action_breakdown=action_breakdown,
        actor_breakdown=actor_breakdown,
    )
