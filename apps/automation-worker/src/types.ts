export interface ApplicationSubmissionJobData {
  applicationId: string;
  userId: string;
  jobListingId: string;
  applyUrl: string;
  resumeStorageKey?: string;
  candidateProfile: {
    fullName: string;
    email: string;
    phone?: string;
    currentLocation?: string;
    linkedinUrl?: string;
    githubUrl?: string;
    portfolioUrl?: string;
  };
  answers: Array<{
    questionText: string;
    answerText: string;
    approved: boolean;
  }>;
}

export interface SubmissionResult {
  success: boolean;
  status: "submitted" | "manual_required" | "failed";
  platformApplicationId?: string;
  failureReason?: string;
  requiresManualIntervention?: boolean;
  manualInterventionReason?: string;
  screenshotBase64?: string;
}
