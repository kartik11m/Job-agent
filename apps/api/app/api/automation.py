"""
Automation & Scheduler API Endpoints.
"""

from typing import Any
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db import User
from app.dependencies import get_current_user
from app.services.scheduler import scheduler_instance

router = APIRouter(prefix="/automation", tags=["Automation"])


class SchedulerStatusResponse(BaseModel):
    is_running: bool
    interval_seconds: int
    auto_matching_enabled: bool
    last_run_at: str | None
    last_run_summary: dict[str, Any] | None


class SchedulerConfigRequest(BaseModel):
    is_running: bool | None = None
    interval_seconds: int | None = None
    auto_matching_enabled: bool | None = None


@router.get("/status", response_model=SchedulerStatusResponse)
async def get_scheduler_status():
    return SchedulerStatusResponse(
        is_running=scheduler_instance.is_running,
        interval_seconds=scheduler_instance.interval_seconds,
        auto_matching_enabled=scheduler_instance.auto_matching_enabled,
        last_run_at=scheduler_instance.last_run_at.isoformat() if scheduler_instance.last_run_at else None,
        last_run_summary=scheduler_instance.last_run_summary,
    )


@router.post("/trigger")
async def trigger_cycle_now(
    request: Request,
    user: User = Depends(get_current_user),
):
    """Triggers an immediate discovery + matching cycle."""
    session_factory = async_sessionmaker(request.app.state.db, expire_on_commit=False)
    summary = await scheduler_instance.execute_cycle(session_factory, user_id=user.id)
    return summary


@router.post("/config", response_model=SchedulerStatusResponse)
async def configure_scheduler(
    request: Request,
    payload: SchedulerConfigRequest,
):
    session_factory = async_sessionmaker(request.app.state.db, expire_on_commit=False)

    if payload.interval_seconds is not None:
        scheduler_instance.interval_seconds = max(300, payload.interval_seconds)  # Minimum 5 mins

    if payload.auto_matching_enabled is not None:
        scheduler_instance.auto_matching_enabled = payload.auto_matching_enabled

    if payload.is_running is not None:
        if payload.is_running and not scheduler_instance.is_running:
            scheduler_instance.start(session_factory)
        elif not payload.is_running and scheduler_instance.is_running:
            scheduler_instance.stop()

    return await get_scheduler_status()
