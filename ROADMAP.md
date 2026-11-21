# Job Agent ‚Äî Project Roadmap & Implementation Tracker

## üìå Guiding Principles
- **Modular Monolith**: Clean separation between web, api, and workers without microservice sprawl.
- **100% Free / Self-Hosted Stack**: PostgreSQL + pgvector, Redis, MinIO, Ollama / free-tier Gemini API, Better Auth.
- **Human-in-the-Loop & Safe Automation**: Compliance with platform terms; no unauthorized stealth scraping.

---

## üó∫Ô∏è Phases Overview

- [x] **Phase 0: Foundation & Scaffold**
  - [x] Monorepo structure (`apps/web`, `apps/api`)
  - [x] Docker Compose configuration (Postgres + pgvector, Redis, MinIO, API, Web, Migration)
  - [x] FastAPI async database setup with SQLAlchemy & asyncpg
  - [x] Initial Alembic migration `0001_database_foundation` (enables `vector` and `citext`, creates `users` table)
  - [x] Readiness & Liveness healthcheck endpoints
  - [x] Next.js 15 dashboard showing live service statuses

- [x] **Phase 1: Identity, Auth & Candidate Profile**
  - [x] Extended database models (`candidate_profiles`, `educations`, `experiences`, `skills`, `job_preferences`, `resumes`, `audit_logs`) in [`app/db.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/db.py)
  - [x] Second Alembic migration [`0002_candidate_profile_schema.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0002_candidate_profile_schema.py)
  - [x] Pydantic v2 schemas for profile, experience, skills, preferences, and completeness
  - [x] Profile completeness calculation service with category weightings & missing items detector
  - [x] REST API endpoints (`/api/v1/profile/*`) with CRUD operations
  - [x] Frontend API Client with TypeScript definitions in [`lib/api.ts`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/lib/api.ts)
  - [x] Multi-step onboarding wizard UI ([`app/onboarding/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/onboarding/page.tsx)) with 6 incremental steps
  - [x] Live Profile Completeness progress bar with missing-items checklist ([`components/CompletenessBar.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/components/CompletenessBar.tsx))
  - [x] S3-compatible storage service for MinIO ([`app/services/storage.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/storage.py)) with local fallback
  - [x] Document text extractor for PDF & DOCX ([`app/services/resume_parser.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/resume_parser.py))
  - [x] Resume upload, download, and delete REST API endpoints ([`app/api/resumes.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/api/resumes.py))
  - [x] Resume Manager frontend dashboard ([`app/resumes/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/resumes/page.tsx))

