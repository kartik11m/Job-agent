/**
 * Job Agent Browser Companion — Content Script
 * Handles job requirement extraction and safe client-side form autofill.
 */

function setInputValue(el, value) {
  if (!el || value === undefined || value === null) return;
  el.focus();
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.blur();
}

function extractJobDetails() {
  const host = window.location.hostname;
  let title = document.title || "";
  let company = "";
  let description = "";

  if (host.includes("greenhouse.io")) {
    const heading = document.querySelector(".app-title, h1.heading, #header h1");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector(".company-name, #header .company-name");
    if (compEl) company = compEl.innerText.trim();
    const descEl = document.querySelector("#content, #main, .content");
    if (descEl) description = descEl.innerText.slice(0, 3000);
  } else if (host.includes("lever.co")) {
    const heading = document.querySelector(".posting-headline h2");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector(".main-header-logo img, .posting-categories");
    if (compEl) company = compEl.alt || compEl.innerText.trim();
    const descEl = document.querySelector(".section-wrapper, .posting-page");
    if (descEl) description = descEl.innerText.slice(0, 3000);
  } else if (host.includes("linkedin.com")) {
    const heading = document.querySelector(".job-details-jobs-unified-top-card__job-title, h1.top-card-layout__title");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector(".job-details-jobs-unified-top-card__company-name, .topcard__org-name-link");
    if (compEl) company = compEl.innerText.trim();
    const descEl = document.querySelector("#job-details, .show-more-less-html__markup");
    if (descEl) description = descEl.innerText.slice(0, 3000);
  } else if (host.includes("naukri.com")) {
    const heading = document.querySelector("h1.styles_jd-header-title__rZwM1, .jd-header-title");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector("a.styles_jd-header-comp-name__MvqAI, .jd-header-comp-name");
    if (compEl) company = compEl.innerText.trim();
    const descEl = document.querySelector(".styles_job-desc-container__yE_4b, .dang-inner-html");
    if (descEl) description = descEl.innerText.slice(0, 3000);
  } else if (host.includes("indeed.")) {
    const heading = document.querySelector("h1.jobsearch-JobInfoHeader-title, h1");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector('[data-testid="inlineHeader-companyName"] a, .jobsearch-JobInfoHeader-companyName');
    if (compEl) company = compEl.innerText.trim();
    const descEl = document.querySelector("#jobDescriptionText");
    if (descEl) description = descEl.innerText.slice(0, 3000);
  } else if (host.includes("internshala.com")) {
    const heading = document.querySelector(".profile_on_detail_page, .heading_4_5");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector(".company_name a, .company_name");
    if (compEl) company = compEl.innerText.trim();
    const descEl = document.querySelector(".text-container, .internship_details");
    if (descEl) description = descEl.innerText.slice(0, 3000);
  } else {
    // Generic fallback
    const h1 = document.querySelector("h1");
    if (h1) title = h1.innerText.trim();
    description = document.body.innerText.slice(0, 2000);
  }

  return { title, company, description, url: window.location.href };
}

