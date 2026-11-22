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
    // Try multiple selectors in priority order
    const titleSelectors = [
      ".job-details-jobs-unified-top-card__job-title h1",
      ".jobs-unified-top-card__job-title h1",
      ".jobs-unified-top-card__job-title",
      ".job-details-jobs-unified-top-card__job-title",
      "h1.top-card-layout__title",
      "h1.t-24",
      ".jobs-details__main-content h1",
      "h1",
    ];
    for (const sel of titleSelectors) {
      const el = document.querySelector(sel);
      if (el && el.innerText.trim()) { title = el.innerText.trim(); break; }
    }
    const companySelectors = [
      ".job-details-jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      ".jobs-unified-top-card__company-name a",
      ".jobs-unified-top-card__subtitle-primary-grouping a",
      ".topcard__org-name-link",
      ".job-details-jobs-unified-top-card__primary-description-container a",
    ];
    for (const sel of companySelectors) {
      const el = document.querySelector(sel);
      if (el && el.innerText.trim()) { company = el.innerText.trim(); break; }
    }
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
    const heading = document.querySelector("h1.styles_jd-header-title__rZwM1, .jd-header-title, h1");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector("a.styles_jd-header-comp-name__MvqAI, .jd-header-comp-name, .comp-name");
    if (compEl) company = compEl.innerText.trim();
    const descEl = document.querySelector(".styles_job-desc-container__yE_4b, .dang-inner-html, .job-desc");
    if (descEl) description = descEl.innerText.slice(0, 3000);
  } else if (host.includes("indeed.")) {
    const heading = document.querySelector("h1.jobsearch-JobInfoHeader-title, h1[data-testid='jobsearch-JobInfoHeader-title'], h1");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector('[data-testid="inlineHeader-companyName"] a, .jobsearch-JobInfoHeader-companyName, [data-testid="employer-name"]');
    if (compEl) company = compEl.innerText.trim();
    const descEl = document.querySelector("#jobDescriptionText");
    if (descEl) description = descEl.innerText.slice(0, 3000);
  } else if (host.includes("internshala.com")) {
    const heading = document.querySelector(".profile_on_detail_page, .heading_4_5, h1.heading_4_5");
    if (heading) title = heading.innerText.trim();
    const compEl = document.querySelector(".company_name a, .company_name, .heading_6");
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
  if (fnInput && firstName) { setInputValue(fnInput, firstName); fieldsFilled++; }

  // Last name
  const lnInput = findInput([
    'input[name*="last_name" i]',
    'input[id*="last_name" i]',
    'input[autocomplete="family-name"]',
    'input[name="last-name"]',
  ]);
  if (lnInput && lastName) { setInputValue(lnInput, lastName); fieldsFilled++; }

  // Full name if single field
  if (!fnInput && !lnInput) {
    const fullInput = findInput([
      'input[name*="full_name" i]',
      'input[name*="candidate_name" i]',
      'input[name="name"]',
      'input[autocomplete="name"]',
    ]);
    if (fullInput && fullName) { setInputValue(fullInput, fullName); fieldsFilled++; }
  }

  // Email
  const emailInput = findInput([
    'input[type="email"]',
    'input[name*="email" i]',
    'input[id*="email" i]',
    'input[autocomplete="email"]',
  ]);
  if (emailInput && email) { setInputValue(emailInput, email); fieldsFilled++; }

  // Phone
  const phoneInput = findInput([
    'input[type="tel"]',
    'input[name*="phone" i]',
    'input[id*="phone" i]',
    'input[autocomplete="tel"]',
  ]);
  if (phoneInput && phone) { setInputValue(phoneInput, phone); fieldsFilled++; }

  // Location / City
  const locInput = findInput([
    'input[name*="location" i]',
    'input[name*="city" i]',
    'input[id*="location" i]',
  ]);
  if (locInput && location) { setInputValue(locInput, location); fieldsFilled++; }

  // LinkedIn URL
  const liInput = findInput([
    'input[name*="linkedin" i]',
    'input[id*="linkedin" i]',
    'input[placeholder*="linkedin" i]',
  ]);
  if (liInput && linkedin) { setInputValue(liInput, linkedin); fieldsFilled++; }

  // GitHub / Website
  const ghInput = findInput([
    'input[name*="github" i]',
    'input[id*="github" i]',
    'input[placeholder*="github" i]',
  ]);
  if (ghInput && github) { setInputValue(ghInput, github); fieldsFilled++; }

  const siteInput = findInput([
    'input[name*="website" i]',
    'input[name*="portfolio" i]',
    'input[id*="website" i]',
  ]);
  if (siteInput && (portfolio || github)) { setInputValue(siteInput, portfolio || github); fieldsFilled++; }

  // Notice Period
  const noticeInput = findInput([
    'input[name*="notice" i]',
    'input[id*="notice" i]',
    'input[placeholder*="notice" i]',
  ]);
  const noticePeriod = profile.notice_period_days !== undefined ? String(profile.notice_period_days) : "15";
  if (noticeInput) { setInputValue(noticeInput, noticePeriod); fieldsFilled++; }

  // Years of Experience
  const expInput = findInput([
    'input[name*="experience" i]',
    'input[id*="experience" i]',
    'input[aria-label*="experience" i]',
  ]);
  if (expInput) { setInputValue(expInput, "3"); fieldsFilled++; }

  // Cover Letter / Why hire
  const coverLetterInput = findInput([
    'textarea[name*="cover" i]',
    'textarea[id*="cover" i]',
    'textarea[placeholder*="why should" i]',
    'textarea[name*="why" i]',
    'textarea[id*="why" i]',
  ]);
  if (coverLetterInput && !coverLetterInput.value) {
    const exp = profile.experiences && profile.experiences.length > 0
      ? `${profile.experiences[0].title} at ${profile.experiences[0].company_name}`
      : "software development";
    const skills = profile.skills && profile.skills.length > 0
      ? profile.skills.slice(0, 4).map(s => s.name).join(", ")
      : "modern web technologies";
    const pitch = `Hi, I am ${profile.full_name || "a passionate developer"} with hands-on experience in ${exp}. I specialize in ${skills} and am excited about this opportunity to contribute meaningfully. I'm a quick learner, team player, and can join at short notice.`;
    setInputValue(coverLetterInput, pitch);
    fieldsFilled++;
  }

  return { fieldsFilled };
}

