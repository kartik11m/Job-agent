from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class MatchResultResponse(BaseModel):
    job_id: str
    user_id: str | None = None
    job_title: str
    company_name: str
    canonical_url: str
    work_mode: str | None = None
    location: str | None = None
    overall_score: int
    skills_score: int | None = None
    experience_score: int | None = None
    education_score: int | None = None
    preference_score: int | None = None
    location_score: int | None = None
    compensation_score: int | None = None
    matched_skills: list[str] = []
    missing_skills: list[str] = []
    eligibility_status: str
    ineligibility_reasons: list[str] = []
    explanation_text: str
    model_used: str | None = None
    meets_minimum_threshold: bool | None = None


class BatchMatchResponse(BaseModel):
    total_jobs_evaluated: int
    eligible_jobs: int
    top_matches: list[MatchResultResponse]
    provider_used: str


class AnswerRequest(BaseModel):
    question: str
    job_id: str | None = None
    candidate_context: str | None = Field(default=None, max_length=12000)


class AnswerResponse(BaseModel):
    question: str
    answer: str
    provider_used: str
    requires_human_review: bool = True


class InterviewQuestion(BaseModel):
    question: str
    category: str  # technical | behavioral | system_design
    why_it_matters: str
    suggested_star_talking_points: list[str]


class InterviewPrepRequest(BaseModel):
    job_id: str | None = None
    job_title: str
    company_name: str
    job_description: str | None = None


class InterviewPrepResponse(BaseModel):
    job_title: str
    company_name: str
    overview: str
    key_topics_to_review: list[str]
    questions: list[InterviewQuestion]
    model_used: str