function autofillProfileForm(profile) {
  let fieldsFilled = 0;
  if (!profile) return { fieldsFilled };

  const fullName = profile.full_name || "";
  const names = fullName.split(" ");
  const firstName = names[0] || "";
  const lastName = names.slice(1).join(" ") || "";
  const email = profile.email || "";
  const phone = profile.phone || "";
  const location = profile.current_location || "";
  const linkedin = profile.linkedin_url || "";
  const github = profile.github_url || "";
  const portfolio = profile.portfolio_url || "";

  // Helper matching
  const findInput = (selectors) => {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  };

  // First name
  const fnInput = findInput([
    'input[name*="first_name" i]',
    'input[id*="first_name" i]',
    'input[autocomplete="given-name"]',
    'input[name="first-name"]',
  ]);
  if (fnInput && firstName) {
    setInputValue(fnInput, firstName);
    fieldsFilled++;
  }

  // Last name
  const lnInput = findInput([
    'input[name*="last_name" i]',
    'input[id*="last_name" i]',
    'input[autocomplete="family-name"]',
    'input[name="last-name"]',
  ]);
  if (lnInput && lastName) {
    setInputValue(lnInput, lastName);
    fieldsFilled++;
  }

  // Full name if single field
  if (!fnInput && !lnInput) {
    const fullInput = findInput([
      'input[name*="full_name" i]',
      'input[name*="candidate_name" i]',
      'input[name="name"]',
      'input[autocomplete="name"]',
    ]);
    if (fullInput && fullName) {
      setInputValue(fullInput, fullName);
      fieldsFilled++;
    }
  }

  // Email
  const emailInput = findInput([
    'input[type="email"]',
    'input[name*="email" i]',
    'input[id*="email" i]',
    'input[autocomplete="email"]',
  ]);
  if (emailInput && email) {
    setInputValue(emailInput, email);
    fieldsFilled++;
  }

  // Phone
  const phoneInput = findInput([
    'input[type="tel"]',
    'input[name*="phone" i]',
    'input[id*="phone" i]',
    'input[autocomplete="tel"]',
  ]);
  if (phoneInput && phone) {
    setInputValue(phoneInput, phone);
    fieldsFilled++;
  }

  // Location / City
  const locInput = findInput([
    'input[name*="location" i]',
    'input[name*="city" i]',
    'input[id*="location" i]',
  ]);
  if (locInput && location) {
    setInputValue(locInput, location);
    fieldsFilled++;
  }

  // LinkedIn URL
  const liInput = findInput([
    'input[name*="linkedin" i]',
    'input[id*="linkedin" i]',
    'input[placeholder*="linkedin" i]',
  ]);
  if (liInput && linkedin) {
    setInputValue(liInput, linkedin);
    fieldsFilled++;
  }

  // GitHub / Website
  const ghInput = findInput([
    'input[name*="github" i]',
    'input[id*="github" i]',
    'input[placeholder*="github" i]',
  ]);
  if (ghInput && github) {
    setInputValue(ghInput, github);
    fieldsFilled++;
  }

  const siteInput = findInput([
    'input[name*="website" i]',
    'input[name*="portfolio" i]',
    'input[id*="website" i]',
  ]);
  if (siteInput && (portfolio || github)) {
    setInputValue(siteInput, portfolio || github);
    fieldsFilled++;
  }

  // Notice Period (Naukri / Internshala / Custom ATS)
  const noticeInput = findInput([
    'input[name*="notice" i]',
    'input[id*="notice" i]',
    'input[placeholder*="notice" i]',
  ]);
  const noticePeriod = profile.notice_period_days !== undefined ? String(profile.notice_period_days) : "15";
  if (noticeInput) {
    setInputValue(noticeInput, noticePeriod);
    fieldsFilled++;
  }

  // Years of Experience
  const expInput = findInput([
    'input[name*="experience" i]',
    'input[id*="experience" i]',
    'input[aria-label*="experience" i]',
  ]);
  if (expInput) {
    setInputValue(expInput, "3");
    fieldsFilled++;
  }

  // Internshala / General Cover Letter / Why should we hire you?
  const coverLetterInput = findInput([
    'textarea[name*="cover" i]',
    'textarea[id*="cover" i]',
    'textarea[placeholder*="why should" i]',
    'textarea[name*="why" i]',
    'textarea[id*="why" i]',
  ]);
  if (coverLetterInput && !coverLetterInput.value) {
    const pitch = `Hi, I am an experienced software engineer skilled in Full-Stack development. I have hands-on experience building scalable applications, working with modern web frameworks, and delivering high quality code. I am eager to contribute immediately and would love to discuss this opportunity.`;
    setInputValue(coverLetterInput, pitch);
    fieldsFilled++;
  }

  return { fieldsFilled };
}

// ── Auto-Apply Click & Multi-Step Assistant ─────────────────────────────────
async function triggerAutoApply(profile) {
  // 1. Try to find and click the Apply / Easy Apply button
  const applyButtonSelectors = [
    // LinkedIn Easy Apply
    'button.jobs-apply-button',
    'button[aria-label*="Easy Apply" i]',
    '.jobs-s-apply button',
    // Naukri Apply
    'button.apply-button',
    '#apply-button',
    'button[title="Apply"]',
    // Indeed Apply
    '#indeedApplyButton',
    'button[data-testid="indeedApplyButton"]',
    // Internshala
    '#easy_apply_button',
    '.btn.btn-primary.easy_apply_button',
    '#continue_button',
  ];

  let clicked = false;
  for (const sel of applyButtonSelectors) {
    const btn = document.querySelector(sel);
    if (btn && btn.offsetParent !== null) {
      btn.scrollIntoView({ behavior: "smooth", block: "center" });
      btn.click();
      clicked = true;
      break;
    }
  }

  // 2. Wait a moment for modal / drawer to open, then autofill
  await new Promise((r) => setTimeout(r, 1200));
  const res = autofillProfileForm(profile);

  // 3. Look for "Next" or "Review" button in modals
  const nextSelectors = [
    'button[aria-label="Continue to next step"]',
    'button[aria-label="Review your application"]',
    'footer button.artdeco-button--primary',
    '#next-button',
    'button.btn-primary',
  ];

  let nextClicked = false;
  for (const nSel of nextSelectors) {
    const nBtn = document.querySelector(nSel);
    if (nBtn && nBtn.offsetParent !== null && !nBtn.disabled) {
      nBtn.click();
      nextClicked = true;
      break;
    }
  }

  return {
    clickedApply: clicked,
    fieldsFilled: res.fieldsFilled,
    advancedNext: nextClicked,
  };
}

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "extract_job") {
    const data = extractJobDetails();
    sendResponse(data);
  } else if (request.action === "autofill") {
    const result = autofillProfileForm(request.profile);
    sendResponse(result);
  } else if (request.action === "auto_apply") {
    triggerAutoApply(request.profile).then((result) => {
      sendResponse(result);
    });
    return true; // Keep message channel open for async response
  }
  return true;
});