// ── Auto-Apply Click & Multi-Step Assistant ─────────────────────────────────
async function triggerAutoApply(profile) {
  const applyButtonSelectors = [
    // LinkedIn Easy Apply
    'button.jobs-apply-button',
    'button[aria-label*="Easy Apply" i]',
    '.jobs-s-apply button',
    // Naukri Apply
    'button.apply-button',
    '#apply-button',
    'button[title="Apply"]',
    'a[title="Apply"]',
    // Indeed Apply
    '#indeedApplyButton',
    'button[data-testid="indeedApplyButton"]',
    'button[data-testid="apply-button"]',
    // Internshala
    '#easy_apply_button',
    '.btn.btn-primary.easy_apply_button',
    '#continue_button',
    // Generic
    'button[class*="apply" i]',
    'a[class*="apply" i]',
  ];

  let clicked = false;
  for (const sel of applyButtonSelectors) {
    const btn = document.querySelector(sel);
    if (btn && btn.offsetParent !== null && !btn.disabled) {
      btn.scrollIntoView({ behavior: "smooth", block: "center" });
      await new Promise(r => setTimeout(r, 300));
      btn.click();
      clicked = true;
      break;
    }
  }

  // Wait for modal / drawer to open, then autofill
  await new Promise((r) => setTimeout(r, 1500));
  const res = autofillProfileForm(profile);

  // Look for "Next" or "Review" button in modals
  const nextSelectors = [
    'button[aria-label="Continue to next step"]',
    'button[aria-label="Review your application"]',
    'footer button.artdeco-button--primary',
    '#next-button',
    'button.btn-primary',
    'input[type="submit"]',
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

  return { clickedApply: clicked, fieldsFilled: res.fieldsFilled, advancedNext: nextClicked };
}

// ── Floating Live Status Overlay on Webpage ─────────────────────────────────
function updateOnScreenBadge(msg, applied = 0, total = 0, active = true) {
  let badge = document.getElementById("job-agent-autopilot-overlay");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "job-agent-autopilot-overlay";
    badge.style.cssText = `
      position: fixed;
      bottom: 90px;
      right: 24px;
      z-index: 2147483647;
      background: rgba(15, 23, 42, 0.97);
      color: #f8fafc;
      border: 1px solid rgba(56, 189, 248, 0.5);
      border-radius: 12px;
      padding: 14px 18px;
      box-shadow: 0 10px 25px -5px rgba(0,0,0,0.6), 0 0 20px rgba(56,189,248,0.2);
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
      max-width: 300px;
      min-width: 240px;
      backdrop-filter: blur(16px);
    `;
    document.body.appendChild(badge);
  }

  if (!active) {
    badge.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span style="font-weight:700; color:#38bdf8;">⚡ Job Agent</span>
        <button id="ja-close-badge" style="background:none; border:none; color:#94a3b8; cursor:pointer; font-size:16px; line-height:1;">✕</button>
      </div>
      <div style="margin-top:8px; color:#10b981; font-weight:600; font-size:14px;">✓ Auto-Pilot Complete!</div>
      <div style="font-size:11px; color:#94a3b8; margin-top:4px;">Processed ${total} listings — applied to ${applied}.</div>
    `;
    document.getElementById("ja-close-badge")?.addEventListener("click", () => badge.remove());
    return;
  }

  const pct = total > 0 ? Math.round((applied / total) * 100) : 0;
  badge.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <span style="font-weight:700; color:#38bdf8; display:flex; align-items:center; gap:6px;">
        <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#10b981; box-shadow:0 0 8px #10b981; animation: ja-pulse 1.5s infinite;"></span>
        Auto-Pilot Running
      </span>
      <span style="background:rgba(16,185,129,0.15); color:#10b981; font-size:10px; font-weight:700; padding:2px 8px; border-radius:999px; border:1px solid rgba(16,185,129,0.3);">
        ${applied}/${total}
      </span>
    </div>
    <div style="background:rgba(255,255,255,0.05); border-radius:6px; height:4px; margin-bottom:8px; overflow:hidden;">
      <div style="height:100%; width:${pct}%; background:linear-gradient(90deg,#38bdf8,#10b981); transition:width 0.4s ease;"></div>
    </div>
    <div style="font-size:12px; color:#cbd5e1; margin-bottom:10px; line-height:1.4;">${msg}</div>
    <button id="ja-stop-btn" style="width:100%; padding:7px; background:#ef4444; color:#fff; border:none; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; letter-spacing:0.03em;">
      🛑 Stop Auto-Pilot
    </button>
  `;

  document.getElementById("ja-stop-btn")?.addEventListener("click", () => {
    window.__JOB_AGENT_STOP = true;
    updateOnScreenBadge("Stopping after current job...", applied, total, false);
  });
}

// ── Complete Batch Auto-Pilot Engine ────────────────────────────────────────
async function runBatchAutoPilot(profile) {
  window.__JOB_AGENT_STOP = false;
  const host = window.location.hostname;
  let appliedCount = 0;

  if (!profile) {
    updateOnScreenBadge("❌ No profile found. Please fill your profile at localhost:3000/onboarding first.", 0, 0, false);
    return { total: 0, applied: 0 };
  }

  // ── 1. LinkedIn Batch Loop ────────────────────────────────────────────────
  if (host.includes("linkedin.com")) {
    // Try multiple card selector patterns (LinkedIn changes these frequently)
    const cardSelectorSets = [
      "[data-occludable-job-id]",
      ".jobs-search-results__list-item",
      ".scaffold-layout__list-container li[data-job-id]",
      ".scaffold-layout__list-container li",
      ".jobs-search-results-list li",
      "li.ember-view",
    ];

    let cards = [];
    for (const sel of cardSelectorSets) {
      const found = document.querySelectorAll(sel);
      if (found.length > 0) {
        cards = Array.from(found).filter(el =>
          el.querySelector('a[href*="/jobs/view/"]') ||
          el.dataset.occludableJobId ||
          el.dataset.jobId
        );
        if (cards.length > 0) break;
      }
    }

    // Fallback: any <li> with a job link
    if (cards.length === 0) {
      cards = Array.from(document.querySelectorAll('li:has(a[href*="/jobs/view/"])'));
    }

    if (cards.length === 0) {
      updateOnScreenBadge("❌ No job cards found. Navigate to LinkedIn Jobs search results page (linkedin.com/jobs/search) and try again.", 0, 0, false);
      return { total: 0, applied: 0 };
    }

    updateOnScreenBadge(`Found ${cards.length} jobs. Starting Auto-Pilot...`, 0, cards.length, true);
    await new Promise(r => setTimeout(r, 800));

    for (let i = 0; i < cards.length; i++) {
      if (window.__JOB_AGENT_STOP) break;

      const card = cards[i];
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      updateOnScreenBadge(`Checking Job ${i + 1} of ${cards.length}...`, appliedCount, cards.length, true);
      await new Promise(r => setTimeout(r, 600));

      // Click card to open detail view
      const clickTarget =
        card.querySelector('a[href*="/jobs/view/"]') ||
        card.querySelector("a.job-card-container__link, a.job-card-list__title, .job-card-container") ||
        card;
      clickTarget.click();
      await new Promise(r => setTimeout(r, 2000));

      if (window.__JOB_AGENT_STOP) break;

      // Check for Easy Apply button (wait up to 3s for it to appear)
      let applyBtn = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        applyBtn = document.querySelector(
          '.jobs-apply-button:not([disabled]), button[aria-label*="Easy Apply" i]:not([disabled])'
        );
        if (applyBtn) break;
        await new Promise(r => setTimeout(r, 500));
      }

      if (!applyBtn) {
        updateOnScreenBadge(`Job ${i + 1}: Skipped (External apply / no Easy Apply)`, appliedCount, cards.length, true);
        await new Promise(r => setTimeout(r, 500));
        continue;
      }

      // Skip if already applied
      const alreadyApplied = document.querySelector('[aria-label*="Applied" i], .jobs-apply-button--applied');
      if (alreadyApplied) {
        updateOnScreenBadge(`Job ${i + 1}: Already applied — skipping`, appliedCount, cards.length, true);
        continue;
      }

      // Click Easy Apply
      applyBtn.click();
      await new Promise(r => setTimeout(r, 1800));

      // Multi-step modal loop (up to 8 steps)
      let step = 0;
      let submitted = false;

      while (step < 8 && !window.__JOB_AGENT_STOP) {
        step++;
        autofillProfileForm(profile);

        // Answer simple Yes/No radio questions
        document.querySelectorAll('input[type="radio"][value="Yes"], input[type="radio"][id*="yes" i]').forEach(r => {
          if (!r.checked) r.click();
        });

        // Check for submit button first
        const submitBtn = document.querySelector(
          'button[aria-label*="Submit application" i], button[aria-label*="submit" i][class*="primary" i]'
        );
        if (submitBtn && submitBtn.offsetParent !== null && !submitBtn.disabled) {
          submitBtn.click();
          submitted = true;
          appliedCount++;
          updateOnScreenBadge(`✅ Submitted Job ${i + 1}!`, appliedCount, cards.length, true);
          await new Promise(r => setTimeout(r, 1500));
          // Dismiss confirmation modal
          const dismiss = document.querySelector('button[aria-label*="Dismiss" i], button[aria-label*="dismiss" i]');
          if (dismiss) dismiss.click();
          break;
        }

        // Look for Next / Review button
        const nextBtn = document.querySelector(
          'button[aria-label*="Continue to next step" i], button[aria-label*="Review your application" i], footer button.artdeco-button--primary:not([disabled])'
        );

        if (nextBtn && !nextBtn.disabled && nextBtn.offsetParent !== null) {
          nextBtn.click();
          await new Promise(r => setTimeout(r, 1400));
        } else {
          // Stuck — close and skip
          updateOnScreenBadge(`Job ${i + 1}: Skipping (couldn't complete all steps)`, appliedCount, cards.length, true);
          const closeBtn = document.querySelector('button[aria-label*="Dismiss" i]');
          if (closeBtn) {
            closeBtn.click();
            await new Promise(r => setTimeout(r, 600));
            const discardBtn = document.querySelector(
              'button[data-control-name="discard_application_confirm_btn"], button[aria-label*="Discard" i]'
            );
            if (discardBtn) discardBtn.click();
          }
          break;
        }
      }

      // Humanized delay between jobs (2–4s)
      const jitter = 2000 + Math.floor(Math.random() * 2000);
      await new Promise(r => setTimeout(r, jitter));
    }

    updateOnScreenBadge("Auto-Pilot finished!", appliedCount, cards.length, false);
    return { total: cards.length, applied: appliedCount };
  }

  // ── 2. Naukri ───────────────────────────────────────────────────────────────
  if (host.includes("naukri.com")) {
    const naukriCards = document.querySelectorAll(
      ".srp-jobtuple-wrapper, .jobTuple, article.jobTuple, [data-job-id]"
    );
    if (naukriCards.length > 0) {
      updateOnScreenBadge(`Found ${naukriCards.length} Naukri jobs. Starting...`, 0, naukriCards.length, true);
      for (let i = 0; i < naukriCards.length; i++) {
        if (window.__JOB_AGENT_STOP) break;
        const card = naukriCards[i];
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        // Open job in new context
        const jobLink = card.querySelector("a.title, a[title], a.job-title, a");
        if (jobLink) {
          updateOnScreenBadge(`Opening Naukri job ${i + 1}...`, appliedCount, naukriCards.length, true);
          jobLink.click();
          await new Promise(r => setTimeout(r, 2500));
          const res = await triggerAutoApply(profile);
          if (res.clickedApply) {
            appliedCount++;
            updateOnScreenBadge(`✅ Applied to job ${i + 1}`, appliedCount, naukriCards.length, true);
          }
        }
        await new Promise(r => setTimeout(r, 2000 + Math.random() * 1500));
      }
      updateOnScreenBadge("Naukri batch done!", appliedCount, naukriCards.length, false);
      return { total: naukriCards.length, applied: appliedCount };
    }
  }

  // ── 3. Indeed ───────────────────────────────────────────────────────────────
  if (host.includes("indeed.")) {
    const indeedCards = document.querySelectorAll(".job_seen_beacon, [data-testid='slider_item'], .jobsearch-ResultsList > li");
    if (indeedCards.length > 0) {
      updateOnScreenBadge(`Found ${indeedCards.length} Indeed jobs. Starting...`, 0, indeedCards.length, true);
      for (let i = 0; i < indeedCards.length; i++) {
        if (window.__JOB_AGENT_STOP) break;
        const card = indeedCards[i];
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        const jobLink = card.querySelector("a[id^='job_'], a.jcs-JobTitle, h2 a, a");
        if (jobLink) {
          jobLink.click();
          await new Promise(r => setTimeout(r, 2500));
          const res = await triggerAutoApply(profile);
          if (res.clickedApply) {
            appliedCount++;
            updateOnScreenBadge(`✅ Applied to Indeed job ${i + 1}`, appliedCount, indeedCards.length, true);
          }
        }
        await new Promise(r => setTimeout(r, 2000 + Math.random() * 1500));
      }
      updateOnScreenBadge("Indeed batch done!", appliedCount, indeedCards.length, false);
      return { total: indeedCards.length, applied: appliedCount };
    }
  }

  // ── 4. Internshala ──────────────────────────────────────────────────────────
  if (host.includes("internshala.com")) {
    const internCards = document.querySelectorAll(".internship_meta, .individual_internship, article.internship");
    if (internCards.length > 0) {
      updateOnScreenBadge(`Found ${internCards.length} Internshala listings. Starting...`, 0, internCards.length, true);
      for (let i = 0; i < internCards.length; i++) {
        if (window.__JOB_AGENT_STOP) break;
        const card = internCards[i];
        card.scrollIntoView({ behavior: "smooth", block: "center" });
        const jobLink = card.querySelector("a.view_detail_button, a[href*='/internships/detail/'], a");
        if (jobLink) {
          jobLink.click();
          await new Promise(r => setTimeout(r, 2500));
          const res = await triggerAutoApply(profile);
          if (res.clickedApply) {
            appliedCount++;
            updateOnScreenBadge(`✅ Applied to listing ${i + 1}`, appliedCount, internCards.length, true);
          }
        }
        await new Promise(r => setTimeout(r, 2000 + Math.random() * 1500));
      }
      updateOnScreenBadge("Internshala batch done!", appliedCount, internCards.length, false);
      return { total: internCards.length, applied: appliedCount };
    }
  }

  // ── 5. Single-page fallback (single job posting) ─────────────────────────
  updateOnScreenBadge("Single job detected — applying now...", 0, 1, true);
  const single = await triggerAutoApply(profile);
  updateOnScreenBadge(
    single.clickedApply ? "✅ Applied!" : "ℹ No apply button found on this page.",
    single.clickedApply ? 1 : 0, 1, false
  );
  return { total: 1, applied: single.clickedApply ? 1 : 0 };
}

