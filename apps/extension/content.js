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
    const heading = document.querySelector(
      ".job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title, h1.top-card-layout__title, h1.t-24, h2.t-24, .jobs-details__main-content h1, h1"
    );
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector(
      ".job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name, .jobs-unified-top-card__subtitle-primary-grouping a, .topcard__org-name-link, .job-details-jobs-unified-top-card__primary-description-container a, .job-details-jobs-unified-top-card__subtitle-primary-grouping"
    );
    if (compEl) company = compEl.innerText.trim();
    const descEl = document.querySelector("#job-details, .show-more-less-html__markup, .jobs-description__content");
    if (descEl) description = descEl.innerText.slice(0, 3000);

    if (!company && document.title.includes("-")) {
      const parts = document.title.split("-");
      if (parts.length >= 2) {
        if (!title) title = parts[0].trim();
        company = parts[1].replace(/\|.*$/, "").trim();
      }
    }
    if (!company) company = "LinkedIn Job Target";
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

// ── Floating Live Status Overlay on Webpage ─────────────────────────────────
function updateOnScreenBadge(msg, applied = 0, total = 0, active = true) {
  let badge = document.getElementById("job-agent-autopilot-overlay");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "job-agent-autopilot-overlay";
    badge.style.position = "fixed";
    badge.style.bottom = "24px";
    badge.style.right = "24px";
    badge.style.zIndex = "999999";
    badge.style.background = "rgba(15, 23, 42, 0.95)";
    badge.style.color = "#f8fafc";
    badge.style.border = "1px solid rgba(56, 189, 248, 0.4)";
    badge.style.borderRadius = "12px";
    badge.style.padding = "14px 18px";
    badge.style.boxShadow = "0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 0 15px rgba(56, 189, 248, 0.2)";
    badge.style.fontFamily = "system-ui, -apple-system, sans-serif";
    badge.style.fontSize = "13px";
    badge.style.maxWidth = "320px";
    badge.style.backdropFilter = "blur(12px)";
    document.body.appendChild(badge);
  }

  if (!active) {
    badge.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span style="font-weight:700; color:#38bdf8;">⚡ Job Agent</span>
        <button id="ja-close-badge" style="background:none; border:none; color:#94a3b8; cursor:pointer; font-size:16px;">✕</button>
      </div>
      <div style="margin-top:6px; color:#10b981; font-weight:600;">✓ Auto-Pilot Complete!</div>
      <div style="font-size:11px; color:#94a3b8; margin-top:2px;">Submitted ${applied} applications.</div>
    `;
    document.getElementById("ja-close-badge")?.addEventListener("click", () => badge.remove());
    return;
  }

  badge.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
      <span style="font-weight:700; color:#38bdf8; display:flex; align-items:center; gap:6px;">
        <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#10b981; box-shadow:0 0 8px #10b981;"></span>
        Auto-Pilot Running
      </span>
      <span style="background:rgba(56,189,248,0.15); color:#38bdf8; font-size:10px; font-weight:700; padding:2px 6px; border-radius:999px;">
        ${applied}/${total} Applied
      </span>
    </div>
    <div style="font-size:12px; color:#cbd5e1; margin-bottom:8px;">${msg}</div>
    <button id="ja-stop-btn" style="width:100%; padding:6px; background:#ef4444; color:#fff; border:none; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer;">
      🛑 Stop Auto-Pilot
    </button>
  `;

  document.getElementById("ja-stop-btn")?.addEventListener("click", () => {
    window.__JOB_AGENT_STOP = true;
    updateOnScreenBadge("Stopping after current step...", applied, total, false);
  });
}

