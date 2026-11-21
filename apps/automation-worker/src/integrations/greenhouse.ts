import { Page } from "playwright";
import { ApplicationSubmissionJobData, SubmissionResult } from "../types.js";
import { detectCaptchaOrBotGate } from "../browser/session.js";

export async function submitGreenhouseApplication(
  page: Page,
  data: ApplicationSubmissionJobData,
  dryRun = false
): Promise<SubmissionResult> {
  try {
    await page.goto(data.applyUrl, { waitUntil: "networkidle", timeout: 30000 });

    // Step 1: Anti-bot / CAPTCHA gate check
    const botCheck = await detectCaptchaOrBotGate(page);
    if (botCheck.detected) {
      return {
        success: false,
        status: "manual_required",
        requiresManualIntervention: true,
        manualInterventionReason: `Platform protected by ${botCheck.type}. Human verification required.`,
      };
    }

    // Step 2: Split name
    const nameParts = data.candidateProfile.fullName.trim().split(/\s+/);
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || nameParts[0] || "";

    // Step 3: Fill Standard Fields
    const firstNameInput = await page.$("input#first_name, input[name*='first_name' i]");
    if (firstNameInput) await firstNameInput.fill(firstName);

    const lastNameInput = await page.$("input#last_name, input[name*='last_name' i]");
    if (lastNameInput) await lastNameInput.fill(lastName);

    const emailInput = await page.$("input#email, input[name*='email' i]");
    if (emailInput) await emailInput.fill(data.candidateProfile.email);

    const phoneInput = await page.$("input#phone, input[name*='phone' i]");
    if (phoneInput && data.candidateProfile.phone) {
      await phoneInput.fill(data.candidateProfile.phone);
    }

    // Step 4: Social / Link inputs
    if (data.candidateProfile.linkedinUrl) {
      const linkedinInput = await page.$(
        "input[id*='linkedin' i], input[name*='linkedin' i], input[aria-label*='linkedin' i]"
      );
      if (linkedinInput) await linkedinInput.fill(data.candidateProfile.linkedinUrl);
    }

    if (data.candidateProfile.githubUrl) {
      const githubInput = await page.$(
        "input[id*='github' i], input[name*='github' i], input[aria-label*='github' i]"
      );
      if (githubInput) await githubInput.fill(data.candidateProfile.githubUrl);
    }

    if (data.candidateProfile.portfolioUrl) {
      const websiteInput = await page.$(
        "input[id*='website' i], input[name*='website' i], input[aria-label*='portfolio' i]"
      );
      if (websiteInput) await websiteInput.fill(data.candidateProfile.portfolioUrl);
    }

    // Step 5: Fill Approved Answers
    for (const ans of data.answers) {
      if (!ans.approved || !ans.answerText) continue;

      // Locate textarea or text input by question label or text
      const escapedQuestion = ans.questionText.slice(0, 30).replace(/["'\\]/g, "");
      const field = await page.$(
        `textarea:below(:text("${escapedQuestion}")), input[type='text']:below(:text("${escapedQuestion}"))`
      );
      if (field) {
        await field.fill(ans.answerText);
      }
    }

    // Capture screenshot before submit
    const screenshotBuffer = await page.screenshot({ fullPage: true });
    const screenshotBase64 = screenshotBuffer.toString("base64");

    if (dryRun) {
      return {
        success: true,
        status: "manual_required",
        requiresManualIntervention: true,
        manualInterventionReason: "Dry-run mode: form pre-filled successfully for manual review.",
        screenshotBase64,
      };
    }

    // Step 6: Locate and click Submit
    const submitBtn = await page.$(
      "input#submit_app, button#submit_app, button[type='submit']:has-text('Submit Application')"
    );
    if (!submitBtn) {
      return {
        success: false,
        status: "failed",
        failureReason: "Submit button could not be located on the page.",
        screenshotBase64,
      };
    }

    await submitBtn.click();
    await page.waitForTimeout(3000);

    // Verify submission success indicators
    const currentUrl = page.url();
    const pageText = await page.innerText("body");
    const isSuccess =
      currentUrl.includes("/confirmation") ||
      currentUrl.includes("submitted") ||
      pageText.toLowerCase().includes("thank you for applying") ||
      pageText.toLowerCase().includes("application submitted");

    if (isSuccess) {
      return {
        success: true,
        status: "submitted",
        screenshotBase64,
      };
    } else {
      return {
        success: false,
        status: "failed",
        failureReason: "Page did not navigate to confirmation or show success message after submission.",
        screenshotBase64,
      };
    }
  } catch (error: any) {
    return {
      success: false,
      status: "failed",
      failureReason: error.message || "Unknown error during Greenhouse submission",
    };
  }
}