// ── Listen for messages from the popup ───────────────────────────────────────
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "extract_job") {
    const data = extractJobDetails();
    sendResponse(data);
  } else if (request.action === "autofill") {
    const result = autofillProfileForm(request.profile);
    sendResponse(result);
  } else if (request.action === "auto_apply") {
    triggerAutoApply(request.profile).then((result) => sendResponse(result));
    return true;
  } else if (request.action === "batch_autopilot") {
    runBatchAutoPilot(request.profile).then((result) => sendResponse(result));
    return true;
  } else if (request.action === "stop_autopilot") {
    window.__JOB_AGENT_STOP = true;
    sendResponse({ stopped: true });
  }
  return true;
});

// ── Persistent In-Page Dock ──────────────────────────────────────────────────
// This dock is injected into the DOM of the page — it survives tab switches
// and minimizing because it lives inside the page, not in a popup window.

function mountPersistentDock() {
  if (document.getElementById("job-agent-persistent-dock")) return;

  const dock = document.createElement("div");
  dock.id = "job-agent-persistent-dock";
  dock.style.cssText = `
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    gap: 8px;
    background: rgba(15, 23, 42, 0.97);
    border: 1px solid rgba(56, 189, 248, 0.5);
    border-radius: 999px;
    padding: 8px 16px 8px 14px;
    box-shadow: 0 10px 30px rgba(0,0,0,0.6), 0 0 20px rgba(56,189,248,0.2);
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 12px;
    backdrop-filter: blur(16px);
    transition: transform 0.2s ease, opacity 0.2s ease;
    cursor: default;
  `;

  dock.innerHTML = `
    <span style="font-weight:800; color:#38bdf8; display:flex; align-items:center; gap:5px; white-space:nowrap; user-select:none;">
      ⚡ Job Agent
    </span>
    <button id="ja-dock-autopilot" style="
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      color: #fff; border: none; border-radius: 999px;
      padding: 6px 14px; font-size: 11px; font-weight: 700;
      cursor: pointer; white-space: nowrap;
      box-shadow: 0 2px 10px rgba(16,185,129,0.4);
      transition: opacity 0.2s;
    ">
      🚀 Auto-Pilot
    </button>
    <button id="ja-dock-autofill" style="
      background: rgba(255,255,255,0.08);
      color: #cbd5e1; border: 1px solid rgba(255,255,255,0.15);
      border-radius: 999px; padding: 6px 12px;
      font-size: 11px; font-weight: 600; cursor: pointer;
      white-space: nowrap; transition: opacity 0.2s;
    ">
      🪄 Autofill
    </button>
    <button id="ja-dock-close" style="
      background: none; border: none; color: #475569;
      cursor: pointer; font-size: 14px; padding: 0 2px;
      line-height: 1; transition: color 0.2s;
    " title="Hide dock">✕</button>
  `;

  document.body.appendChild(dock);

  // ── Get profile via background service worker (avoids CORS) ────────────────
  async function getProfile() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "GET_PROFILE" }, (resp) => {
        if (chrome.runtime.lastError) {
          // Extension context lost — try direct fetch as last resort
          fetch("http://localhost:8000/api/v1/profile")
            .then(r => r.json())
            .then(resolve)
            .catch(() => resolve(null));
        } else {
          resolve(resp?.profile || null);
        }
      });
    });
  }

  // ── Auto-Pilot button ──────────────────────────────────────────────────────
  document.getElementById("ja-dock-autopilot").addEventListener("click", async () => {
    const btn = document.getElementById("ja-dock-autopilot");
    btn.innerText = "⏳ Loading...";
    btn.style.opacity = "0.7";
    btn.disabled = true;

    const profile = await getProfile();

    if (!profile) {
      updateOnScreenBadge("❌ Cannot load profile. Is the Job Agent backend running? Visit localhost:3000", 0, 0, false);
      btn.innerText = "🚀 Auto-Pilot";
      btn.style.opacity = "1";
      btn.disabled = false;
      return;
    }

    btn.innerText = "🛑 Running...";
    // Hide the dock while HUD overlay takes over (HUD has Stop button)
    dock.style.opacity = "0.3";
    dock.style.pointerEvents = "none";

    try {
      await runBatchAutoPilot(profile);
    } finally {
      btn.innerText = "🚀 Auto-Pilot";
      btn.style.opacity = "1";
      btn.disabled = false;
      dock.style.opacity = "1";
      dock.style.pointerEvents = "auto";
    }
  });

  // ── Autofill button ───────────────────────────────────────────────────────
  document.getElementById("ja-dock-autofill").addEventListener("click", async () => {
    const btn = document.getElementById("ja-dock-autofill");
    btn.innerText = "⏳ Loading...";
    btn.disabled = true;

    const profile = await getProfile();

    if (!profile) {
      btn.innerText = "❌ No profile";
      setTimeout(() => { btn.innerText = "🪄 Autofill"; btn.disabled = false; }, 2000);
      return;
    }

    const r = autofillProfileForm(profile);
    btn.innerText = r.fieldsFilled > 0 ? `✓ ${r.fieldsFilled} filled` : "ℹ No fields";
    btn.disabled = false;
    setTimeout(() => { btn.innerText = "🪄 Autofill"; }, 3000);
  });

  // ── Close button ──────────────────────────────────────────────────────────
  document.getElementById("ja-dock-close").addEventListener("click", () => {
    dock.style.opacity = "0";
    dock.style.transform = "translateY(10px)";
    setTimeout(() => dock.remove(), 200);
  });
}

// Mount dock after page fully loads
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => setTimeout(mountPersistentDock, 1500));
} else {
  setTimeout(mountPersistentDock, 1500);
}

// Re-mount after SPA navigation (LinkedIn, Naukri use React routing)
let _lastUrl = location.href;
new MutationObserver(() => {
  if (location.href !== _lastUrl) {
    _lastUrl = location.href;
    setTimeout(mountPersistentDock, 2000);
  }
}).observe(document.body, { subtree: true, childList: true });
