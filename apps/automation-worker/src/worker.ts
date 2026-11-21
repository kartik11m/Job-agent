import { Worker, Job } from "bullmq";
import { Redis } from "ioredis";
import { createBrowserSession } from "./browser/session.js";
import { submitGreenhouseApplication } from "./integrations/greenhouse.js";
import { submitLeverApplication } from "./integrations/lever.js";
import { ApplicationSubmissionJobData, SubmissionResult } from "./types.js";

const REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379/0";
const API_BASE_URL = process.env.API_INTERNAL_URL || "http://127.0.0.1:8000";

const connection = new Redis(REDIS_URL, {
  maxRetriesPerRequest: null,
});

console.log("[Worker] Initializing Automation Submission Worker...");

async function processSubmission(job: Job<ApplicationSubmissionJobData>): Promise<SubmissionResult> {
  const data = job.data;
  console.log(`[Worker] Processing submission for application: ${data.applicationId} (${data.applyUrl})`);

  const url = data.applyUrl.toLowerCase();

  // Rule 1: LinkedIn prohibition - strict compliance
  if (url.includes("linkedin.com")) {
    console.log(`[Worker] LinkedIn URL detected. Policy strictly mandates manual link application.`);
    return {
      success: false,
      status: "manual_required",
      requiresManualIntervention: true,
      manualInterventionReason: "LinkedIn terms prohibit automated browser submissions. Apply manually via direct link.",
    };
  }

  // Create isolated Playwright session
  const session = await createBrowserSession();

  try {
    let result: SubmissionResult;

    if (url.includes("greenhouse.io")) {
      console.log(`[Worker] Routing to Greenhouse adapter...`);
      result = await submitGreenhouseApplication(session.page, data, false);
    } else if (url.includes("lever.co")) {
      console.log(`[Worker] Routing to Lever adapter...`);
      result = await submitLeverApplication(session.page, data, false);
    } else {
      console.log(`[Worker] Unknown ATS board. Flagging for manual application.`);
      result = {
        success: false,
        status: "manual_required",
        requiresManualIntervention: true,
        manualInterventionReason: "Custom or unsupported ATS form. Manual application required.",
      };
    }

    console.log(`[Worker] Submission outcome for ${data.applicationId}: ${result.status}`);

    // Report outcome back to FastAPI backend
    try {
      await fetch(`${API_BASE_URL}/api/v1/applications/${data.applicationId}/result`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: result.status,
          platform_application_id: result.platformApplicationId,
          failure_reason: result.failureReason,
          requires_manual_intervention: result.requiresManualIntervention || false,
          manual_intervention_reason: result.manualInterventionReason,
        }),
      });
      console.log(`[Worker] Successfully synced application ${data.applicationId} status to API.`);
    } catch (syncErr) {
      console.error(`[Worker] Failed to sync status with API:`, syncErr);
    }

    return result;
  } finally {
    await session.close();
  }
}

const worker = new Worker<ApplicationSubmissionJobData, SubmissionResult>(
  "application-submission",
  async (job) => {
    return await processSubmission(job);
  },
  {
    connection,
    concurrency: 2, // run at most 2 browser sessions in parallel to avoid CPU spikes
  }
);

worker.on("completed", (job, result) => {
  console.log(`[Worker] Job ${job.id} completed with status: ${result.status}`);
});

worker.on("failed", (job, err) => {
  console.error(`[Worker] Job ${job?.id} failed with error:`, err);
});

console.log("[Worker] Listening for application-submission jobs on Redis queue...");
