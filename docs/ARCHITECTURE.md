# Job Agent — Master Architecture & System Specification

## 1. Executive Summary & Philosophy
**Job Agent** is a personal, AI-powered job application orchestration platform designed to minimize manual overhead in finding, matching, and applying for relevant jobs.

### Core Architecture Principles:
1. **Modular Monolith with Isolated Workers:** Business logic lives in FastAPI; UI and auth live in Next.js; browser automation is strictly isolated in a Playwright TypeScript worker to prevent memory leaks or crashes from impacting the core API.
2. **Provider-Agnostic AI:** An abstract `AIProvider` protocol decouples the application from any single LLM vendor. It supports free local models (via Ollama: Llama 3, DeepSeek, nomic-embed-text) as well as Gemini and OpenAI.
3. **Strict Compliance & Truthfulness:** The agent **never fabricates** credentials, **never guesses** legal declarations, and **never runs stealth bot attacks** against platforms that prohibit scraping (e.g., LinkedIn). Instead, it uses a 3-tier outcome model: *Automated*, *Prepared for Approval*, and *Action Required*.

---

## 2. System Architecture Diagram

```mermaid
flowchart TD
    subgraph Client ["Client Layer"]
        Browser["User Browser / Desktop"]
    end

    subgraph WebApp ["Next.js Web Application (Port 3000)"]
        UI["Dashboard & Onboarding Wizard (React 19 / Tailwind / shadcn)"]
        BetterAuth["Better Auth Session Manager"]
        TokenExchange["Signed Token Exchange"]
    end

    subgraph Backend ["FastAPI Core Services (Port 8000)"]
        API["FastAPI REST & Lifespan Service"]
        ProfileMgr["Candidate Profile & Resume Engine"]
        MatchingEngine["Hybrid Matching Engine (pgvector + Rules)"]
        AIAdapter["AIProvider Interface (Ollama / Gemini / OpenAI)"]
        JobOrchestrator["Job Application State Machine"]
    end

    subgraph DataStore ["Persistence & Cache"]
        Postgres[("PostgreSQL 16 + pgvector + citext")]
        RedisQueue[("Redis 7 (BullMQ / State Cache)")]
        MinIO[("MinIO Object Storage (S3-compatible)")]
    end

    subgraph Workers ["Isolated Workers"]
        AutomationWorker["Playwright Worker (TypeScript)"]
        DiscoveryWorker["Job Ingestion & Deduplication Worker"]
    end

    subgraph External ["External Services & Targets"]
        ATS["Approved ATS Endpoints (Greenhouse / Lever)"]
        ManualLinks["Job Platforms / Manual Apply Links (LinkedIn, Naukri)"]
        LLM["AI APIs or Local Ollama Engine"]
    end

    Browser -->|HTTPS| UI
    UI --> BetterAuth
    BetterAuth --> TokenExchange
    TokenExchange -->|Bearer JWT| API

    API --> Postgres
    API --> RedisQueue
    API --> MinIO
    API --> AIAdapter
    AIAdapter --> LLM

    RedisQueue --> AutomationWorker
    RedisQueue --> DiscoveryWorker

    DiscoveryWorker --> Postgres
    AutomationWorker --> ATS
    AutomationWorker -.->|Screenshots & Artifacts| MinIO
    UI -.->|Direct 1-Click Redirect| ManualLinks
```

---

## 3. Platform Integration Strategy & Legal Safeguards

| Platform | Permitted Method | Application Automation | Failure/Fallback Behavior |
| :--- | :--- | :--- | :--- |
| **Greenhouse / Lever ATS** | Public job boards / standard forms | **Semi-Automatic / Automatic** | Fills fields, attaches resume, verifies submission |
| **Company Career Portals** | Standard form detection | **Semi-Automatic** | Pre-fills form; prompts user if custom question arises |
| **LinkedIn** | Public search feeds & curated links | **Manual Link Only** | Generates tailored resume, 1-click opens application page |
| **Indeed / Internshala / Wellfound** | Authorized feeds / public search | **Semi-Automatic (Conditional)** | Pre-fills answers; stops at CAPTCHA/MFA |

> [!CAUTION]
> **No Anti-Bot Bypass:** The agent will **never** attempt to bypass Cloudflare Turnstile, reCAPTCHA, or Multi-Factor Authentication. If detected, the system immediately generates an **Action Required** item with the direct link for the user.

---

## 4. Complete Database Schema (PostgreSQL + pgvector)

