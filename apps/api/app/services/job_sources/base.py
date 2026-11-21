from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol


@dataclass
class PlatformCapabilities:
    supports_search: bool = True
    supports_job_details: bool = True
    supports_apply: bool = False
    supports_api: bool = True
    supports_browser_automation: bool = False
    requires_user_login: bool = False
    allows_automated_submission: bool = False


@dataclass
class NormalizedJob:
    external_id: str
    canonical_url: str
    title: str
    company_name: str
    description: str
    location: str | None = None
    work_mode: str = "Remote"  # Remote, Hybrid, On-site
    employment_type: str = "Full-time"  # Full-time, Internship, Contract
    salary_min: float | None = None
    salary_max: float | None = None
    currency: str = "USD"
    required_skills: list[str] = field(default_factory=list)
    raw_data: dict[str, Any] = field(default_factory=dict)
    posted_at: datetime | None = None


@dataclass
class JobSearchQuery:
    keywords: list[str] = field(default_factory=list)
    locations: list[str] = field(default_factory=list)
    work_modes: list[str] = field(default_factory=list)
    limit: int = 50


class JobSourceAdapter(Protocol):
    name: str
    source_type: str

    def capabilities(self) -> PlatformCapabilities:
        ...

    async def fetch_jobs(self, query: JobSearchQuery | None = None) -> list[NormalizedJob]:
        ...
