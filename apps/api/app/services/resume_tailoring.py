"""Build a review draft by highlighting terms already in the source resume."""

import re


TECHNICAL_TERMS = (
    "Node.js", "PostgreSQL", "REST", "RESTful", "RPC", "React", "TanStack Query",
    "NestJS", "Docker", "Kubernetes", "Linux", "Go", "TypeScript", "JavaScript",
    "Python", "FastAPI", "SQL", "Redis", "Kafka", "RabbitMQ", "AWS", "Azure",
    "Next.js", "GraphQL", "CI/CD", "distributed systems", "design systems",
)


def contains_term(text: str, term: str) -> bool:
    return bool(re.search(rf"(?<!\w){re.escape(term)}(?!\w)", text, re.IGNORECASE))


def tailor_resume_text(resume: str, description: str, required_skills: list[str]) -> dict:
    terms = list(dict.fromkeys(required_skills + [
        term for term in TECHNICAL_TERMS if contains_term(description, term)
    ]))
    matched = [term for term in terms if contains_term(resume, term)]
    missing = [term for term in terms if term not in matched]
    lines = resume.strip().splitlines()
    if matched:
        # Keep the candidate's name first and preserve the original resume body.
        lines[1:1] = ["", "Relevant skills", ", ".join(matched), ""]
    return {
        "ats_score": round(100 * len(matched) / len(terms)) if terms else 0,
        "matched_keywords": matched,
        "missing_keywords": missing,
        "suggested_bullet_rewrites": [],
        "tailored_resume_markdown": "\n".join(lines) + "\n",
        "model_used": "Resume keyword matching",
    }
