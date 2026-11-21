from datetime import date, datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class PersonalProfileUpdate(BaseModel):
    full_name: str | None = Field(None, max_length=150)
    phone: str | None = Field(None, max_length=50)
    current_location: str | None = Field(None, max_length=150)
    preferred_locations: list[str] = Field(default_factory=list)
    linkedin_url: str | None = Field(None, max_length=255)
    github_url: str | None = Field(None, max_length=255)
    portfolio_url: str | None = Field(None, max_length=255)
    employment_status: str | None = Field(None, max_length=50)
    notice_period_days: int | None = Field(None, ge=0)
    joining_availability: str | None = Field(None, max_length=50)


class EducationBase(BaseModel):
    institution: str = Field(..., max_length=200)
    degree: str = Field(..., max_length=100)
    field_of_study: str = Field(..., max_length=150)
    graduation_year: int = Field(..., ge=1970, le=2035)
    grade_value: str | None = Field(None, max_length=50)
    coursework: list[str] = Field(default_factory=list)


class EducationCreate(EducationBase):
    pass


class EducationResponse(EducationBase):
    id: UUID
    profile_id: UUID
    is_verified: bool
    source: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class ExperienceBase(BaseModel):
    company_name: str = Field(..., max_length=150)
    title: str = Field(..., max_length=150)
    employment_type: str = Field("Full-time", max_length=50)
    start_date: date
    end_date: date | None = None
    is_current: bool = False
    description: str | None = None
    technologies: list[str] = Field(default_factory=list)


class ExperienceCreate(ExperienceBase):
    pass


class ExperienceResponse(ExperienceBase):
    id: UUID
    profile_id: UUID
    is_verified: bool
    source: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class SkillBase(BaseModel):
    name: str = Field(..., max_length=100)
    category: str = Field("Technical", max_length=50)
    proficiency: str | None = Field(None, max_length=50)
    years_experience: float | None = Field(None, ge=0)


class SkillCreate(SkillBase):
    pass


class SkillResponse(SkillBase):
    id: UUID
    profile_id: UUID
    is_verified: bool
    source: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class JobPreferenceUpdate(BaseModel):
    job_titles: list[str] = Field(default_factory=list)
    industries: list[str] = Field(default_factory=list)
    locations: list[str] = Field(default_factory=list)
    work_modes: list[str] = Field(default_factory=lambda: ["Remote", "Hybrid"])
    employment_types: list[str] = Field(default_factory=lambda: ["Full-time"])
    minimum_salary: float | None = None
    expected_salary: float | None = None
    currency: str = "USD"
    minimum_match_score: int = Field(75, ge=0, le=100)
    max_applications_per_day: int = Field(5, ge=1, le=50)


class JobPreferenceResponse(JobPreferenceUpdate):
    id: UUID
    user_id: UUID
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


class CompletenessBreakdown(BaseModel):
    personal_info: float
    education: float
    experience: float
    skills: float
    preferences: float
    resume: float


class ProfileCompletenessResponse(BaseModel):
    overall_percentage: float
    breakdown: CompletenessBreakdown
    missing_items: list[str]
    is_ready_for_applications: bool


class FullCandidateProfileResponse(BaseModel):
    id: UUID
    user_id: UUID
    full_name: str | None
    phone: str | None
    current_location: str | None
    preferred_locations: list[str] | None
    linkedin_url: str | None
    github_url: str | None
    portfolio_url: str | None
    employment_status: str | None
    notice_period_days: int | None
    joining_availability: str | None
    profile_completeness: float
    created_at: datetime
    updated_at: datetime
    educations: list[EducationResponse] = Field(default_factory=list)
    experiences: list[ExperienceResponse] = Field(default_factory=list)
    skills: list[SkillResponse] = Field(default_factory=list)
    model_config = ConfigDict(from_attributes=True)
