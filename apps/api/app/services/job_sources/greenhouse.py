import asyncio
import json
import re
from datetime import datetime, timezone
from urllib.request import Request, urlopen

from app.services.job_sources.base import (
    JobSearchQuery,
    JobSourceAdapter,
    NormalizedJob,
    PlatformCapabilities,
)

COMMON_SKILLS = [
    "python", "react", "typescript", "javascript", "node.js", "docker",
    "kubernetes", "aws", "postgresql", "sql", "fastapi", "next.js",
    "graphql", "redis", "mongodb", "git", "ci/cd", "linux"
]


def extract_skills_from_text(text: str) -> list[str]:
    lower_text = text.lower()
    return [skill for skill in COMMON_SKILLS if re.search(r"\b" + re.escape(skill) + r"\b", lower_text)]


class GreenhouseAdapter:
    name: str = "Greenhouse Public ATS"
    source_type: str = "ats_greenhouse"

    def __init__(self, board_tokens: list[str] | None = None):
        # Default sample tech companies using Greenhouse
        self.board_tokens = board_tokens or ["cloudflare", "gitlab", "stripe"]

    def capabilities(self) -> PlatformCapabilities:
        return PlatformCapabilities(
            supports_search=True,
            supports_job_details=True,
            supports_apply=True,
            supports_api=True,
            supports_browser_automation=False,
            requires_user_login=False,
            allows_automated_submission=False,
        )

    def _fetch_board(self, token: str) -> list[NormalizedJob]:
        url = f"https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true"
        req = Request(url, headers={"User-Agent": "JobAgent/1.0"})
        jobs: list[NormalizedJob] = []

        try:
            with urlopen(req, timeout=5) as response:
                if response.status != 200:
                    return []
                data = json.loads(response.read().decode("utf-8"))
                raw_jobs = data.get("jobs", [])

                for item in raw_jobs[:20]:  # Limit per board for batch speed
                    job_id = str(item.get("id", ""))
                    title = item.get("title", "")
                    content = item.get("content", "")
                    # Strip basic HTML tags
                    clean_desc = re.sub(r"<[^>]+>", " ", content).strip()
                    loc_data = item.get("location", {})
                    location_name = loc_data.get("name", "Remote")
                    is_remote = "remote" in location_name.lower() or "remote" in title.lower()

                    jobs.append(
                        NormalizedJob(
                            external_id=f"gh_{token}_{job_id}",
                            canonical_url=item.get("absolute_url", f"https://boards.greenhouse.io/{token}/jobs/{job_id}"),
                            title=title,
                            company_name=token.capitalize(),
                            description=clean_desc,
                            location=location_name,
                            work_mode="Remote" if is_remote else "On-site",
                            employment_type="Full-time",
                            required_skills=extract_skills_from_text(f"{title} {clean_desc}"),
                            raw_data={"board": token, "greenhouse_id": job_id},
                            posted_at=datetime.now(timezone.utc),
                        )
                    )
        except Exception:
            pass  # Resilient to offline endpoints or rate limits
        return jobs

    async def fetch_jobs(self, query: JobSearchQuery | None = None) -> list[NormalizedJob]:
        loop = asyncio.get_running_loop()
        results: list[NormalizedJob] = []

        for token in self.board_tokens:
            token_jobs = await loop.run_in_executor(None, self._fetch_board, token)
            results.extend(token_jobs)

        return results