// ── Complete Batch Auto-Pilot Engine ────────────────────────────────────────
async function runBatchAutoPilot(profile) {
  window.__JOB_AGENT_STOP = false;
  const host = window.location.hostname;
  let appliedCount = 0;

  // ── 1. LinkedIn Batch Loop ────────────────────────────────────────────────
  if (host.includes("linkedin.com")) {
    const cardSelectors = [
      ".jobs-search-results__list-item",
      ".scaffold-layout__list-container li",
      ".jobs-search-results-list li",
      "[data-occludable-job-id]",
    ];

    let cards = [];
    for (const sel of cardSelectors) {
      const found = document.querySelectorAll(sel);
      if (found.length > 0) {
        cards = Array.from(found);
        break;
      }
    }

    if (cards.length === 0) {
      updateOnScreenBadge("No job cards detected. Ensure you are on a LinkedIn Job Search page.", 0, 0, false);
      return { total: 0, applied: 0 };
    }

    updateOnScreenBadge(`Found ${cards.length} jobs on page. Starting sequence...`, 0, cards.length, true);

    for (let i = 0; i < cards.length; i++) {
      if (window.__JOB_AGENT_STOP) break;

      const card = cards[i];
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      updateOnScreenBadge(`Inspecting Job ${i + 1} of ${cards.length}...`, appliedCount, cards.length, true);

      // Click card to open detail view
      const clickTarget = card.querySelector("a.job-card-container__link, a.job-card-list__title, .job-card-container") || card;
      clickTarget.click();
      await new Promise((r) => setTimeout(r, 1800));

      if (window.__JOB_AGENT_STOP) break;

      // Check for Easy Apply button
      const applyBtn = document.querySelector(".jobs-apply-button, button[aria-label*='Easy Apply' i]");
      if (!applyBtn || applyBtn.disabled || applyBtn.innerText.includes("Applied")) {
        updateOnScreenBadge(`Job ${i + 1}: Skipping (External apply or already submitted)`, appliedCount, cards.length, true);
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }

      // Click Easy Apply
      applyBtn.click();
      await new Promise((r) => setTimeout(r, 1500));

      // Multi-step modal loop
      let step = 0;
      let submitted = false;

      while (step < 7 && !window.__JOB_AGENT_STOP) {
        step++;
        autofillProfileForm(profile);

        // Check for common radio answers
        const radioYes = document.querySelectorAll('input[type="radio"][value="Yes"], input[type="radio"][id*="yes" i]');
        radioYes.forEach((r) => { if (!r.checked) r.click(); });

        const submitBtn = document.querySelector('button[aria-label="Submit application" i]');
        if (submitBtn) {
          submitBtn.click();
          submitted = true;
          appliedCount++;
          updateOnScreenBadge(`✓ Successfully submitted Job ${i + 1}!`, appliedCount, cards.length, true);
          await new Promise((r) => setTimeout(r, 1500));
          // Dismiss confirmation
          const dismiss = document.querySelector('button[aria-label="Dismiss" i]');
          if (dismiss) dismiss.click();
          break;
        }

        const nextBtn = document.querySelector(
          'button[aria-label="Continue to next step" i], button[aria-label="Review your application" i], footer button.artdeco-button--primary'
        );

        if (nextBtn && !nextBtn.disabled) {
          nextBtn.click();
          await new Promise((r) => setTimeout(r, 1200));
        } else {
          // If stuck on unanswerable question, close and continue
          const closeBtn = document.querySelector('button[aria-label="Dismiss" i]');
          if (closeBtn) {
            closeBtn.click();
            await new Promise((r) => setTimeout(r, 500));
            // Confirm discard if prompt appears
            const discardBtn = document.querySelector('button[data-control-name="discard_application_confirm_btn"]');
            if (discardBtn) discardBtn.click();
          }
          break;
        }
      }

      // Humanized jitter between jobs
      const waitTime = 1500 + Math.floor(Math.random() * 1500);
      await new Promise((r) => setTimeout(r, waitTime));
    }

    updateOnScreenBadge("Batch completed!", appliedCount, cards.length, false);
    return { total: cards.length, applied: appliedCount };
  }

  // ── 2. Naukri / Indeed / Internshala Batch Loop ───────────────────────────
  const genericJobCards = document.querySelectorAll(
    ".srp-jobtuple-wrapper, .jobTuple, .job_seen_beacon, .internship_meta, article.job"
  );

  if (genericJobCards.length > 0) {
    updateOnScreenBadge(`Found ${genericJobCards.length} listings. Executing...`, 0, genericJobCards.length, true);
    for (let i = 0; i < genericJobCards.length; i++) {
      if (window.__JOB_AGENT_STOP) break;
      const card = genericJobCards[i];
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.click();
      await new Promise((r) => setTimeout(r, 1500));
      const res = await triggerAutoApply(profile);
      if (res.clickedApply) appliedCount++;
      updateOnScreenBadge(`Processed listing ${i + 1} of ${genericJobCards.length}...`, appliedCount, genericJobCards.length, true);
      await new Promise((r) => setTimeout(r, 2000));
    }
    updateOnScreenBadge("Batch complete!", appliedCount, genericJobCards.length, false);
    return { total: genericJobCards.length, applied: appliedCount };
  }

  // Single page fallback
  const single = await triggerAutoApply(profile);
  updateOnScreenBadge("Page applied!", single.clickedApply ? 1 : 0, 1, false);
  return { total: 1, applied: single.clickedApply ? 1 : 0 };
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
  } else if (request.action === "batch_autopilot") {
    runBatchAutoPilot(request.profile).then((result) => {
      sendResponse(result);
    });
    return true;
  } else if (request.action === "stop_autopilot") {
    window.__JOB_AGENT_STOP = true;
    sendResponse({ stopped: true });
  }
  return true;
});

