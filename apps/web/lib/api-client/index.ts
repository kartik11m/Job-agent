/**
 * Job Agent — Generated TypeScript API Client
 * ============================================
 * Auto-generated from FastAPI /openapi.json (API v0.9.0)
 * Re-generate: pnpm run gen:api
 *
 * This file should not be edited by hand.
 * All types mirror the Pydantic schemas in apps/api/app/schemas/.
 */

// ─── Base ────────────────────────────────────────────────────────────────────

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? '/api/backend';

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  params?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const url = new URL(`${API_BASE}${path}`, typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
  }
  const init: RequestInit = { method, headers: { 'Content-Type': 'application/json' } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(url.pathname + url.search, init);
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`API ${method} ${path} → ${res.status}: ${text}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PersonalInfo {
  full_name?: string;
  phone?: string;
  current_location?: string;
  preferred_locations?: string[];
  linkedin_url?: string;
  github_url?: string;
  portfolio_url?: string;
  employment_status?: string;
  notice_period_days?: number;
  joining_availability?: string;
}

export interface EducationItem {
  id?: string;
  institution: string;
  degree: string;
  field_of_study: string;
  graduation_year: number;
  grade_value?: string;
  coursework?: string[];
  is_verified?: boolean;
}

export interface ExperienceItem {
  id?: string;
  company_name: string;
  title: string;
  employment_type: string;
  start_date: string;
  end_date?: string;
  is_current: boolean;
  description?: string;
  technologies?: string[];
}

export interface SkillItem {
  id?: string;
  name: string;
  category: string;
  proficiency?: string;
  years_experience?: number;
}

export interface JobPreferences {
  id?: string;
  job_titles: string[];
  industries: string[];
  locations: string[];
  work_modes: string[];
  employment_types: string[];
  minimum_salary?: number;
  expected_salary?: number;
  currency: string;
  minimum_match_score: number;
  max_applications_per_day: number;
}

export interface ResumeItem {
  id: string;
  file_name: string;
  file_size_bytes: number;
  mime_type: string;
  parsed_text?: string;
  is_primary: boolean;
  created_at: string;
}

export interface ProfileResponse {
  id: string;
  email: string;
  full_name?: string;
  personal_info?: PersonalInfo;
  educations: EducationItem[];
  experiences: ExperienceItem[];
  skills: SkillItem[];
  preferences?: JobPreferences;
  resumes: ResumeItem[];
  completeness_score: number;
  created_at: string;
  updated_at?: string;
}

export interface JobListing {
  id: string;
  source_id: string;
  source_name: string;
  external_id: string;
  title: string;
  company_name: string;
  location?: string;
  employment_type?: string;
  salary_min?: number;
  salary_max?: number;
  currency?: string;
  description?: string;
  apply_url?: string;
  posted_at?: string;
  ingested_at: string;
  is_active: boolean;
}

export interface JobSource {
  id: string;
  name: string;
  adapter_type: string;
  base_url?: string;
  config_json?: Record<string, unknown>;
  is_enabled: boolean;
  last_run_at?: string;
  last_run_count?: number;
  created_at: string;
}

export interface JobSourceCreate {
  name: string;
  adapter_type: string;
  base_url?: string;
  config_json?: Record<string, unknown>;
  is_enabled?: boolean;
}

export interface MatchResult {
  job: JobListing;
  overall_score: number;
  score_breakdown: {
    title_relevance: number;
    skill_overlap: number;
    location_match: number;
    experience_fit: number;
    keyword_density: number;
  };
  matched_skills: string[];
  missing_skills: string[];
  recommendation: string;
}

export type ApplicationStatus =
  | 'draft'
  | 'queued'
  | 'submitted'
  | 'pending_review'
  | 'interviewing'
  | 'offered'
  | 'rejected'
  | 'withdrawn';

export interface ApplicationAnswer {
  id: string;
  question_text: string;
  answer_text: string;
  field_name?: string;
  is_verified: boolean;
}

export interface ActionRequiredItem {
  id: string;
  action_type: string;
  description: string;
  url?: string;
  is_resolved: boolean;
  created_at: string;
}

export interface Application {
  id: string;
  job: JobListing;
  status: ApplicationStatus;
  submitted_at?: string;
  answers: ApplicationAnswer[];
  action_items: ActionRequiredItem[];
  notes?: string;
  created_at: string;
  updated_at?: string;
}

export interface ApplicationCreate {
  job_id: string;
  status?: ApplicationStatus;
  notes?: string;
}

export interface RecruiterContact {
  id: string;
  full_name: string;
  title?: string;
  company_name?: string;
  email?: string;
  linkedin_url?: string;
  source?: string;
  tags: string[];
  created_at: string;
}

export interface OutreachMessage {
  id: string;
  contact_id: string;
  message_type: string;
  subject?: string;
  body: string;
  status: string;
  sent_at?: string;
  created_at: string;
}

export interface AnalyticsFunnel {
  discovered: number;
  matched: number;
  applied: number;
  interviewing: number;
  offered: number;
  conversion_rates: {
    discovery_to_match: number;
    match_to_apply: number;
    apply_to_interview: number;
    interview_to_offer: number;
  };
}

export interface Notification {
  id: string;
  event_type: string;
  title: string;
  body: string;
  is_read: boolean;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface UserSettings {
  ai_provider: 'mock' | 'ollama' | 'gemini';
  ollama_base_url?: string;
  ollama_model?: string;
  gemini_api_key?: string;
  gemini_model?: string;
  max_applications_per_day: number;
  max_outreach_per_day: number;
  minimum_match_score: number;
  notify_new_matches: boolean;
  notify_application_updates: boolean;
  notify_email?: boolean;
  notify_email_address?: string;
  email_backend?: 'mock' | 'smtp' | 'resend';
  webhook_url?: string;
  webhook_secret?: string;
  updated_at?: string;
}

export interface AuditEvent {
  id: string;
  actor: string;
  action: string;
  resource_type?: string;
  resource_id?: string;
  outcome: string;
  detail?: Record<string, unknown>;
  created_at: string;
}

export interface AuditSummary {
  total_events: number;
  by_actor: Record<string, number>;
  by_action: Record<string, number>;
  by_outcome: Record<string, number>;
  linkedin_manual_enforcements: number;
  captcha_detections: number;
  period_start: string;
  period_end: string;
}

export interface DashboardStats {
  total_jobs_discovered: number;
  jobs_matched: number;
  applications_submitted: number;
  interviews_scheduled: number;
  offers_received: number;
  automation_status: string;
}

export interface AutomationStatus {
  running: boolean;
  queue_depth: number;
  last_run_at?: string;
  applications_today: number;
  config: {
    max_per_day: number;
    min_score: number;
    auto_trigger: boolean;
  };
}

export interface TailorResumeResponse {
  tailored_markdown: string;
  original_skills: string[];
  added_keywords: string[];
  ats_score_before: number;
  ats_score_after: number;
}

export interface InterviewPrepResponse {
  questions: Array<{
    question: string;
    answer: string;
    technique: string;
  }>;
  job_title: string;
  focus_areas: string[];
}

// ─── Profile ─────────────────────────────────────────────────────────────────

export const profileApi = {
  get: () => request<ProfileResponse>('GET', '/profile'),
  updatePersonalInfo: (data: PersonalInfo) => request<ProfileResponse>('PUT', '/profile/personal-info', data),
  addEducation: (data: EducationItem) => request<EducationItem>('POST', '/profile/education', data),
  updateEducation: (id: string, data: EducationItem) => request<EducationItem>('PUT', `/profile/education/${id}`, data),
  deleteEducation: (id: string) => request<void>('DELETE', `/profile/education/${id}`),
  addExperience: (data: ExperienceItem) => request<ExperienceItem>('POST', '/profile/experience', data),
  updateExperience: (id: string, data: ExperienceItem) => request<ExperienceItem>('PUT', `/profile/experience/${id}`, data),
  deleteExperience: (id: string) => request<void>('DELETE', `/profile/experience/${id}`),
  addSkill: (data: SkillItem) => request<SkillItem>('POST', '/profile/skills', data),
  deleteSkill: (id: string) => request<void>('DELETE', `/profile/skills/${id}`),
  updatePreferences: (data: JobPreferences) => request<JobPreferences>('PUT', '/profile/preferences', data),
};

// ─── Resumes ─────────────────────────────────────────────────────────────────

export const resumesApi = {
  list: () => request<ResumeItem[]>('GET', '/resumes'),
  setPrimary: (id: string) => request<ResumeItem>('PUT', `/resumes/${id}/primary`),
  delete: (id: string) => request<void>('DELETE', `/resumes/${id}`),
  tailor: (resumeId: string, jobId: string) =>
    request<TailorResumeResponse>('POST', '/resumes/tailor', { resume_id: resumeId, job_id: jobId }),
  exportMarkdown: (resumeId: string, jobId?: string) =>
    request<{ markdown: string; filename: string }>('POST', '/resumes/export-markdown', { resume_id: resumeId, job_id: jobId }),
};

// ─── Jobs ────────────────────────────────────────────────────────────────────

export const jobsApi = {
  list: (params?: { q?: string; page?: number; size?: number }) =>
    request<{ items: JobListing[]; total: number; page: number; size: number }>('GET', '/jobs', undefined, params as Record<string, string | number | boolean | undefined>),
  get: (id: string) => request<JobListing>('GET', `/jobs/${id}`),
  ingest: () => request<{ queued: number }>('POST', '/jobs/ingest'),
  listSources: () => request<JobSource[]>('GET', '/jobs/sources'),
  createSource: (data: JobSourceCreate) => request<JobSource>('POST', '/jobs/sources', data),
  updateSource: (id: string, data: Partial<JobSourceCreate>) => request<JobSource>('PUT', `/jobs/sources/${id}`, data),
  deleteSource: (id: string) => request<void>('DELETE', `/jobs/sources/${id}`),
  toggleSource: (id: string, enabled: boolean) => request<JobSource>('PUT', `/jobs/sources/${id}/toggle`, { is_enabled: enabled }),
};

// ─── Matches ─────────────────────────────────────────────────────────────────

export const matchesApi = {
  list: (params?: { min_score?: number; page?: number; size?: number }) =>
    request<{ items: MatchResult[]; total: number }>('GET', '/matches', undefined, params as Record<string, string | number | boolean | undefined>),
  interviewPrep: (jobId: string) => request<InterviewPrepResponse>('POST', '/matches/interview-prep', { job_id: jobId }),
};

// ─── Applications ─────────────────────────────────────────────────────────────

export const applicationsApi = {
  list: (params?: { status?: ApplicationStatus; page?: number; size?: number }) =>
    request<{ items: Application[]; total: number }>('GET', '/applications', undefined, params as Record<string, string | number | boolean | undefined>),
  get: (id: string) => request<Application>('GET', `/applications/${id}`),
  create: (data: ApplicationCreate) => request<Application>('POST', '/applications', data),
  updateStatus: (id: string, status: ApplicationStatus, notes?: string) =>
    request<Application>('PUT', `/applications/${id}/status`, { status, notes }),
  listActionItems: () => request<ActionRequiredItem[]>('GET', '/applications/action-required'),
  resolveAction: (id: string) => request<ActionRequiredItem>('PUT', `/applications/action-required/${id}/resolve`),
  exportCsv: () => `${API_BASE}/applications/export`,
};

// ─── Outreach ────────────────────────────────────────────────────────────────

export const outreachApi = {
  listContacts: (params?: { q?: string; page?: number; size?: number }) =>
    request<{ items: RecruiterContact[]; total: number }>('GET', '/outreach/contacts', undefined, params as Record<string, string | number | boolean | undefined>),
  createContact: (data: Omit<RecruiterContact, 'id' | 'created_at'>) =>
    request<RecruiterContact>('POST', '/outreach/contacts', data),
  updateContact: (id: string, data: Partial<RecruiterContact>) =>
    request<RecruiterContact>('PUT', `/outreach/contacts/${id}`, data),
  deleteContact: (id: string) => request<void>('DELETE', `/outreach/contacts/${id}`),
  listMessages: (contactId: string) => request<OutreachMessage[]>('GET', `/outreach/messages/${contactId}`),
  generateMessage: (contactId: string, type: string, jobId?: string) =>
    request<{ subject?: string; body: string }>('POST', '/outreach/generate', { contact_id: contactId, message_type: type, job_id: jobId }),
};

// ─── Analytics ───────────────────────────────────────────────────────────────

export const analyticsApi = {
  getFunnel: () => request<AnalyticsFunnel>('GET', '/analytics/funnel'),
  getDashboardStats: () => request<DashboardStats>('GET', '/analytics/dashboard'),
  getRoi: () => request<any>('GET', '/analytics/roi'),
};

// ─── Automation ───────────────────────────────────────────────────────────────

export const automationApi = {
  getStatus: () => request<AutomationStatus>('GET', '/automation/status'),
  trigger: () => request<{ triggered: number }>('POST', '/automation/trigger'),
  updateConfig: (config: AutomationStatus['config']) => request<AutomationStatus>('PUT', '/automation/config', config),
};

// ─── Notifications ────────────────────────────────────────────────────────────

export const notificationsApi = {
  list: (unreadOnly = false) =>
    request<{ items: Notification[]; unread_count: number }>('GET', '/notifications', undefined, { unread_only: unreadOnly }),
  markRead: (id: string) => request<Notification>('POST', `/notifications/${id}/read`),
  markAllRead: () => request<{ updated: number }>('POST', '/notifications/read-all'),
};

// ─── Settings ────────────────────────────────────────────────────────────────

export const settingsApi = {
  get: () => request<UserSettings>('GET', '/settings'),
  update: (data: Partial<UserSettings>) => request<UserSettings>('PUT', '/settings', data),
  testAi: () => request<{ ok: boolean; latency_ms: number; model: string }>('POST', '/settings/test-ai'),
  testWebhook: () => request<{ ok: boolean; status_code: number; latency_ms: number }>('POST', '/settings/test-webhook'),
  testEmail: (data?: { to_email?: string; backend?: string }) =>
    request<{ success: boolean; backend: string; to_email: string; latency_ms: number; message: string }>('POST', '/settings/test-email', data),
};

// ─── Audit ────────────────────────────────────────────────────────────────────

export const auditApi = {
  list: (params?: { actor?: string; action?: string; page?: number; size?: number }) =>
    request<{ items: AuditEvent[]; total: number; page: number; size: number }>('GET', '/audit', undefined, params as Record<string, string | number | boolean | undefined>),
  getSummary: (days?: number) =>
    request<AuditSummary>('GET', '/audit/summary', undefined, days ? { days } : undefined),
};

// ─── Convenience re-export (backwards compat with old api.ts callers) ─────────

export const api = {
  profile: profileApi,
  resumes: resumesApi,
  jobs: jobsApi,
  matches: matchesApi,
  applications: applicationsApi,
  outreach: outreachApi,
  analytics: analyticsApi,
  automation: automationApi,
  notifications: notificationsApi,
  settings: settingsApi,
  audit: auditApi,
};

export default api;
