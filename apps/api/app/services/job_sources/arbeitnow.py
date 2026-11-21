import asyncio
import json
import re
from datetime import datetime, timezone
from urllib.request import Request, urlopen

from app.services.job_sources.base import (
    JobSearchQuery,
    NormalizedJob,
    PlatformCapabilities,
)


class ArbeitnowAdapter:
    name: str = "Arbeitnow Open Jobs"
    source_type: str = "api_open_feed"

    def capabilities(self) -> PlatformCapabilities:
        return PlatformCapabilities(
            supports_search=True,
            supports_job_details=True,
            supports_apply=False,
            supports_api=True,
            supports_browser_automation=False,
            requires_user_login=False,
            allows_automated_submission=False,
        )

    def _fetch_feed(self) -> list[NormalizedJob]:
        url = "https://www.arbeitnow.com/api/job-board-api"
        req = Request(url, headers={"User-Agent": "JobAgent/1.0"})
        jobs: list[NormalizedJob] = []

        try:
            with urlopen(req, timeout=5) as response:
                if response.status != 200:
                    return []
                data = json.loads(response.read().decode("utf-8"))
                items = data.get("data", [])

                for item in items[:25]:
                    slug = item.get("slug", "")
                    title = item.get("title", "")
                    company = item.get("company_name", "")
                    desc_html = item.get("description", "")
                    clean_desc = re.sub(r"<[^>]+>", " ", desc_html).strip()
                    location = item.get("location", "Remote")
                    remote_bool = item.get("remote", True)
                    tags = item.get("tags", [])
                    job_url = item.get("url", f"https://www.arbeitnow.com/view/{slug}")

                    jobs.append(
                        NormalizedJob(
                            external_id=f"abn_{slug}",
                            canonical_url=job_url,
                            title=title,
                            company_name=company,
                            description=clean_desc,
                            location=location,
                            work_mode="Remote" if remote_bool else "On-site",
                            employment_type="Full-time",
                            required_skills=tags,
                            raw_data={"slug": slug},
                            posted_at=datetime.now(timezone.utc),
                        )
                    )
        except Exception:
            pass
        return jobs

    async def fetch_jobs(self, query: JobSearchQuery | None = None) -> list[NormalizedJob]:
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(None, self._fetch_feed)