// ── Persistent In-Page Dock (Never Closes When Minimizing or Switching Tabs) ─
function mountPersistentDock() {
  if (document.getElementById("job-agent-persistent-dock")) return;

  const dock = document.createElement("div");
  dock.id = "job-agent-persistent-dock";
  dock.style.cssText = `
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 999999;
    display: flex;
    align-items: center;
    gap: 8px;
    background: rgba(15, 23, 42, 0.95);
    border: 1px solid rgba(56, 189, 248, 0.4);
    border-radius: 999px;
    padding: 7px 16px 7px 12px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6), 0 0 16px rgba(56, 189, 248, 0.25);
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 12px;
    backdrop-filter: blur(12px);
    transition: transform 0.2s ease, opacity 0.2s ease;
  `;

  dock.innerHTML = `
    <span style="font-weight: 800; color: #38bdf8; display: flex; align-items: center; gap: 4px; cursor: default; user-select: none;">
      ⚡ Job Agent
    </span>
    <button id="ja-dock-autopilot" style="
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      color: #fff;
      border: none;
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 4px;
      box-shadow: 0 2px 8px rgba(16, 185, 129, 0.4);
    ">
      🚀 Start Auto-Pilot
    </button>
    <button id="ja-dock-autofill" style="
      background: rgba(255, 255, 255, 0.1);
      color: #cbd5e1;
      border: 1px solid rgba(255, 255, 255, 0.2);
      border-radius: 999px;
      padding: 6px 12px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    ">
      🪄 Autofill
    </button>
  `;

  document.body.appendChild(dock);

  document.getElementById("ja-dock-autopilot")?.addEventListener("click", async () => {
    const btn = document.getElementById("ja-dock-autopilot");
    btn.innerText = "⏳ Loading...";
    dock.style.display = "none"; // Hide pill while HUD takes over
    try {
      const res = await fetch("http://localhost:8000/api/v1/profile");
      const profile = await res.json();
      runBatchAutoPilot(profile);
    } catch {
      alert("Job Agent backend is running on http://localhost:8000. Please ensure containers are up.");
      btn.innerText = "🚀 Start Auto-Pilot";
      dock.style.display = "flex";
    }
  });

  document.getElementById("ja-dock-autofill")?.addEventListener("click", async () => {
    const btn = document.getElementById("ja-dock-autofill");
    btn.innerText = "Filling...";
    try {
      const res = await fetch("http://localhost:8000/api/v1/profile");
      const profile = await res.json();
      const r = autofillProfileForm(profile);
      btn.innerText = `✓ ${r.fieldsFilled} filled`;
      setTimeout(() => (btn.innerText = "🪄 Autofill"), 3000);
    } catch {
      alert("Job Agent backend is running on http://localhost:8000. Please ensure containers are up.");
      btn.innerText = "🪄 Autofill";
    }
  });
}

// Automatically mount dock on target platforms after page loads
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => setTimeout(mountPersistentDock, 1500));
} else {
  setTimeout(mountPersistentDock, 1500);
}
