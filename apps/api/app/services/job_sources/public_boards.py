import asyncio
import json
import logging
import re
from html import unescape
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from app.services.job_sources.base import JobSearchQuery, NormalizedJob, PlatformCapabilities
from app.services.job_sources.greenhouse import extract_skills_from_text

LOGGER = logging.getLogger(__name__)

BOARD_FEEDS = {
    "ats_lever": ("Lever", "https://api.lever.co/v0/postings/{board}?mode=json"),
    "ats_lever_eu": ("Lever EU", "https://api.eu.lever.co/v0/postings/{board}?mode=json"),
    "ats_ashby": ("Ashby", "https://api.ashbyhq.com/posting-api/job-board/{board}"),
    "ats_smartrecruiters": ("SmartRecruiters", "https://api.smartrecruiters.com/v1/companies/{board}/postings?limit=100&offset={offset}"),
}


class PublicBoardAdapter:
    def __init__(self, source_type: str, board_tokens: list[str]):
        self.source_type = source_type
        self.name, self.endpoint = BOARD_FEEDS[source_type]
        self.board_tokens = list(dict.fromkeys(
            token for token in board_tokens
            if isinstance(token, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,79}", token)
        ))[:25]

    def capabilities(self) -> PlatformCapabilities:
        return PlatformCapabilities()

    def _fetch_board(self, board: str) -> list[NormalizedJob]:
        jobs = []
        for offset in range(0, 1000, 100):
            request = Request(self.endpoint.format(board=board, offset=offset),
                              headers={"Accept": "application/json"})
            with urlopen(request, timeout=8) as response:
                data = json.load(response)
            if self.source_type == "ats_smartrecruiters":
                entries = data["content"]
            elif self.source_type == "ats_ashby":
                entries = data["jobs"]
            else:
                entries = data
            for entry in entries:
                job = self._normalize(board, entry)
                if job:
                    jobs.append(job)
            if self.source_type != "ats_smartrecruiters" or len(entries) < 100:
                break
        return jobs

    def _normalize(self, board: str, entry: dict) -> NormalizedJob | None:
        categories = entry.get("categories") or {}
        location = entry.get("location") or categories.get("location")
        title = entry.get("title") or entry.get("text") or entry.get("name")
        url = entry.get("hostedUrl") or entry.get("jobUrl")
        job_id = entry.get("id")
        company = (entry.get("company") or {}).get("name") or board
        employment = entry.get("employmentType") or categories.get("commitment")
        description = entry.get("descriptionPlain") or entry.get("description") or ""
        workplace = str(entry.get("workplaceType") or "").lower()
        if self.source_type == "ats_ashby" and entry.get("isListed") is not True:
            return None
        if self.source_type == "ats_smartrecruiters":
            if job_id and re.fullmatch(r"[A-Za-z0-9-]+", str(job_id)):
                url = f"https://jobs.smartrecruiters.com/{board}/{job_id}"
            employment = (entry.get("typeOfEmployment") or {}).get("label")
        if not title or not job_id or not url or urlsplit(url).scheme != "https":
            return None
        if isinstance(location, dict):
            if location.get("remote"):
                workplace = "remote"
            location = ", ".join(filter(None, (location.get("city"), location.get("region"), location.get("country"))))
        if not workplace and entry.get("isRemote"):
            workplace = "remote"
        description = " ".join(re.sub(r"<[^>]+>", " ", unescape(description)).split())
        return NormalizedJob(
            external_id=f"{self.source_type}:{board}:{job_id}",
            canonical_url=url,
            title=title,
            company_name=company,
            description=description,
            location=location,
            work_mode={"remote": "Remote", "hybrid": "Hybrid", "onsite": "On-site", "on-site": "On-site"}.get(workplace, "Unknown"),
            employment_type={"FullTime": "Full-time", "PartTime": "Part-time"}.get(employment, employment or "Unknown"),
            required_skills=extract_skills_from_text(f"{title} {description}"),
        )

    async def fetch_jobs(self, query: JobSearchQuery | None = None) -> list[NormalizedJob]:
        jobs = []
        # Keep employer requests bounded even for large source configurations.
        for start in range(0, len(self.board_tokens), 4):
            chunk = self.board_tokens[start:start + 4]
            results = await asyncio.gather(
                *(asyncio.to_thread(self._fetch_board, board) for board in chunk),
                return_exceptions=True,
            )
            for board, result in zip(chunk, results):
                if isinstance(result, BaseException):
                    LOGGER.warning("Could not fetch %s board %s: %s", self.name, board, result)
                else:
                    jobs.extend(result)
        return jobs
