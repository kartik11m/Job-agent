import { Page } from "playwright";
import { ApplicationSubmissionJobData, SubmissionResult } from "../types.js";
import { detectCaptchaOrBotGate } from "../browser/session.js";

export async function submitLeverApplication(
  page: Page,
  data: ApplicationSubmissionJobData,
  dryRun = false
): Promise<SubmissionResult> {
  try {
    await page.goto(data.applyUrl, { waitUntil: "networkidle", timeout: 30000 });

    const botCheck = await detectCaptchaOrBotGate(page);
    if (botCheck.detected) {
      return {
        success: false,
        status: "manual_required",
        requiresManualIntervention: true,
        manualInterventionReason: `Lever board protected by ${botCheck.type}. Human verification required.`,
      };
    }

    // Fill standard Lever fields
    const nameInput = await page.$("input[name='name']");
    if (nameInput) await nameInput.fill(data.candidateProfile.fullName);

    const emailInput = await page.$("input[name='email']");
    if (emailInput) await emailInput.fill(data.candidateProfile.email);

    if (data.candidateProfile.phone) {
      const phoneInput = await page.$("input[name='phone']");
      if (phoneInput) await phoneInput.fill(data.candidateProfile.phone);
    }

    if (data.candidateProfile.linkedinUrl) {
      const linkedinInput = await page.$("input[name*='LinkedIn' i], input[name*='urls[LinkedIn]']");
      if (linkedinInput) await linkedinInput.fill(data.candidateProfile.linkedinUrl);
    }

    if (data.candidateProfile.githubUrl) {
      const githubInput = await page.$("input[name*='GitHub' i], input[name*='urls[GitHub]']");
      if (githubInput) await githubInput.fill(data.candidateProfile.githubUrl);
    }

    if (data.candidateProfile.portfolioUrl) {
      const portfolioInput = await page.$("input[name*='Portfolio' i], input[name*='urls[Portfolio]']");
      if (portfolioInput) await portfolioInput.fill(data.candidateProfile.portfolioUrl);
    }

    const screenshotBuffer = await page.screenshot({ fullPage: true });
    const screenshotBase64 = screenshotBuffer.toString("base64");

    if (dryRun) {
      return {
        success: true,
        status: "manual_required",
        requiresManualIntervention: true,
        manualInterventionReason: "Dry-run mode: Lever form filled for manual review.",
        screenshotBase64,
      };
    }

    const submitBtn = await page.$("button#btn-submit, button[type='submit']:has-text('Submit application')");
    if (!submitBtn) {
      return {
        success: false,
        status: "failed",
        failureReason: "Submit button not found on Lever page.",
        screenshotBase64,
      };
    }

    await submitBtn.click();
    await page.waitForTimeout(3000);

    const pageText = await page.innerText("body");
    const isSuccess =
      page.url().includes("/thanks") ||
      pageText.toLowerCase().includes("application submitted") ||
      pageText.toLowerCase().includes("thank you for applying");

    return {
      success: isSuccess,
      status: isSuccess ? "submitted" : "failed",
      failureReason: isSuccess ? undefined : "Submission confirmation not received.",
      screenshotBase64,
    };
  } catch (error: any) {
    return {
      success: false,
      status: "failed",
      failureReason: error.message || "Unknown error during Lever submission",
    };
  }
}
