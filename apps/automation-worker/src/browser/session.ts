import { chromium, Browser, BrowserContext, Page } from "playwright";

export interface BrowserSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  close: () => Promise<void>;
}

export async function createBrowserSession(): Promise<BrowserSession> {
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-accelerated-2d-canvas",
      "--no-first-run",
      "--no-zygote",
      "--disable-gpu",
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    locale: "en-US",
  });

  const page = await context.newPage();

  return {
    browser,
    context,
    page,
    close: async () => {
      try {
        await page.close();
      } catch {}
      try {
        await context.close();
      } catch {}
      try {
        await browser.close();
      } catch {}
    },
  };
}

/**
 * Checks if the current page contains a CAPTCHA or anti-bot challenge.
 * We adhere to the rule: NEVER bypass or solve CAPTCHAs programmatically.
 * If detected, we immediately return true so the job can be marked as 'manual_required'.
 */
export async function detectCaptchaOrBotGate(page: Page): Promise<{ detected: boolean; type?: string }> {
  try {
    const pageContent = await page.content();
    const lowerContent = pageContent.toLowerCase();

    // 1. Cloudflare Turnstile / Challenge
    if (
      lowerContent.includes("challenges.cloudflare.com") ||
      lowerContent.includes("cf-turnstile") ||
      (await page.$("iframe[src*='challenges.cloudflare.com']")) !== null
    ) {
      return { detected: true, type: "Cloudflare Turnstile" };
    }

    // 2. Google reCAPTCHA
    if (
      lowerContent.includes("google.com/recaptcha") ||
      (await page.$("iframe[src*='recaptcha']")) !== null ||
      (await page.$(".g-recaptcha")) !== null
    ) {
      return { detected: true, type: "Google reCAPTCHA" };
    }

    // 3. hCaptcha
    if (
      lowerContent.includes("hcaptcha.com") ||
      (await page.$("iframe[src*='hcaptcha.com']")) !== null
    ) {
      return { detected: true, type: "hCaptcha" };
    }

    // 4. Arkose Labs / FunCaptcha
    if (lowerContent.includes("arkoselabs.com") || lowerContent.includes("funcaptcha")) {
      return { detected: true, type: "Arkose FunCaptcha" };
    }

    return { detected: false };
  } catch {
    return { detected: false };
  }
}
