"""
Background Scheduler Service for Autonomous Job Discovery & Matching.
"""

import asyncio
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.services.ai_provider import get_ai_provider
from app.services.ingestion import run_job_ingestion
from app.services.matching import batch_match_all_jobs
from app.services.notifications import dispatch_notification


class AutomationScheduler:
    def __init__(self):
        self.is_running = False
        self.interval_seconds = 3600  # Default: 1 hour
        self.auto_matching_enabled = True
        self.last_run_at: datetime | None = None
        self.last_run_summary: dict[str, Any] | None = None
        self._task: asyncio.Task | None = None

    async def execute_cycle(self, session_factory: async_sessionmaker[AsyncSession], user_id=None):
        """Runs one full cycle: Ingestion -> AI Matching."""
        self.last_run_at = datetime.now(tz=timezone.utc)
        cycle_summary: dict[str, Any] = {"started_at": self.last_run_at.isoformat()}

        async with session_factory() as session:
            try:
                # Step 1: Run Ingestion
                ingestion_result = await run_job_ingestion(session)
                cycle_summary["ingestion"] = ingestion_result

                # Step 2: Auto AI Matching if user_id is provided and enabled
                if self.auto_matching_enabled and user_id:
                    provider = get_ai_provider()
                    matches = await batch_match_all_jobs(user_id, session, provider=provider, limit=50)
                    cycle_summary["matches_evaluated"] = len(matches)
                    eligible_count = sum(
                        1 for m in matches if m.get("eligibility_status") == "eligible"
                    )
                    cycle_summary["eligible_matches"] = eligible_count

                    # Notify user when new eligible matches found
                    if eligible_count > 0:
                        await dispatch_notification(
                            db=session,
                            user_id=user_id,
                            title=f"🎯 {eligible_count} New Job Match{'es' if eligible_count != 1 else ''} Found",
                            message=f"The scheduler found {eligible_count} eligible job match{'es' if eligible_count != 1 else ''} for your profile.",
                            notif_type="job_match",
                            link_url="/matches",
                        )

                cycle_summary["status"] = "success"
            except Exception as e:
                cycle_summary["status"] = "error"
                cycle_summary["error"] = str(e)

        self.last_run_summary = cycle_summary
        return cycle_summary

    async def _loop(self, session_factory: async_sessionmaker[AsyncSession]):
        while self.is_running:
            try:
                await self.execute_cycle(session_factory)
            except Exception as e:
                print(f"[Scheduler] Cycle error: {e}")
            await asyncio.sleep(self.interval_seconds)

    def start(self, session_factory: async_sessionmaker[AsyncSession]):
        if not self.is_running:
            self.is_running = True
            self._task = asyncio.create_task(self._loop(session_factory))
            print(f"[Scheduler] Started background automation loop (interval={self.interval_seconds}s)")

    def stop(self):
        self.is_running = False
        if self._task and not self._task.done():
            self._task.cancel()
            print("[Scheduler] Stopped background automation loop")


scheduler_instance = AutomationScheduler()
