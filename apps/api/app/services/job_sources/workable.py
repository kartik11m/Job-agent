import asyncio
import json
import re
from html import unescape
from urllib.request import Request, urlopen

from app.services.job_sources.base import JobSearchQuery, NormalizedJob, PlatformCapabilities
from app.services.job_sources.greenhouse import extract_skills_from_text


class WorkableAdapter:
    name = "Workable Public Jobs"
    source_type = "ats_workable"

    def __init__(self, board_tokens: list[str] | None = None):
        self.board_tokens = board_tokens or ["gsstech-group", "prox-works"]

    def capabilities(self) -> PlatformCapabilities:
        return PlatformCapabilities()

    def _fetch_board(self, token: str) -> list[NormalizedJob]:
        if not isinstance(token, str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", token):
            return []
        request = Request(f"https://www.workable.com/api/accounts/{token}?details=true",
                          headers={"Accept": "application/json"})
        with urlopen(request, timeout=5) as response:
            board = json.load(response)

        jobs = []
        for entry in board.get("jobs", []):
            shortcode = entry.get("shortcode") or ""
            title = entry.get("title")
            if not re.fullmatch(r"[A-Za-z0-9]+", shortcode) or not title:
                continue
            description = unescape(re.sub(r"<[^>]+>", " ", entry.get("description") or ""))
            location = entry.get("location") or {}
            workplace = entry.get("workplace") or location.get("workplace_type")
            mode = {"remote": "Remote", "hybrid": "Hybrid"}.get(workplace, "On-site")
            if not workplace and location.get("telecommuting"):
                mode = "Remote"
            location_name = location.get("location_str") or ", ".join(
                part for part in (location.get("city"), location.get("region"), location.get("country")) if part
            )
            jobs.append(NormalizedJob(
                external_id=f"workable_{token}_{shortcode.lower()}",
                canonical_url=f"https://apply.workable.com/{token}/j/{shortcode}/",
                title=title,
                company_name=board.get("name") or token,
                description=description.strip(),
                location=location_name or None,
                work_mode=mode,
                employment_type=entry.get("employment_type") or "Full-time",
                required_skills=extract_skills_from_text(f"{title} {description}"),
                raw_data={"board": token, "shortcode": shortcode},
            ))
        return jobs

    async def fetch_jobs(self, query: JobSearchQuery | None = None) -> list[NormalizedJob]:
        boards = await asyncio.gather(
            *(asyncio.to_thread(self._fetch_board, token) for token in self.board_tokens),
            return_exceptions=True,
        )
        return [job for board in boards if isinstance(board, list) for job in board]