- [x] **Phase 2: Job Discovery & Ingestion Engine**
  - [x] Extensible `JobSource` provider protocol ([`app/services/job_sources/base.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/job_sources/base.py))
  - [x] Greenhouse Public ATS Adapter ([`app/services/job_sources/greenhouse.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/job_sources/greenhouse.py))
  - [x] Arbeitnow Open Feed Adapter ([`app/services/job_sources/arbeitnow.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/job_sources/arbeitnow.py))
  - [x] Third Alembic migration [`0003_job_discovery_schema.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0003_job_discovery_schema.py) (`job_sources`, `job_listings`, `vector(1536)` embedding column)
  - [x] Deterministic SHA-256 deduplication and ingestion pipeline ([`app/services/ingestion.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/ingestion.py))
  - [x] REST API endpoints (`/api/v1/jobs`, `/api/v1/jobs/ingest`, `/api/v1/jobs/sources`)
  - [x] Job Explorer & Search frontend UI ([`app/jobs/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/jobs/page.tsx)) with live ingestion trigger and filters

- [x] **Phase 3: AI Intelligence & Matching Engine**
  - [x] Provider-agnostic AI hierarchy (`AIProvider` protocol in [`app/services/ai_provider.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/ai_provider.py)):
    - `MockAIProvider` (deterministic, zero deps, works 100% offline)
    - `OllamaProvider` (free local LLMs via Ollama: llama3.2 + nomic-embed-text)
    - `GeminiProvider` (Google Gemini API free tier: gemini-1.5-flash + text-embedding-004)
  - [x] Hybrid multi-dimensional matching engine ([`app/services/matching.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/matching.py)):
    - Weighted breakdown: Skills (40%), Experience (25%), Education (15%), Location (10%), Preferences (10%)
    - Semantic embedding similarity fallback
    - Eligibility status derivation (`eligible` | `review` | `ineligible`)
    - Missing skills detection & AI match explanation generator
  - [x] Application question answering using verified-only profile data (zero hallucination guarantee)
  - [x] AI Matches REST endpoints (`/api/v1/matches/run-all`, `/api/v1/matches/job/{id}`, `/api/v1/matches/answer`)
  - [x] AI Matches Frontend Dashboard ([`apps/web/app/matches/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/matches/page.tsx)) with circular score gauges, breakdown bars, skill tags, filter controls, and interactive question answering modal

- [x] **Phase 4: Application Preparation & State Machine**
  - [x] Fourth Alembic migration [`0004_applications_schema.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0004_applications_schema.py) (`applications`, `application_answers`, `action_required_items`)
  - [x] Database models with lifecycle tracking: `prepared` -> `pending_approval` -> `submitting` -> `submitted` / `failed` / `manual_required`
  - [x] SHA-256 hashed application questions for deduplication and answer reuse
  - [x] Action Required items with JSON schemas for missing profile fields or manual interventions
  - [x] REST API endpoints (`/api/v1/applications/*`, `/api/v1/action-required/*`)
  - [x] Full Applications Tracker UI ([`apps/web/app/applications/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/applications/page.tsx)) with stats cards, status badges, action-required alert deck, and answer review panel
  - [x] Integrated "Track / Prepare Application" buttons directly into Job Explorer and AI Matches cards

- [x] **Phase 5: Automation Worker (Playwright + TypeScript) & Queues**
  - [x] Standalone containerized worker service in `apps/automation-worker`
  - [x] BullMQ + Redis queue consumer (`application-submission` queue)
  - [x] Isolated Playwright headless browser session manager with anti-bot & CAPTCHA detection
  - [x] Greenhouse ATS automated form-filling adapter (`submitGreenhouseApplication`)
  - [x] Lever ATS automated form-filling adapter (`submitLeverApplication`)
  - [x] Platform compliance enforcement: strictly forbids headless scraping/auto-applying on LinkedIn (marks as `manual_required` with direct link)
  - [x] Automatic sync back to API (`POST /api/v1/applications/{id}/result`) upon submission success, failure, or human-intervention requirement
  - [x] Dockerfile & Docker Compose integration (`automation-worker` service)

- [x] **Phase 6: Scheduled Background Automation & Dashboard**
  - [x] Background scheduler service ([`app/services/scheduler.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/scheduler.py)) for autonomous discovery & matching cycles
  - [x] Scheduler API endpoints (`/api/v1/automation/status`, `/api/v1/automation/trigger`, `/api/v1/automation/config`)
  - [x] Live interactive Dashboard stats widget ([`components/DashboardStats.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/components/DashboardStats.tsx)) with instant cycle trigger and live counts

- [x] **Phase 7: AI Cover Letter Generator, Recruiter Outreach Engine & Analytics Funnel**
  - [x] Alembic migration [`0005_outreach_and_analytics.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0005_outreach_and_analytics.py) (`recruiter_contacts`, `outreach_messages`)
  - [x] Database models: `RecruiterContact` and `OutreachMessage` linked to `User`
  - [x] Provider-agnostic outreach methods in `AIProvider` Protocol, `MockAIProvider`, `OllamaProvider`, and `GeminiProvider`:
    - `generate_cover_letter`: tailored cover letters based strictly on candidate's verified profile
    - `generate_outreach_email`: cold recruiter emails with subject lines
    - `generate_linkedin_note`: concise under-280-character connection notes
  - [x] REST API endpoints (`/api/v1/outreach/*`, `/api/v1/analytics/*`)
  - [x] Recruiter Outreach Studio & CRM UI ([`apps/web/app/outreach/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/outreach/page.tsx)) with live generator, copy-to-clipboard, and recruiter contact tracker
  - [x] Conversion Funnel Analytics UI ([`apps/web/app/analytics/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/analytics/page.tsx)) with conversion rates across stages, work mode distributions, and top demanded skills in the market

- [x] **Phase 8: Automated Testing & Reliability Suite**
  - [x] Unit test suite for Profile Completeness calculation ([`tests/test_profile_completeness.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_profile_completeness.py))
  - [x] Async tests for AI Provider embedding normalization, requirement extraction, and zero-hallucination answers ([`tests/test_ai_provider.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_ai_provider.py))
  - [x] Content-hash & SHA-256 deduplication validation ([`tests/test_job_deduplication.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_job_deduplication.py))
  - [x] Cold email, cover letter, and LinkedIn 280-character limit constraint validation ([`tests/test_outreach.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_outreach.py))
  - [x] `pytest.ini` with `asyncio_mode = auto` configuration

- [x] **Phase 9: AI Resume Tailor & ATS Optimizer + Interview Prep Studio**
  - [x] Resume ATS Tailor REST endpoint (`POST /api/v1/resumes/tailor`) with keyword analysis, bullet point rewrites, and tailored resume markdown
  - [x] Resume Manager interactive Tailor Modal ([`apps/web/app/resumes/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/resumes/page.tsx)) with ATS match meter and keyword chips
  - [x] Interview Prep REST endpoint (`POST /api/v1/matches/interview-prep`) generating role-specific questions and STAR talking points from verified background
  - [x] Interactive Interview Prep Studio Modal on AI Matches cards ([`apps/web/app/matches/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/matches/page.tsx))

- [x] **Phase 10: One-Click Demo Database Seeder**
  - [x] Database seeder script ([`app/seed.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/seed.py)) providing instant realistic data: candidate profile, 11 skills, work history, 4 real-world tech job listings, sample applications, and recruiter contacts (`python -m app.seed`)

- [x] **Phase 11: Production Deployment Manifests, CI/CD Pipeline & CSV Data Export**
  - [x] Downloadable CSV spreadsheet export endpoint (`GET /api/v1/applications/export`) with job title, company, status, match score, and notes
  - [x] "üì• Export CSV" button in the Applications Tracker UI ([`apps/web/app/applications/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/applications/page.tsx))
  - [x] GitHub Actions CI/CD Pipeline ([`.github/workflows/ci.yml`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/.github/workflows/ci.yml)) executing Python pytest suite, Next.js build & TypeScript typecheck, and Worker compilation on every push
  - [x] Production Docker Compose configuration ([`compose.prod.yaml`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/compose.prod.yaml)) with log rotation, health checks, persistent volumes, and non-root security boundaries

- [x] **Phase 12: In-App Notification Center & Real-Time Alerts**
  - [x] Alembic migration [`0006_notifications_schema.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0006_notifications_schema.py) (`notifications` table with read status, event types, link URLs)
  - [x] Database model `Notification` with User relationship in [`app/db.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/db.py)
  - [x] Dispatch service [`app/services/notifications.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/notifications.py) with `dispatch_notification`
  - [x] REST API endpoints (`GET /api/v1/notifications`, `POST /api/v1/notifications/{id}/read`, `POST /api/v1/notifications/read-all`)
  - [x] Automated event triggers wired into Application status updates and Scheduler match discoveries
  - [x] Interactive Notification Bell component ([`apps/web/components/NotificationBell.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/components/NotificationBell.tsx)) with unread counter badge, popover tray, relative timestamps, and one-click "Mark all read"
  - [x] Global navigation integration ([`apps/web/components/Navbar.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/components/Navbar.tsx)) with live periodic polling
  - [x] Notification schemas and unit tests ([`tests/test_notifications.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_notifications.py))

- [x] **Phase 13: Job Source Configuration & Management Studio**
  - [x] Full REST CRUD & status toggle endpoints (`GET/POST /api/v1/jobs/sources`, `PUT/DELETE /api/v1/jobs/sources/{id}`, `POST /api/v1/jobs/sources/{id}/toggle`)
  - [x] Aggregated job count metrics per source using SQLAlchemy outer joins
  - [x] Dynamic database-driven adapter resolution in `ingestion.py` (`resolve_adapters`)
  - [x] Support for custom Greenhouse company board slugs and open aggregator sources
  - [x] TypeScript API client methods (`listJobSources`, `createJobSource`, `updateJobSource`, `toggleJobSource`, `deleteJobSource`)
  - [x] Interactive Job Sources Management Modal ([`apps/web/components/JobSourcesModal.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/components/JobSourcesModal.tsx)) with live toggles, token tags, delete actions, and instant sync
  - [x] Integration into Job Discovery page with "‚öôÔ∏è Manage Sources" control deck
  - [x] Unit test suite for Job Source schema validation and hashing ([`tests/test_job_sources.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_job_sources.py))

- [x] **Phase 14: Tailored Resume Export Studio & PDF Print Engine**
  - [x] REST endpoint `POST /api/v1/resumes/export-markdown` returning attachment responses with sanitized filenames
  - [x] Pydantic schema `ResumeExportRequest` in [`app/schemas/resume.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/schemas/resume.py)
  - [x] One-click Markdown file downloader in the Resume Manager Tailor Modal ([`apps/web/app/resumes/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/resumes/page.tsx))
  - [x] Built-in browser-based printable PDF generator using clean executive typography (no external paid PDF conversion API needed)
  - [x] Unit test suite for Resume export schemas ([`tests/test_resume_export.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_resume_export.py))

- [x] **Phase 15: Settings & Safeguards Control Center**
  - [x] Alembic migration [`0007_settings_schema.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0007_settings_schema.py) (`user_settings` table for AI preferences, safeguard caps, webhooks)
  - [x] Database model `UserSettings` with User relationship in [`app/db.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/db.py)
  - [x] Dynamic AI provider constructor and model resolution in [`app/services/ai_provider.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/ai_provider.py)
  - [x] REST API endpoints (`GET /api/v1/settings`, `PUT /api/v1/settings`, `POST /api/v1/settings/test-ai`)
  - [x] Live AI engine connectivity test runner measuring round-trip latency (ms) and vector dimension validation
  - [x] Comprehensive Settings UI ([`apps/web/app/settings/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/settings/page.tsx)) with radio cards for Mock/Ollama/Gemini, rate limits, match threshold sliders, and webhook integrations
  - [x] Global navigation integration ([`apps/web/components/Navbar.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/components/Navbar.tsx))
  - [x] Unit test suite for Settings schemas and masking utilities ([`tests/test_settings.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_settings.py))

- [x] **Phase 16: Outbound Webhook Dispatcher & Event Broadcast Engine**
  - [x] Outbound HTTP webhook delivery service in [`app/services/webhook.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/webhook.py)
  - [x] Universal payload formatting with built-in Discord Embeds and Slack Blocks compatibility
  - [x] Background asynchronous dispatch hooked directly into `dispatch_notification`
  - [x] Webhook test endpoint (`POST /api/v1/settings/test-webhook`) with status and latency diagnostics
  - [x] "üöÄ Test Webhook Dispatch" button and live response badge in the [Settings UI](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/settings/page.tsx)
  - [x] TypeScript API client method `testWebhook` in [`apps/web/lib/api.ts`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/lib/api.ts)
  - [x] Unit test suite for Webhook schemas and empty URL validation ([`tests/test_webhook.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_webhook.py))

- [x] **Phase 17: Audit Trail & Compliance Inspector**
  - [x] Tamper-evident logging service in [`app/services/audit.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/audit.py)
  - [x] REST API endpoints (`GET /api/v1/audit`, `GET /api/v1/audit/summary`) with pagination and actor/action filters
  - [x] Automatic compliance hooks for settings updates, application lifecycle events, and anti-bot detections
  - [x] Dedicated Compliance Inspector dashboard ([`apps/web/app/audit/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/audit/page.tsx)) with policy badges (LinkedIn manual-only, CAPTCHA non-bypass, zero-hallucination grounding)
  - [x] JSON detail payload inspector modal with actor styling (`USER`, `WORKER`, `SYSTEM`)
  - [x] Global navigation link in [`apps/web/components/Navbar.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/components/Navbar.tsx)
  - [x] Unit test suite for Audit schemas and summaries ([`tests/test_audit.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_audit.py))

- [x] **Phase 18: Browser Companion Chrome Extension**
  - [x] Manifest V3 Chrome Extension ([`apps/extension/`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/extension/))
  - [x] Background service worker with alarm-based profile cache (5-min TTL, chrome.storage.local)
  - [x] Content script for job requirement extraction on Greenhouse, Lever, LinkedIn, Workday
  - [x] Verified-profile-only autofill ó zero unverified data injection policy
  - [x] Popup UI (dark glass): API health dot, match score bar, quick-copy fields, dashboard link
  - [x] LinkedIn manual-only badge ó autofill blocked on linkedin.com per ToS
  - [x] Developer Mode install instructions in [`apps/extension/README.md`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/extension/README.md)

- [x] **Phase 19: OpenAPI TypeScript Client SDK Generation**
  - [x] `scripts/export_openapi.py` ó Python script that imports the FastAPI app without a live server and dumps `openapi.json`
  - [x] `scripts/gen-api.mjs` ó Node.js runner that fetches live schema (or falls back to Python), runs `openapi-typescript`, writes `apps/web/lib/api-client/schema.d.ts`
  - [x] `apps/web/lib/api-client/index.ts` ó Hand-generated but schema-faithful strongly-typed fetch client (zero extra runtime deps)
  - [x] `pnpm run gen:api` and `pnpm run typecheck` scripts added to `apps/web/package.json`
  - [x] `openapi-typescript ^7.4.0` added as devDependency
  - [x] `apps/api/tests/test_openapi_schema.py` ó validates schema completeness: OpenAPI version, expected path prefixes, component types
  - [x] `lib/api.legacy.ts` stub kept for smooth migration; existing pages continue to import from `lib/api.ts`

- [x] **Phase 20: Multi-User JWT Authentication**
  - [x] Alembic migration [`0008_auth_schema.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0008_auth_schema.py) ó adds `password_hash`, `is_email_verified`, `last_login_at`, `refresh_token_hash` to users
  - [x] `AuthService` in [`app/services/auth_service.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/auth_service.py) ó bcrypt/passlib password hashing, JWT access tokens (HS256), refresh token rotation (SHA-256 hash stored in DB)
  - [x] Auth schemas ([`app/schemas/auth.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/schemas/auth.py)): `RegisterRequest`, `LoginRequest`, `TokenResponse`, `UserPublic`, `ChangePasswordRequest`
  - [x] REST endpoints ([`app/api/auth.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/api/auth.py)): `POST /register`, `POST /login`, `POST /refresh`, `POST /logout`, `GET /me`, `POST /change-password`
  - [x] `get_current_user` upgraded in [`app/dependencies.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/dependencies.py) ó validates Bearer JWT in production (`AUTH_MODE=prod`), falls back to dev user in `AUTH_MODE=dev`
  - [x] Login/Register UI ([`apps/web/app/login/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/login/page.tsx)) with dark glass design, tab switcher, dev mode notice
  - [x] API version bumped to `1.0.0`
  - [x] Unit test suite ([`tests/test_auth.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_auth.py)) covering password hash, JWT roundtrip, expiry rejection, refresh token hash, schema validation

- [x] **Phase 21: Email Notifications & Alerts Dispatcher**
  - [x] Alembic migration [`0009_email_notifications.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0009_email_notifications.py) ó adds `notify_email_address` and `email_backend` to `user_settings`
  - [x] `EmailService` in [`app/services/email_service.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/email_service.py) with 3 dispatch backends:
    - **Mock** (Default, 100% Free/Offline): in-memory `MOCK_OUTBOX` with zero external network required
    - **SMTP**: standard library `smtplib` + STARTTLS / SSL support for custom mail servers
    - **Resend**: transactional email delivery via Resend HTTP REST API
  - [x] Responsive dark-themed HTML email template generator (Job Agent branding, contextual type badges, CTA buttons, XSS escaping)
  - [x] Background asynchronous email dispatch hooked directly into [`app/services/notifications.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/services/notifications.py)
  - [x] Email test endpoint (`POST /api/v1/settings/test-email`) with latency diagnostics and backend verification
  - [x] Settings UI integration ([`apps/web/app/settings/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/settings/page.tsx)) with Email Notification toggle, backend picker (Mock / SMTP / Resend), custom recipient address, and live "?? Test Email Dispatch" button
  - [x] Unit test suite ([`tests/test_email.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_email.py)) covering template rendering, XSS sanitization, mock outbox recording, and schema validation

- [x] **Phase 22: Mobile-Responsive Dashboard & Dark Glass Polish**
  - [x] Mobile hamburger menu & sliding drawer navigation in [`apps/web/components/Navbar.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/components/Navbar.tsx)
  - [x] Auto-closing drawer on route transitions and overlay click
  - [x] Custom dark glass scrollbar styling with smooth track and thumb transitions
  - [x] Media query breakpoints for tablet (=960px), mobile (=640px), and compact phones (=380px) in [`apps/web/app/globals.css`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/globals.css)
  - [x] Single-column form grid adaptation, compact step indicators, and vertical action button stacking on mobile
  - [x] Responsive table wrappers and header typography scaling across all viewport widths

- [x] **Phase 23: Application Success Rate Analytics & Job Sources ROI Engine**
  - [x] REST API endpoint `GET /api/v1/analytics/roi` in [`app/api/analytics.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/api/analytics.py)
  - [x] Sourcing Yield ROI computation (Discovered jobs, Qualified Matches, Yield % per job board)
  - [x] Application Outcome Metrics: Response Rate %, Interview Conversion %, Offer Conversion %, and Active Pipeline counts
  - [x] Automated board performance categorization (`High Yield`, `Solid Performer`, `Untapped`) and AI sourcing recommendations
  - [x] Analytics UI upgrade ([`apps/web/app/analytics/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/analytics/page.tsx)) with Success Rate KPI cards, Job Board Yield ROI comparison table, visual progress bars, and Sourcing Optimization recommendations
  - [x] Unit test suite ([`tests/test_analytics.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_analytics.py)) covering ROI schemas, zero-division protection, and rating classification

- [x] **Phase 24: Application Timeline, Kanban Pipeline & Interview Tracker**
  - [x] Alembic migration [`0010_interviews_schema.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/migrations/versions/0010_interviews_schema.py) ó creates `interview_events` table for tracking rounds, meeting URLs, duration, and notes
  - [x] Database model `InterviewEvent` with `Application` cascade relationship in [`app/db.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/db.py)
  - [x] REST endpoints in [`app/api/applications.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/app/api/applications.py):
    - `PUT /api/v1/applications/{id}/status` ó pipeline state progression (`interviewing`, `offered`, `rejected`)
    - `GET /api/v1/applications/{id}/interviews` ó lists interview rounds for an application
    - `POST /api/v1/applications/{id}/interviews` ó schedules an interview and auto-advances application status
    - `PUT /api/v1/applications/interviews/{event_id}` ó updates notes, status, meeting links
    - `DELETE /api/v1/applications/interviews/{event_id}` ó removes an interview event
  - [x] Interactive Kanban Board View & List View toggle in [`apps/web/app/applications/page.tsx`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/web/app/applications/page.tsx)
  - [x] Interview Scheduler Modal with round types (Screening, Technical Coding, System Design, Behavioral, Executive), meeting links, and prep notes
  - [x] Unit test suite ([`tests/test_interviews.py`](file:///C:/Users/karti/.gemini/antigravity/scratch/job-agent/apps/api/tests/test_interviews.py)) covering interview schemas, status transitions, and pipeline summary stats