```mermaid
erDiagram
    USERS ||--o{ CANDIDATE_PROFILES : has
    USERS ||--o{ RESUMES : owns
    USERS ||--o{ JOB_PREFERENCES : configures
    USERS ||--o{ APPLICATIONS : submits
    USERS ||--o{ AUDIT_LOGS : generates

    CANDIDATE_PROFILES ||--o{ EDUCATIONS : contains
    CANDIDATE_PROFILES ||--o{ EXPERIENCES : contains
    CANDIDATE_PROFILES ||--o{ SKILLS : contains

    JOB_SOURCES ||--o{ JOB_LISTINGS : provides
    JOB_LISTINGS ||--o{ JOB_MATCHES : evaluated_in
    USERS ||--o{ JOB_MATCHES : matches_with

    JOB_LISTINGS ||--o{ APPLICATIONS : targets
    RESUMES ||--o{ APPLICATIONS : attaches
    APPLICATIONS ||--o{ APPLICATION_ANSWERS : includes
    APPLICATIONS ||--o{ ACTION_REQUIRED_ITEMS : generates
```

### Table Definitions:
1. **`users`**: Root identity (`id`, `email`, `name`, `auth_provider`, `created_at`, `updated_at`, `deleted_at`).
2. **`candidate_profiles`**: Personal details (`user_id`, `full_name`, `phone`, `current_location`, `preferred_locations`, `linkedin_url`, `github_url`, `portfolio_url`, `profile_completeness`).
3. **`educations`**: Degree, institution, branch, graduation year, CGPA, coursework, verification source.
4. **`experiences`**: Company, title, employment type, start/end date, description, achievements.
5. **`skills`**: Name, category (Languages, Frameworks, Databases, Tools), years experience, proficiency.
6. **`resumes`**: S3 storage key, filename, mime type, version label, extracted text, parsed JSON, vector embedding.
7. **`job_preferences`**: Preferred titles, industries, work modes (remote/hybrid/onsite), minimum salary, min match score.
8. **`job_listings`**: Canonical URL, title, company, description, location, employment type, salary range, vector embedding, content hash for deduplication.
9. **`job_matches`**: Overall score, skills score, experience score, education score, matched skills, missing skills, explanation JSON.
10. **`applications`**: Status (`DISCOVERED`, `SHORTLISTED`, `AWAITING_APPROVAL`, `PREPARING`, `SUBMITTED`, `MANUAL_ACTION_REQUIRED`, `INTERVIEW`, `REJECTED`), idempotency key, submission timestamp.
11. **`action_required_items`**: Unanswered questions, CAPTCHA alerts, missing credentials requiring user input.
12. **`audit_logs`**: Immutable security log of every API call, automation step, and profile modification.

---

## 5. Hybrid Match Scoring Algorithm

Match scores are computed using a deterministic rule-based calculation combined with vector similarity:

$$\text{Overall Score} = 0.35 \times S_{\text{skills}} + 0.20 \times S_{\text{exp}} + 0.15 \times S_{\text{edu}} + 0.15 \times S_{\text{pref}} + 0.10 \times S_{\text{loc}} + 0.05 \times S_{\text{comp}}$$

* **Hard Eligibility Gate:** If a job requires a mandatory credential (e.g. valid work authorization, specific degree) that the user lacks, the overall eligibility is set to `FALSE`, regardless of semantic similarity.

---

## 6. Development Roadmap

* **Phase 0: Foundation & Scaffolding** *(Completed)*
* **Phase 1: Secure Identity, Profile & Resume Engine** *(Current)*
  - Step 1: Local Docker Compose & Monorepo *(Done)*
  - Step 2: Database Schema Expansion (`candidate_profiles`, `resumes`, `skills`) & Migration `0002`
  - Step 3: FastAPI Profile & Resume Endpoints (Pydantic v2 validation)
  - Step 4: Better Auth in Next.js + Backend Token Exchange
  - Step 5: Multi-Step Onboarding Wizard UI with Completeness Meter
  - Step 6: MinIO S3 Resume Upload & Text Extraction
* **Phase 2: Job Discovery & Ingestion Pipeline**
* **Phase 3: AI Intelligence & pgvector Matching Engine**
* **Phase 4: Application State Machine & Human Approval UI**
* **Phase 5: Playwright Automation Worker**
* **Phase 6: Scheduler & Notification Engine**
* **Phase 7: Production Hardening & Outreach (Future)**
