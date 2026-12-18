import asyncio
import json
import re
from datetime import datetime
from email.utils import parsedate_to_datetime
from html import unescape
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree

from app.services.job_sources.base import NormalizedJob, PlatformCapabilities
from app.services.job_sources.greenhouse import extract_skills_from_text

REMOTE_FEEDS = {
    "feed_remoteok": ("Remote OK", "https://remoteok.com/api", "remoteok.com"),
    "feed_remotive": ("Remotive", "https://remotive.com/api/remote-jobs", "remotive.com"),
    "feed_weworkremotely": (
        "We Work Remotely", "https://weworkremotely.com/remote-jobs.rss", "weworkremotely.com"
    ),
}


class RemoteFeedAdapter:
    def __init__(self, source_type: str):
        self.source_type = source_type
        self.name, self.url, self.host = REMOTE_FEEDS[source_type]

    def capabilities(self) -> PlatformCapabilities:
        return PlatformCapabilities()

    async def fetch_jobs(self, query=None) -> list[NormalizedJob]:
        return await asyncio.to_thread(self._fetch)

    def _fetch(self) -> list[NormalizedJob]:
        request = Request(self.url, headers={"User-Agent": "JobAgent/1.0 (public job feed reader)"})
        with urlopen(request, timeout=12) as response:
            payload = response.read(12_000_000)
        if self.source_type == "feed_weworkremotely":
            entries = [
                {child.tag.rsplit("}", 1)[-1]: child.text for child in item}
                for item in ElementTree.fromstring(payload).findall("./channel/item")
            ]
        else:
            data = json.loads(payload)
            entries = data["jobs"] if self.source_type == "feed_remotive" else data

        jobs = []
        for entry in entries:
            url = entry.get("url") or entry.get("link") or ""
            link = urlsplit(url)
            title = entry.get("position") or entry.get("title")
            if link.scheme != "https" or link.hostname not in {self.host, "www." + self.host} or not title:
                continue
            company = entry.get("company_name") or entry.get("company")
            if not company and self.source_type == "feed_weworkremotely":
                employer, separator, position = title.partition(": ")
                if separator:
                    company, title = employer, position
            description = " ".join(re.sub(r"<[^>]+>", " ", unescape(entry.get("description") or "")).split())
            date = entry.get("publication_date") or entry.get("date") or entry.get("pubDate")
            try:
                posted_at = (
                    parsedate_to_datetime(date) if self.source_type == "feed_weworkremotely"
                    else datetime.fromisoformat(date.replace("Z", "+00:00"))
                ) if date else None
            except (ValueError, TypeError):
                posted_at = None
            jobs.append(NormalizedJob(
                external_id=f"{self.source_type}:{entry.get('id') or entry.get('guid') or link.path}",
                canonical_url=url,
                title=title,
                company_name=company or "Company not listed",
                description=description,
                location=entry.get("candidate_required_location") or entry.get("region") or entry.get("location"),
                work_mode="Remote",
                employment_type=entry.get("job_type") or entry.get("type") or "Unknown",
                required_skills=extract_skills_from_text(f"{title} {description}"),
                posted_at=posted_at,
            ))
        return jobs
