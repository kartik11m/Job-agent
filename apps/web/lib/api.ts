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
  user_id: string;
  storage_key: string;
  original_filename: string;
  mime_type: string;
  file_size_bytes?: number;
  version_label: string;
  status: string;
  is_primary: boolean;
  text_preview?: string;
  created_at: string;
  updated_at: string;
}

export interface ResumeUploadResult {
  resume: ResumeItem;
  extracted_character_count: number;
  profile_completeness_percentage: number;
  message: string;
}

export interface CompletenessBreakdown {
  personal_info: number;
  education: number;
  experience: number;
  skills: number;
  preferences: number;
  resume: number;
}

export interface CompletenessResponse {
  overall_percentage: number;
  breakdown: CompletenessBreakdown;
  missing_items: string[];
  is_ready_for_applications: boolean;
}

export interface FullProfile extends PersonalInfo {
  id?: string;
  user_id?: string;
  profile_completeness?: number;
  educations?: EducationItem[];
  experiences?: ExperienceItem[];
  skills?: SkillItem[];
}

export interface JobSourceItem {
  id: string;
  name: string;
  source_type: string;
  capabilities: Record<string, any>;
  is_enabled: boolean;
  job_count?: number;
  created_at?: string;
}

export interface JobListing {
  id: string;
  source_id: string;
  source_name: string;
  canonical_url: string;
  title: string;
  company_name: string;
  description: string;
  location?: string;
  work_mode: string;
  employment_type: string;
  salary_min?: number;
  salary_max?: number;
  currency: string;
  required_skills: string[];
  posted_at?: string;
  created_at: string;
}

export interface JobListResponse {
  total: number;
  page: number;
  page_size: number;
  items: JobListing[];
}

export interface IngestionResult {
  sources_contacted: string[];
  jobs_discovered: number;
  jobs_inserted: number;
  duplicates_skipped: number;
  message: string;
}

export interface MatchResult {
  job_id: string;
  user_id?: string;
  job_title: string;
  company_name: string;
  canonical_url: string;
  work_mode?: string;
  location?: string;
  overall_score: number;
  skills_score?: number;
  experience_score?: number;
  education_score?: number;
  preference_score?: number;
  location_score?: number;
  compensation_score?: number;
  matched_skills: string[];
  missing_skills: string[];
  eligibility_status: "eligible" | "review" | "ineligible";
  ineligibility_reasons: string[];
  explanation_text: string;
  model_used?: string;
  meets_minimum_threshold?: boolean;
}

export interface BatchMatchResponse {
  total_jobs_evaluated: number;
  eligible_jobs: number;
  top_matches: MatchResult[];
  provider_used: string;
}

export interface AnswerResponse {
  question: string;
  answer: string;
  provider_used: string;
  requires_human_review: boolean;
}

export interface ApplicationAnswer {
  id: string;
  application_id: string;
  question_text: string;
  question_hash: string;
  answer_text?: string;
  answer_source: string;
  requires_confirmation: boolean;
  approved: boolean;
  approved_at?: string;
  created_at: string;
  updated_at: string;
}

export interface ActionRequiredItem {
  id: string;
  user_id: string;
  application_id?: string;
  type: string;
  title: string;
  description?: string;
  required_input_schema?: Record<string, any>;
  status: "pending" | "resolved" | "dismissed";
  resolved_at?: string;
  resolved_input?: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface InterviewEventItem {
  id: string;
  application_id: string;
  round_name: string;
  round_type: string;
  scheduled_at: string;
  duration_minutes: number;
  interviewer_names?: string | null;
  meeting_url?: string | null;
  notes?: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ApplicationItem {
  id: string;
  user_id: string;
  job_listing_id: string;
  resume_id?: string;
  status:
    | "prepared"
    | "pending_approval"
    | "submitting"
    | "submitted"
    | "interviewing"
    | "offered"
    | "rejected"
    | "failed"
    | "cancelled"
    | "manual_required"
    | string;
  application_mode: "automated" | "manual_link" | "api_submit" | "unsupported";
  idempotency_key?: string;
  match_score?: number;
  submitted_at?: string;
  failure_reason?: string;
  platform_application_id?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
  answers: ApplicationAnswer[];
  action_items: ActionRequiredItem[];
  interviews?: InterviewEventItem[];
}

export interface ApplicationListResponse {
  total: number;
  page: number;
  page_size: number;
  items: ApplicationItem[];
}

export interface ApplicationStats {
  total: number;
  prepared: number;
  pending_approval: number;
  submitting: number;
  submitted: number;
  failed: number;
  cancelled: number;
  manual_required: number;
  interviewing?: number;
  offered?: number;
  rejected?: number;
}

export interface SchedulerStatusResponse {
  is_running: boolean;
  interval_seconds: number;
  auto_matching_enabled: boolean;
  last_run_at: string | null;
  last_run_summary: Record<string, any> | null;
}

export interface CoverLetterResponse {
  job_title: string;
  company_name: string;
  cover_letter_text: string;
  model_used: string;
}

export interface OutreachEmailResponse {
  recruiter_name: string;
  company_name: string;
  job_title: string;
  subject: string;
  body: string;
  model_used: string;
}

export interface LinkedInNoteResponse {
  recruiter_name: string;
  company_name: string;
  note_text: string;
  character_count: number;
  model_used: string;
}

export interface RecruiterContact {
  id: string;
  user_id: string;
  job_listing_id?: string;
  company_name: string;
  name: string;
  role_title?: string;
  email?: string;
  linkedin_url?: string;
  status: "discovered" | "drafted" | "contacted" | "replied" | "no_reply";
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface SkillFrequency {
  skill: string;
  count: number;
}

export interface AnalyticsFunnelResponse {
  total_jobs_discovered: number;
  matched_jobs: number;
  prepared_applications: number;
  submitted_applications: number;
  manual_action_applications: number;
  work_mode_breakdown: Record<string, number>;
  top_demanded_skills: SkillFrequency[];
}

export interface JobSourceROI {
  source_id: string;
  source_name: string;
  adapter_type: string;
  is_enabled: boolean;
  jobs_discovered: number;
  matches_found: number;
  applications_created: number;
  applications_submitted: number;
  interviews_scheduled: number;
  offers_received: number;
  yield_rate_pct: number;
  interview_rate_pct: number;
  performance_rating: string;
}

export interface ApplicationSuccessMetrics {
  total_submitted: number;
  active_in_pipeline: number;
  total_responses: number;
  interviews_scheduled: number;
  offers_received: number;
  rejections: number;
  response_rate_pct: number;
  interview_rate_pct: number;
  offer_rate_pct: number;
}

export interface AnalyticsROIResponse {
  sources: JobSourceROI[];
  success_metrics: ApplicationSuccessMetrics;
  best_source_by_yield: string | null;
  best_source_by_conversion: string | null;
  recommended_focus: string;
}

export interface ResumeTailorResponse {
  ats_score: number;
  matched_keywords: string[];
  missing_keywords: string[];
  suggested_bullet_rewrites: Array<{ original: string; suggestion: string }>;
  tailored_resume_markdown: string;
  model_used: string;
}

export interface InterviewQuestionItem {
  question: string;
  category: string;
  why_it_matters: string;
  suggested_star_talking_points: string[];
}

export interface InterviewPrepResponse {
  job_title: string;
  company_name: string;
  overview: string;
  key_topics_to_review: string[];
  questions: InterviewQuestionItem[];
  model_used: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  link_url?: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListResponse {
  unread_count: number;
  items: NotificationItem[];
}

export interface UserSettingsItem {
  id: string;
  user_id: string;
  ai_provider: "mock" | "ollama" | "gemini";
  ollama_base_url: string;
  ollama_model: string;
  gemini_api_key_masked?: string | null;
  has_gemini_key: boolean;
  gemini_model: string;
  auto_apply: boolean;
  max_daily_applications: number;
  minimum_match_score: number;
  notify_email: boolean;
  notify_email_address?: string | null;
  email_backend?: "mock" | "smtp" | "resend";
  notify_in_app: boolean;
  webhook_url?: string | null;
  updated_at?: string;
}

export interface AITestResponse {
  success: boolean;
  provider: string;
  model: string;
  latency_ms: number;
  message: string;
}

export interface WebhookTestResponse {
  success: boolean;
  status_code: number;
  latency_ms: number;
  message: string;
}

export interface EmailTestResponse {
  success: boolean;
  backend: string;
  to_email: string;
  latency_ms: number;
  message: string;
}

export interface AuditItem {
  id: string;
  user_id?: string;
  action: string;
  actor_type: string;
  details: Record<string, any>;
  ip_address?: string;
  created_at: string;
}

export interface AuditListResponse {
  total: number;
  page: number;
  page_size: number;
  items: AuditItem[];
}

export interface AuditSummaryResponse {
  total_events: number;
  events_last_24h: number;
  action_breakdown: Record<string, number>;
  actor_breakdown: Record<string, number>;
}

const API_BASE =
  typeof window !== "undefined"
    ? "/api/backend"
    : (process.env.API_INTERNAL_URL || "http://127.0.0.1:8000") + "/api/v1";

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const isFormData = options?.body instanceof FormData;
  const headers: Record<string, string> = {
    ...((options?.headers as Record<string, string>) || {}),
  };

  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`API Error ${res.status}: ${errorText}`);
  }

  if (res.status === 204) {
    return {} as T;
  }

  return res.json() as Promise<T>;
}

export const api = {
  getProfile: () => request<FullProfile>("/profile"),
  updatePersonal: (data: PersonalInfo) =>
    request<FullProfile>("/profile/personal", {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  addEducation: (data: EducationItem) =>
    request<EducationItem>("/profile/education", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteEducation: (id: string) =>
    request<void>(`/profile/education/${id}`, {
      method: "DELETE",
    }),
  addExperience: (data: ExperienceItem) =>
    request<ExperienceItem>("/profile/experience", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteExperience: (id: string) =>
    request<void>(`/profile/experience/${id}`, {
      method: "DELETE",
    }),
  addSkill: (data: SkillItem) =>
    request<SkillItem>("/profile/skills", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteSkill: (id: string) =>
    request<void>(`/profile/skills/${id}`, {
      method: "DELETE",
    }),
  getPreferences: () => request<JobPreferences>("/profile/preferences"),
  updatePreferences: (data: Partial<JobPreferences>) =>
    request<JobPreferences>("/profile/preferences", {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  getCompleteness: () => request<CompletenessResponse>("/profile/completeness"),

  // Resumes
  listResumes: () => request<ResumeItem[]>("/resumes"),
  uploadResume: (formData: FormData) =>
    request<ResumeUploadResult>("/resumes/upload", {
      method: "POST",
      body: formData,
    }),
  deleteResume: (id: string) =>
    request<void>(`/resumes/${id}`, {
      method: "DELETE",
    }),
  getResumeDownloadUrl: (id: string) =>
    request<{ download_url: string; filename: string }>(`/resumes/${id}/download`),

  // AI Matching
  runBatchMatch: (limit = 50) =>
    request<BatchMatchResponse>(`/matches/run-all?limit=${limit}`),
  matchSingleJob: (jobId: string) =>
    request<MatchResult>(`/matches/job/${jobId}`),
  generateAnswer: (question: string, jobId?: string) =>
    request<AnswerResponse>("/matches/answer", {
      method: "POST",
      body: JSON.stringify({ question, job_id: jobId ?? null }),
    }),

  // Jobs
  listJobs: (params?: { title?: string; company?: string; work_mode?: string; page?: number }) => {
    const searchParams = new URLSearchParams();
    if (params?.title) searchParams.append("title", params.title);
    if (params?.company) searchParams.append("company", params.company);
    if (params?.work_mode) searchParams.append("work_mode", params.work_mode);
    if (params?.page) searchParams.append("page", String(params.page));
    const qs = searchParams.toString();
    return request<JobListResponse>(`/jobs${qs ? `?${qs}` : ""}`);
  },
  getJob: (id: string) => request<JobListing>(`/jobs/${id}`),
  triggerIngestion: () =>
    request<IngestionResult>("/jobs/ingest", {
      method: "POST",
    }),

  // Job Sources Management
  listJobSources: () => request<JobSourceItem[]>("/jobs/sources"),
  createJobSource: (data: {
    name: string;
    source_type: string;
    capabilities?: Record<string, any>;
    is_enabled?: boolean;
  }) =>
    request<JobSourceItem>("/jobs/sources", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateJobSource: (
    id: string,
    data: {
      name?: string;
      capabilities?: Record<string, any>;
      is_enabled?: boolean;
    }
  ) =>
    request<JobSourceItem>(`/jobs/sources/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  toggleJobSource: (id: string) =>
    request<JobSourceItem>(`/jobs/sources/${id}/toggle`, {
      method: "POST",
    }),
  deleteJobSource: (id: string) =>
    request<void>(`/jobs/sources/${id}`, {
      method: "DELETE",
    }),

  // Applications & Action Required
  prepareApplication: (jobId: string, payload?: { resume_id?: string; notes?: string }) =>
    request<ApplicationItem>(`/applications/${jobId}/prepare`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    }),
  listApplications: (params?: { status?: string; page?: number; page_size?: number }) => {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.append("status", params.status);
    if (params?.page) searchParams.append("page", String(params.page));
    if (params?.page_size) searchParams.append("page_size", String(params.page_size));
    const qs = searchParams.toString();
    return request<ApplicationListResponse>(`/applications${qs ? `?${qs}` : ""}`);
  },
  getApplication: (id: string) => request<ApplicationItem>(`/applications/${id}`),
  getApplicationStats: () => request<ApplicationStats>("/applications/stats"),
  exportApplicationsCsvUrl: () => `${API_BASE}/applications/export`,
  approveApplication: (id: string) =>
    request<ApplicationItem>(`/applications/${id}/approve`, {
      method: "POST",
    }),
  cancelApplication: (id: string) =>
    request<ApplicationItem>(`/applications/${id}/cancel`, {
      method: "POST",
    }),
  updateApplicationStatus: (id: string, status: string, notes?: string) =>
    request<ApplicationItem>(`/applications/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status, notes }),
    }),
  listInterviews: (appId: string) =>
    request<InterviewEventItem[]>(`/applications/${appId}/interviews`),
  scheduleInterview: (appId: string, data: Partial<InterviewEventItem>) =>
    request<InterviewEventItem>(`/applications/${appId}/interviews`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateInterview: (eventId: string, data: Partial<InterviewEventItem>) =>
    request<InterviewEventItem>(`/applications/interviews/${eventId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  deleteInterview: (eventId: string) =>
    request<void>(`/applications/interviews/${eventId}`, {
      method: "DELETE",
    }),
  approveAnswer: (appId: string, answerId: string, answerText?: string) =>
    request<ApplicationItem>(`/applications/${appId}/answers/${answerId}/approve`, {
      method: "POST",
      body: JSON.stringify({ answer_text: answerText ?? null }),
    }),
  listActionRequired: (status = "pending") =>
    request<ActionRequiredItem[]>(`/action-required?status=${status}`),
  resolveActionItem: (id: string, resolvedInput: Record<string, any>) =>
    request<ActionRequiredItem>(`/action-required/${id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ resolved_input: resolvedInput }),
    }),
  dismissActionItem: (id: string) =>
    request<ActionRequiredItem>(`/action-required/${id}/dismiss`, {
      method: "POST",
    }),

  // Automation / Background Scheduler
  getSchedulerStatus: () => request<SchedulerStatusResponse>("/automation/status"),
  triggerSchedulerCycle: () => request<Record<string, any>>("/automation/trigger", { method: "POST" }),
  configureScheduler: (config: {
    is_running?: boolean;
    interval_seconds?: number;
    auto_matching_enabled?: boolean;
  }) =>
    request<SchedulerStatusResponse>("/automation/config", {
      method: "POST",
      body: JSON.stringify(config),
    }),

  // Recruiter Outreach & Cover Letters
  generateCoverLetter: (data: {
    job_title: string;
    company_name: string;
    job_id?: string;
    job_description?: string;
  }) =>
    request<CoverLetterResponse>("/outreach/cover-letter", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  generateOutreachEmail: (data: {
    recruiter_name: string;
    company_name: string;
    job_title: string;
    recruiter_role?: string;
    job_id?: string;
  }) =>
    request<OutreachEmailResponse>("/outreach/email", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  generateLinkedInNote: (data: {
    recruiter_name: string;
    company_name: string;
    job_title: string;
  }) =>
    request<LinkedInNoteResponse>("/outreach/linkedin-note", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  listRecruiterContacts: () => request<RecruiterContact[]>("/outreach/contacts"),
  addRecruiterContact: (data: {
    company_name: string;
    name: string;
    role_title?: string;
    email?: string;
    linkedin_url?: string;
    job_listing_id?: string;
    notes?: string;
  }) =>
    request<RecruiterContact>("/outreach/contacts", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateContactStatus: (id: string, status: string, notes?: string) =>
    request<RecruiterContact>(`/outreach/contacts/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status, notes }),
    }),
  deleteRecruiterContact: (id: string) =>
    request<void>(`/outreach/contacts/${id}`, {
      method: "DELETE",
    }),

  // Analytics Funnel & Source ROI
  getFunnelAnalytics: () => request<AnalyticsFunnelResponse>("/analytics/funnel"),
  getSourcesROI: () => request<AnalyticsROIResponse>("/analytics/roi"),

  // Resume Tailor & Interview Prep
  tailorResume: (data: {
    job_title: string;
    company_name: string;
    job_id?: string;
    job_description?: string;
    resume_id?: string;
  }) =>
    request<ResumeTailorResponse>("/resumes/tailor", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  getInterviewPrep: (data: {
    job_title: string;
    company_name: string;
    job_id?: string;
    job_description?: string;
  }) =>
    request<InterviewPrepResponse>("/matches/interview-prep", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // In-App Notifications
  listNotifications: () => request<NotificationListResponse>("/notifications"),
  markNotificationRead: (id: string) =>
    request<NotificationItem>(`/notifications/${id}/read`, { method: "POST" }),
  markAllNotificationsRead: () =>
    request<{ message: string }>("/notifications/read-all", { method: "POST" }),

  // Settings & System Configuration
  getSettings: () => request<UserSettingsItem>("/settings"),
  updateSettings: (data: Partial<UserSettingsItem> & { gemini_api_key?: string }) =>
    request<UserSettingsItem>("/settings", {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  testAIConnection: (data: {
    provider: string;
    base_url?: string;
    model?: string;
    api_key?: string;
  }) =>
    request<AITestResponse>("/settings/test-ai", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  testWebhook: (data: { webhook_url?: string }) =>
    request<WebhookTestResponse>("/settings/test-webhook", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  testEmail: (data: { to_email?: string; backend?: string }) =>
    request<EmailTestResponse>("/settings/test-email", {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Audit Trail & Compliance Inspector
  listAuditLogs: (params?: { action?: string; actor_type?: string; page?: number; page_size?: number }) => {
    const searchParams = new URLSearchParams();
    if (params?.action) searchParams.append("action", params.action);
    if (params?.actor_type) searchParams.append("actor_type", params.actor_type);
    if (params?.page) searchParams.append("page", String(params.page));
    if (params?.page_size) searchParams.append("page_size", String(params.page_size));
    const qs = searchParams.toString();
    return request<AuditListResponse>(`/audit${qs ? `?${qs}` : ""}`);
  },
  getAuditSummary: () => request<AuditSummaryResponse>("/audit/summary"),
};
