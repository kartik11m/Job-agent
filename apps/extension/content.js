/**
 * Job Agent — Content Script
 * 
 * ROLE: ATOMIC DOM WORKER + PERSISTENT IN-PAGE HUD
 * - Each message handler performs ONE atomic DOM action and returns immediately
 * - No long loops or timers here — orchestration lives in background.js
 * - In-page Dock & HUD overlay show live status and progress
 */

// ─── Utilities ────────────────────────────────────────────────────────────────

function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

function findOne(selectors, root = document) {
  for (const s of selectors) {
    try {
      const el = root.querySelector(s);
      if (el) return el;
    } catch {}
  }
  return null;
}

function isVisible(el) {
  if (!el) return false;
  try {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    return true;
  } catch {
    return false;
  }
}

function safeClick(el) {
  if (!el) return false;
  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch {
    try { el.scrollIntoView(); } catch {}
  }
  const opts = { bubbles: true, cancelable: true, view: window };
  try { el.dispatchEvent(new PointerEvent('pointerdown', opts)); } catch {}
  try { el.dispatchEvent(new MouseEvent('mousedown', opts)); } catch {}
  try { el.dispatchEvent(new PointerEvent('pointerup', opts)); } catch {}
  try { el.dispatchEvent(new MouseEvent('mouseup', opts)); } catch {}
  try {
    el.click();
  } catch {
    try { el.dispatchEvent(new MouseEvent('click', opts)); } catch {}
  }
  return true;
}

function setVal(el, val) {
  if (!el || val === undefined || val === null) return false;
  const str = String(val);
  el.focus();
  // React 16+ / modern framework synthetic event triggers
  const nativeInput = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value') ||
                      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
  if (nativeInput?.set) {
    nativeInput.set.call(el, str);
  } else {
    el.value = str;
  }
  el.dispatchEvent(new Event('input',  { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur',   { bubbles: true }));
  return true;
}

function detectPlatform() {
  const h = location.hostname;
  if (h.includes('linkedin.com'))    return 'linkedin';
  if (h.includes('naukri.com'))      return 'naukri';
  if (h.includes('indeed.'))         return 'indeed';
  if (h.includes('internshala.com')) return 'internshala';
  if (h.includes('greenhouse.io'))   return 'greenhouse';
  if (h.includes('lever.co'))        return 'lever';
  return 'generic';
}

// ─── COMMAND: scan_jobs ───────────────────────────────────────────────────────

function scanJobs(platform) {
  const p = platform || detectPlatform();

  if (p === 'indeed') {
    // 1. Search results page: match all Indeed card variants across countries & layouts
    const cardSelectors = [
      'li:has([data-jk])',
      'div:has(> [data-jk])',
      '.job_seen_beacon',
      '[data-testid="slider_item"]',
      '.cardOutline',
      'div[class*="cardOutline"]',
      '.jobsearch-ResultsList > li',
      '.mosaic-provider-jobcards ul li',
      '.resultContent',
      'div[class*="jobsearch-SerpJobCard"]',
      '[data-testid*="job-card" i]',
      '[data-testid*="jobCard" i]',
      '[data-jk]',
      'a[data-jk]',
      'a[href*="jk="]',
    ];

    let cards = [];
    for (const sel of cardSelectors) {
      const found = $$(sel);
      if (found.length > 0) {
        cards = found;
        break;
      }
    }

    // Fallback: any element with data-jk attribute
    if (cards.length === 0) {
      cards = $$('[data-jk]');
    }

    if (cards.length > 0) {
      const seen = new Set();
      const jobList = [];

      for (let i = 0; i < cards.length; i++) {
        const el = cards[i];
        const link = el.querySelector('a[data-jk], h2 a, a[id^="job_"], a[id^="sj_"], a[href*="jk="], a') || (el.tagName === 'A' ? el : null);
        const jk = el.dataset?.jk || link?.dataset?.jk || el.getAttribute?.('data-jk') || link?.href?.match(/jk=([a-f0-9]+)/)?.[1] || `indeed_${i}`;
        if (seen.has(jk)) continue;
        seen.add(jk);

        const title = (
          el.querySelector('[data-testid="jobTitle"] span, .jcs-JobTitle span, h2 a span, .jobTitle span, [class*="jobTitle"], h2')?.innerText ||
          link?.innerText ||
          `Job Listing ${jobList.length + 1}`
        ).trim();

        const company = (
          el.querySelector('[data-testid="company-name"], .companyName, [class*="companyName"], span.company')?.innerText ||
          ''
        ).trim();

        jobList.push({ index: jobList.length, id: jk, title, company, url: link?.href || location.href });
        if (jobList.length >= 35) break;
      }

      if (jobList.length > 0) {
        return { jobs: jobList };
      }
    }

    // 2. Single job detail page fallback (e.g. /viewjob?jk=...)
    const singleTitle = findOne(['h1[data-testid="jobsearch-JobInfoHeader-title"]', 'h1.jobsearch-JobInfoHeader-title', 'h1']);
    if (singleTitle) {
      const singleComp = findOne(['[data-testid="inlineHeader-companyName"] a', '[data-testid="employer-name"]', '.jobsearch-JobInfoHeader-companyName']);
      return {
        jobs: [{
          index: 0,
          id: location.href.match(/jk=([a-f0-9]+)/)?.[1] || 'current_indeed_job',
          title: singleTitle.innerText.trim(),
          company: singleComp?.innerText.trim() || '',
          url: location.href
        }]
      };
    }
    return { jobs: [] };
  }

  if (p === 'linkedin') {
    const selSets = [
      '[data-occludable-job-id]',
      '.jobs-search-results__list-item',
      '.scaffold-layout__list-container li',
      'li:has(a[href*="/jobs/view/"])',
    ];
    let cards = [];
    for (const s of selSets) {
      const found = $$(s).filter(el =>
        el.querySelector('a[href*="/jobs/view/"]') || el.dataset?.occludableJobId || el.dataset?.jobId
      );
      if (found.length > 0) {
        cards = found;
        break;
      }
    }
    return {
      jobs: cards.slice(0, 25).map((el, i) => ({
        index: i,
        id: el.dataset?.occludableJobId || el.dataset?.jobId || `li_${i}`,
        title: (el.querySelector('.job-card-list__title, a[aria-label], .job-card-container__link, h3')?.innerText || `Job ${i + 1}`).trim(),
        company: (el.querySelector('.job-card-container__primary-description, .job-card-container__company-name, [class*="company"]')?.innerText || '').trim(),
        url: el.querySelector('a[href*="/jobs/view/"]')?.href || location.href,
      }))
    };
  }

  if (p === 'naukri') {
    const cards = $$('.srp-jobtuple-wrapper, article.jobTuple, [data-job-id]');
    return {
      jobs: cards.slice(0, 25).map((el, i) => ({
        index: i,
        id: el.dataset?.jobId || `nk_${i}`,
        title: (el.querySelector('a.title, .title, h3 a')?.innerText || `Job ${i + 1}`).trim(),
        company: (el.querySelector('.comp-name, .companyInfo a')?.innerText || '').trim(),
        url: el.querySelector('a.title')?.href || location.href,
      }))
    };
  }

  if (p === 'internshala') {
    const cards = $$('.internship_meta, .individual_internship');
    return {
      jobs: cards.slice(0, 25).map((el, i) => ({
        index: i,
        id: el.id || `is_${i}`,
        title: (el.querySelector('.profile, .heading_4_5')?.innerText || `Internship ${i + 1}`).trim(),
        company: (el.querySelector('.company_name, .heading_6')?.innerText || '').trim(),
        url: el.querySelector('a.view_detail_button')?.href || location.href,
      }))
    };
  }

  return { jobs: [] };
}

// ─── COMMAND: click_job_card ──────────────────────────────────────────────────

function clickJobCard(index, jobId, platform) {
  const p = platform || detectPlatform();

  if (p === 'indeed') {
    let target = null;
    if (jobId && !jobId.startsWith('indeed_')) {
      target = document.querySelector(`[data-jk="${jobId}"] a, a[data-jk="${jobId}"], a[href*="${jobId}"]`);
    }
    if (!target) {
      const cards = $$('.job_seen_beacon, [data-testid="slider_item"], .resultContent, .cardOutline, [data-jk], li:has([data-jk])');
      target = cards[index];
    }
    if (!target) return { clicked: false };

    // Prevent Indeed from opening new tabs
    const link = target.querySelector(`a[data-jk], h2 a, a`) || target;
    if (link.getAttribute && link.getAttribute('target') === '_blank') {
      link.removeAttribute('target');
    }

    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    
    // Dispatch click on both card container and link for full React event coverage
    target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    target.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true }));
    target.click();

    if (link !== target) {
      link.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      link.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true }));
      link.click();
    }
    return { clicked: true };
  }

  if (p === 'linkedin') {
    const cards = $$('[data-occludable-job-id], .jobs-search-results__list-item, li:has(a[href*="/jobs/view/"])');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a[href*="/jobs/view/"]') || card;
    link.scrollIntoView({ behavior: 'smooth', block: 'center' });
    link.click();
    return { clicked: true };
  }

  if (p === 'naukri') {
    const cards = $$('.srp-jobtuple-wrapper, article.jobTuple');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a.title, a') || card;
    link.click();
    return { clicked: true };
  }

  if (p === 'internshala') {
    const cards = $$('.internship_meta, .individual_internship');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a.view_detail_button, a') || card;
    link.click();
    return { clicked: true };
  }

  return { clicked: false };
}

// ─── COMMAND: get_job_detail ──────────────────────────────────────────────────

function getJobDetail(platform) {
  const p = platform || detectPlatform();

  if (p === 'indeed') {
    // Check right pane or main page
    const pane = findOne([
      '#jobsearch-ViewjobPaneWrapper',
      '.jobsearch-ViewJobLayout--detail',
      '.jobsearch-RightPane',
      '[data-testid="viewjob-pane"]',
      '#viewJobSSRRoot',
    ]) || document;

    const titleEl = findOne([
      '[data-testid="jobsearch-JobInfoHeader-title"]',
      'h1.jobsearch-JobInfoHeader-title',
      '[class*="jobsearch-JobInfoHeader-title"]',
      '[class*="JobInfoHeader"] h1',
      'h1',
    ], pane);

    const compEl = findOne([
      '[data-testid="inlineHeader-companyName"] a',
      '[data-testid="employer-name"]',
      '.jobsearch-JobInfoHeader-companyName',
      '[data-company-name]',
    ], pane);

    const hasApplyBtn = !!findOne([
      '#indeedApplyButton',
      '[data-testid="indeedApplyButton"]',
      '.indeed-apply-button',
      '.jobsearch-IndeedApplyButton-contentWrapper button',
      'button[data-tn-element*="apply" i]',
      'button.ia-IndeedApplyButton',
      '#jobsearch-ViewjobPaneWrapper button',
      '[class*="IndeedApply"]',
      'button[aria-label*="apply" i]',
    ], pane) || Array.from(document.querySelectorAll('button:not([disabled]), a[role="button"]')).some(b => isVisible(b) && (b.innerText || '').toLowerCase().includes('apply'));

    return {
      loaded: !!titleEl,
      title: titleEl?.innerText?.trim(),
      company: compEl?.innerText?.trim() || '',
      hasApplyBtn,
      url: location.href,
    };
  }

  if (p === 'linkedin') {
    const titleEl = findOne([
      '.job-details-jobs-unified-top-card__job-title h1',
      '.jobs-unified-top-card__job-title h1',
      'h1.t-24.t-bold',
      'h1',
    ]);
    const hasApplyBtn = !!$('.jobs-apply-button, button[aria-label*="Easy Apply" i]');
    return { loaded: !!titleEl, title: titleEl?.innerText?.trim(), hasApplyBtn, url: location.href };
  }

  if (p === 'naukri') {
    const titleEl = findOne(['h1.jd-header-title, .jd-header-title, h1']);
    return { loaded: !!titleEl, title: titleEl?.innerText?.trim(), url: location.href };
  }

  if (p === 'internshala') {
    const titleEl = findOne(['.profile_on_detail_page, .heading_4_5, h1']);
    return { loaded: !!titleEl, title: titleEl?.innerText?.trim(), url: location.href };
  }

  return { loaded: true };
}

// ─── COMMAND: click_apply_btn ─────────────────────────────────────────────────

function clickApplyBtn(platform) {
  const p = platform || detectPlatform();

  // 1. Check if already applied
  const alreadyMarkers = [
    '[aria-label*="Applied" i]',
    '.applied-status',
    '[data-testid*="applied" i]',
    '.jobs-apply-button--applied',
  ];
  for (const s of alreadyMarkers) {
    const el = document.querySelector(s);
    if (isVisible(el)) {
      return { clicked: false, alreadyApplied: true };
    }
  }

  // 2. Comprehensive selector list for the apply button
  const selectors = [
    // Indeed specific selectors
    '#indeedApplyButton',
    '#indeedApplyButton button',
    '[data-testid="indeedApplyButton"]',
    '[data-testid="indeedApplyButton"] button',
    'button.ia-IndeedApplyButton',
    'div.ia-IndeedApplyButton button',
    'div[class*="IndeedApplyButton"] button',
    'button[class*="IndeedApply"]',
    'button[class*="indeedApply"]',
    '.jobsearch-IndeedApplyButton-contentWrapper button',
    '.jobsearch-IndeedApplyButton-buttonContainer button',
    '[data-tn-element="applyButton"]',
    'button[data-tn-element*="apply" i]',
    'a[data-tn-element*="apply" i]',
    '[data-testid*="apply-button" i]',
    '[data-testid*="applyButton" i]',
    'button[data-testid*="apply" i]',
    'a[data-testid*="apply" i]',
    'button[aria-label*="apply" i]',
    'a[aria-label*="apply" i]',
    // Pane-scoped buttons
    '#jobsearch-ViewjobPaneWrapper button',
    '#jobsearch-ViewjobPaneWrapper a[role="button"]',
    '.jobsearch-ViewJobLayout--detail button',
    '.jobsearch-RightPane button',
    '[data-testid="viewjob-pane"] button',
    '[data-testid="viewjob-header"] button',
    '[data-testid="viewjob-header"] a',
    '[class*="JobInfoHeader"] button',
    '[class*="JobInfoHeader"] a',
    '[class*="ViewJobButtons"] button',
    '[class*="ViewJobButtons"] a',
    // Platform defaults
    'button.jobs-apply-button',
    'button[aria-label*="Easy Apply" i]',
    'button.apply-button',
    '#easy_apply_button',
    '.easy_apply_button',
  ];

  // Try selector matching first
  for (const s of selectors) {
    for (const el of document.querySelectorAll(s)) {
      if (!isVisible(el) || el.disabled) continue;
      const txt = (el.innerText || el.value || el.getAttribute('aria-label') || '').toLowerCase().trim();

      // Skip non-apply utility buttons (save, share, report)
      if (txt.includes('save') || txt.includes('share') || txt.includes('report') || txt.includes('feedback')) continue;

      if (txt.includes('applied') || txt.includes('submitted')) {
        return { clicked: false, alreadyApplied: true };
      }

      // Check for external link (e.g. "Apply on company site")
      const href = el.getAttribute('href') || el.closest('a')?.href || '';
      if (href) {
        try {
          const u = new URL(href, location.href);
          const isOwn = u.hostname.includes('indeed.') || u.hostname.includes('linkedin.com') ||
                        u.hostname.includes(location.hostname) || u.hostname.includes('smartapply');
          if (!isOwn && (txt.includes('company site') || txt.includes('employer site') || txt.includes('external'))) {
            return { clicked: false, external: true, reason: 'Redirects to external employer site' };
          }
        } catch {}
      }

      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true }));
      el.click();
      return { clicked: true, btnText: (el.innerText || '').trim() };
    }
  }

  // 3. Fallback: scan ALL buttons and clickable links on page for "apply"
  const candidates = Array.from(document.querySelectorAll('button:not([disabled]), a[role="button"], a[href], div[role="button"]'));
  for (const el of candidates) {
    if (!isVisible(el)) continue;
    const txt = (el.innerText || el.value || el.getAttribute('aria-label') || '').toLowerCase().trim();
    if (!txt.includes('apply')) continue;
    if (txt.includes('applied') || txt.includes('submitted')) {
      return { clicked: false, alreadyApplied: true };
    }

    // Skip utility controls
    if (txt.includes('filter') || txt.includes('sort') || txt.includes('preferences') || txt.includes('search') || txt.includes('save')) continue;

    // Check for external link
    const href = el.getAttribute('href') || el.closest('a')?.href || '';
    if (href) {
      try {
        const u = new URL(href, location.href);
        const isOwn = u.hostname.includes('indeed.') || u.hostname.includes('linkedin.com') ||
                      u.hostname.includes(location.hostname) || u.hostname.includes('smartapply');
        if (!isOwn && (txt.includes('company site') || txt.includes('employer site') || txt.includes('external'))) {
          return { clicked: false, external: true, reason: 'Redirects to external employer site' };
        }
      } catch {}
    }

    el.scrollIntoView({ behavior: 'instant', block: 'center' });
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true }));
    el.click();
    return { clicked: true, btnText: (el.innerText || '').trim() };
  }

  return { clicked: false, reason: 'No visible Apply button found on this job' };
}

// ─── COMMAND: check_modal_open ────────────────────────────────────────────────

function checkModalOpen(platform) {
  const p = platform || detectPlatform();

  if (p === 'indeed') {
    // Indeed "Easily apply" shows an overlay/widget — not a standard <dialog>
    const modal = findOne([
      // The Indeed apply overlay/page
      '.ia-BasePage',
      '.ia-container',
      '#ia-container',
      '[class*="IndeedApplyWidget"]',
      '[class*="indeedApplyWidget"]',
      // Iframe-based apply widget
      'iframe[name*="indeedapply"]',
      'iframe[src*="apply"]',
      // Role-based dialog
      'div[role="dialog"]',
      // Form elements inside a modal/overlay
      '.jobsearch-IndeedApplyWidget form',
      // Generic: any visible form with inputs that appeared after clicking Apply
      'form input[type="text"]:not([style*="display: none"])',
    ]);
    // Also check: did we navigate to an apply page?
    if (location.href.includes('/apply') || location.href.includes('smartapply')) {
      return { open: true };
    }
    return { open: !!modal };
  }

  if (p === 'linkedin') {
    const modal = findOne([
      '.jobs-easy-apply-modal',
      '.artdeco-modal[role="dialog"]',
      '.jobs-apply-form',
      '[data-test-modal-id="easy-apply-modal"]',
    ]);
    return { open: !!modal };
  }

  if (p === 'naukri') {
    const modal = findOne(['.apply-form-container', '.overlay-container', '#apply-floating-button2', 'div[class*="apply"]']);
    return { open: !!modal };
  }

  if (p === 'internshala') {
    const modal = findOne(['.modal-dialog', '.apply-form', '#cover_letter_text']);
    return { open: !!modal };
  }

  const hasForm = !!document.querySelector('div[role="dialog"] input, .modal input, form input');
  return { open: hasForm };
}

// ─── COMMAND: fill_form ───────────────────────────────────────────────────────

function fillForm(profile, savedAnswers, platform) {
  if (!profile) return { fieldsFilled: 0, unansweredRequired: [] };

  const p = platform || detectPlatform();
  let fieldsFilled = 0;

  const fullName = profile.full_name || '';
  const names = fullName.split(' ');
  const firstName = names[0] || '';
  const lastName = names.slice(1).join(' ') || '';

  // 1. Standard text fields
  const fieldMap = [
    { keys: ['first_name', 'firstname', 'given-name', 'given_name', 'first name'], val: firstName },
    { keys: ['last_name',  'lastname',  'family-name', 'family_name', 'surname', 'last name'], val: lastName },
    { keys: ['email', 'e-mail'], val: profile.email || '' },
    { keys: ['phone', 'tel', 'mobile', 'contact number'], val: profile.phone || '' },
    { keys: ['location', 'city', 'address', 'residence'], val: profile.current_location || '' },
    { keys: ['linkedin'], val: profile.linkedin_url || '' },
    { keys: ['github'], val: profile.github_url || '' },
    { keys: ['website', 'portfolio'], val: profile.portfolio_url || profile.github_url || '' },
    { keys: ['notice', 'availability'], val: String(profile.notice_period_days || 15) },
  ];

  for (const { keys, val } of fieldMap) {
    if (!val) continue;
    for (const input of $$('input:not([type="hidden"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])')) {
      if (input.value) continue;
      const id   = (input.id   || '').toLowerCase();
      const name = (input.name || '').toLowerCase();
      const ph   = (input.placeholder || '').toLowerCase();
      const ac   = (input.autocomplete || '').toLowerCase();
      const aria = (input.getAttribute('aria-label') || '').toLowerCase();

      if (keys.some(k => id.includes(k) || name.includes(k) || ph.includes(k) || ac.includes(k) || aria.includes(k))) {
        if (setVal(input, val)) fieldsFilled++;
      }
    }
  }

  // Full name field if single
  if (fullName) {
    for (const input of $$('input:not([type="hidden"]):not([type="submit"])')) {
      if (input.value) continue;
      const name = (input.name || '').toLowerCase();
      const ph   = (input.placeholder || '').toLowerCase();
      const id   = (input.id   || '').toLowerCase();
      if (name === 'name' || name.includes('fullname') || name.includes('full_name') || ph.includes('full name') || id.includes('fullname')) {
        if (setVal(input, fullName)) fieldsFilled++;
      }
    }
  }

  // Years of experience
  const expYears = profile.years_of_experience || 3;
  for (const input of $$('input:not([type="hidden"])')) {
    const combo = `${input.name} ${input.id} ${input.placeholder} ${input.getAttribute('aria-label') || ''}`.toLowerCase();
    if (!input.value && combo.includes('experience') && !combo.includes('work')) {
      if (setVal(input, String(expYears))) fieldsFilled++;
    }
  }

  // Cover letter / pitch textarea
  const coverTa = findOne([
    'textarea[name*="cover" i]',
    'textarea[id*="cover" i]',
    'textarea[placeholder*="why" i]',
    'textarea[placeholder*="cover" i]',
    'textarea#coverletter',
    'textarea[name*="letter" i]',
  ]);
  if (coverTa && !coverTa.value) {
    const exp0 = profile.experiences?.[0];
    const skillList = profile.skills?.slice(0, 5).map(s => s.name).join(', ') || 'modern software technologies';
    const pitch = `Hi, I am ${fullName || 'a passionate developer'}${exp0 ? `, currently working as ${exp0.title} at ${exp0.company_name}` : ''}. I specialize in ${skillList}. I am confident in my ability to contribute meaningfully and am ready to join with ${profile.notice_period_days || 15} days notice.`;
    if (setVal(coverTa, pitch)) fieldsFilled++;
  }

  // Indeed / LinkedIn radio buttons (Work Auth, Visa, etc.)
  $$('input[type="radio"]').forEach(r => {
    const lbl = (document.querySelector(`label[for="${r.id}"]`)?.innerText || r.value || '').toLowerCase();
    // Default to "Yes" for authorization and legal questions
    if ((lbl.includes('yes') || lbl.includes('authorized') || r.value?.toLowerCase() === 'yes') && !r.checked) {
      r.click();
      fieldsFilled++;
    }
  });

  // Resume selection on Indeed / LinkedIn
  const resumeRadios = $$('input[type="radio"][name*="resume" i], input[type="radio"][id*="resume" i]');
  if (resumeRadios.length > 0 && !resumeRadios.some(r => r.checked)) {
    resumeRadios[0].click();
    fieldsFilled++;
  }

  // Apply user-saved answers from pending queue
  for (const [label, answer] of Object.entries(savedAnswers || {})) {
    const lc = label.toLowerCase();
    for (const lbl of $$('label')) {
      if (!lbl.innerText?.toLowerCase().includes(lc)) continue;
      const input = lbl.htmlFor ? document.getElementById(lbl.htmlFor) : lbl.querySelector('input, select, textarea');
      if (input && setVal(input, answer)) fieldsFilled++;
    }
  }

  // ── Detect UNANSWERED REQUIRED fields ──────────────────────────────────────
  const unansweredRequired = [];
  const skipLabels = ['name', 'email', 'phone', 'location', 'city', 'linkedin', 'github', 'website', 'notice'];

  $$('input[required]:not([type="hidden"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea[required], select[required]').forEach(el => {
    if (el.value?.trim()) return;
    const lbl = document.querySelector(`label[for="${el.id}"]`) ||
                el.closest('.form-group, .ia-FormElement, .artdeco-form-element, [class*="field"]')?.querySelector('label');
    const labelText = (lbl?.innerText || el.placeholder || el.name || 'Application question').trim();
    const lc = labelText.toLowerCase();
    if (skipLabels.some(s => lc.includes(s))) return;

    const options = el.tagName === 'SELECT'
      ? Array.from(el.options).map(o => o.text.trim()).filter(t => t && !t.includes('Select'))
      : [];
    unansweredRequired.push({ label: labelText, type: el.type || el.tagName.toLowerCase(), options });
  });

  return { fieldsFilled, unansweredRequired };
}

// ─── COMMAND: scroll_modal_down ───────────────────────────────────────────────

function scrollModalDown() {
  try {
    window.scrollTo({
      top: Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0),
      behavior: 'smooth'
    });
    window.dispatchEvent(new Event('scroll'));
  } catch {}

  const selectors = [
    'main',
    '.ia-BasePage',
    '.ia-BasePage-component',
    '.ia-container',
    '#ia-container',
    'div[role="dialog"]',
    '.ia-Review',
    'div[class*="review" i]',
    'div[class*="modal" i]',
    'div[class*="dialog" i]',
    'form',
    '.jobsearch-ViewjobPaneWrapper',
    '[data-testid*="scrollable" i]',
    '[class*="content" i]'
  ];

  for (const sel of selectors) {
    try {
      const els = document.querySelectorAll(sel);
      for (const el of els) {
        if (!isVisible(el)) continue;
        if (el.scrollHeight > el.clientHeight) {
          el.scrollTop = el.scrollHeight;
          el.dispatchEvent(new Event('scroll', { bubbles: true }));
        }
      }
    } catch {}
  }
  return true;
}

// ─── HELPER: detectCaptcha ────────────────────────────────────────────────────

function detectCaptcha() {
  const captchaSelectors = [
    // Arkose Labs / FunCaptcha (used by Indeed)
    'iframe[src*="arkoselabs"]',
    'iframe[src*="arkose"]',
    'iframe[src*="client-api.arkoselabs.com"]',
    '#enforcementFrame',
    'iframe#fc-iframe-wrap',
    'div[id*="arkose" i]',
    'div[class*="arkose" i]',
    'div[data-testid*="arkose" i]',
    // Google reCAPTCHA
    'iframe[src*="recaptcha"]',
    'iframe[title*="recaptcha" i]',
    '.g-recaptcha',
    'div[id*="recaptcha" i]',
    'div[class*="recaptcha" i]',
    // hCaptcha
    'iframe[src*="hcaptcha"]',
    'iframe[title*="hcaptcha" i]',
    '.h-captcha',
    'div[id*="hcaptcha" i]',
    'div[class*="hcaptcha" i]',
    // Cloudflare Turnstile
    'iframe[src*="turnstile"]',
    'iframe[src*="challenges.cloudflare.com"]',
    '.cf-turnstile',
    'div[id*="turnstile" i]',
    'div[class*="turnstile" i]',
    // Indeed Generic & Custom Challenge Containers
    '[data-testid*="captcha" i]',
    'div[class*="captcha" i]',
    'div[id*="captcha" i]',
    '#captcha-container',
    '.ia-Captcha',
    'iframe[title*="challenge" i]',
    'div[class*="challenge" i]',
    'div[id*="challenge" i]'
  ];

  for (const s of captchaSelectors) {
    try {
      const els = document.querySelectorAll(s);
      for (const el of els) {
        if (!isVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 20) continue;

        // Check if already solved
        const rcResp = document.querySelector('textarea#g-recaptcha-response, textarea[name="g-recaptcha-response"]');
        if (rcResp && rcResp.value.trim().length > 0) continue;
        const rcChecked = el.querySelector?.('.recaptcha-checkbox-checked, [aria-checked="true"]');
        if (rcChecked) continue;

        const hcResp = document.querySelector('textarea[name="h-captcha-response"]');
        if (hcResp && hcResp.value.trim().length > 0) continue;

        const cfResp = document.querySelector('input[name="cf-turnstile-response"]');
        if (cfResp && cfResp.value.trim().length > 0) continue;

        // Active, unsolved CAPTCHA detected — scroll it into view for user
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {}
        return true;
      }
    } catch {}
  }
  return false;
}

// ─── COMMAND: click_next_or_submit ────────────────────────────────────────────

function clickNextOrSubmit(platform) {
  const p = platform || detectPlatform();

  // 1. Scroll page and containers down so review content & footer buttons are rendered
  scrollModalDown();

  // 2. Check for human verification (CAPTCHA)
  if (detectCaptcha()) {
    return {
      captcha: true,
      reason: 'Human verification (CAPTCHA) detected on page. Please complete verification in your browser tab.'
    };
  }

  // Helper: click the first visible, enabled button matching selectors (using isVisible instead of offsetParent)
  function tryClick(selList) {
    for (const s of selList) {
      try {
        const els = document.querySelectorAll(s);
        for (const btn of els) {
          if (isVisible(btn) && !btn.disabled) {
            safeClick(btn);
            return btn;
          }
        }
      } catch {}
    }
    return null;
  }

  // 3. Submit selectors (checked first)
  const submitSels = [
    // Indeed
    'button[data-tn-element="submit-apply-button"]',
    'button[data-tn-element*="submit" i]',
    'button[data-testid="submit-apply-button"]',
    'button[data-testid*="submit" i]',
    'button[aria-label*="Submit application" i]',
    'button[aria-label*="Submit your application" i]',
    'button[aria-label*="Submit" i]',
    '.ia-BasePage-footer button[type="submit"]',
    '.ia-BasePage-footer button.ia-BasePage-button',
    '.ia-BasePage-footer button',
    'div[class*="SubmitButton"] button',
    'button[class*="SubmitButton"]',
    'button[class*="ia-Submit"]',
    '#review-page button[type="submit"]',
    '#review-page button',
    // LinkedIn
    'button[aria-label*="Submit application" i]',
    // Generic
    'button[type="submit"]:not([disabled])',
    'input[type="submit"]:not([disabled])',
  ];
  if (tryClick(submitSels)) return { submitted: true };

  // 4. Text-based submit search
  for (const btn of document.querySelectorAll('button:not([disabled]), input[type="submit"]:not([disabled]), a[role="button"]:not([disabled])')) {
    if (!isVisible(btn)) continue;
    const txt = (btn.innerText || btn.value || btn.getAttribute('aria-label') || '').trim().toLowerCase();
    if (
      txt === 'submit' ||
      txt === 'submit application' ||
      txt === 'submit your application' ||
      txt === 'submit application now' ||
      txt === 'send application' ||
      txt === 'confirm application' ||
      txt === 'review and submit'
    ) {
      safeClick(btn);
      return { submitted: true };
    }
  }

  // 5. Next / Continue selectors
  const nextSels = [
    // Indeed
    'button[data-tn-element="continue-apply-button"]',
    'button[data-tn-element*="continue" i]',
    'button[data-tn-element*="next" i]',
    'button[data-testid*="continue" i]',
    'button[data-testid*="next" i]',
    'button[aria-label*="Continue to next step" i]',
    'button[aria-label*="continue" i]:not([disabled])',
    'button[aria-label*="Review your application" i]',
    '.ia-BasePage-footer button',
    // LinkedIn
    'button[aria-label*="Continue to next step" i]',
    'button[aria-label*="Review your application" i]',
    'footer button.artdeco-button--primary:not([disabled])',
    // Generic
    'button[class*="continue" i]:not([disabled])',
    '#next-button:not([disabled])',
    'button.btn-primary:not([disabled])',
    'button[class*="next" i]:not([disabled])',
  ];
  if (tryClick(nextSels)) return { advanced: true };

  // 6. Text-based next/continue search
  for (const btn of document.querySelectorAll('button:not([disabled]), a[role="button"]:not([disabled])')) {
    if (!isVisible(btn)) continue;
    const txt = (btn.innerText || btn.value || btn.getAttribute('aria-label') || '').trim().toLowerCase();
    if (
      txt === 'continue' ||
      txt === 'next' ||
      txt === 'next step' ||
      txt === 'review' ||
      txt === 'review application' ||
      txt === 'review your application' ||
      txt === 'proceed' ||
      txt === 'save and continue'
    ) {
      safeClick(btn);
      return { advanced: true };
    }
  }

  return { stuck: true };
}

// ─── COMMAND: dismiss_modal ───────────────────────────────────────────────────

function dismissModal() {
  const closeSelectors = [
    'button[aria-label*="Dismiss" i]',
    '.artdeco-modal__dismiss',
    'button[data-testid*="close" i]',
    '.ia-CloseButton',
    'button[aria-label*="close" i]',
    '.modal-close',
    'button[class*="close" i]',
  ];

  for (const s of closeSelectors) {
    try {
      const els = document.querySelectorAll(s);
      for (const btn of els) {
        if (isVisible(btn)) {
          btn.click();
          setTimeout(() => {
            const discard = findOne([
              'button[data-control-name*="discard" i]',
              'button[aria-label*="Discard" i]',
              'button[class*="discard" i]',
            ]);
            if (discard) discard.click();
          }, 400);
          return { closed: true };
        }
      }
    } catch {}
  }
  return { closed: false };
}

// ─── Message router ───────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
  // Check if message is a state update broadcast
  if (req.type === 'AP_STATE') {
    updateDockFromState(req.state);
    return false;
  }

  const handle = () => {
    switch (req.action) {
      case 'scan_jobs':            return scanJobs(req.platform);
      case 'click_job_card':       return clickJobCard(req.index, req.jobId, req.platform);
      case 'get_job_detail':       return getJobDetail(req.platform);
      case 'click_apply_btn':      return clickApplyBtn(req.platform);
      case 'check_modal_open':     return checkModalOpen(req.platform);
      case 'fill_form':            return fillForm(req.profile, req.savedAnswers, req.platform);
      case 'click_next_or_submit': return clickNextOrSubmit(req.platform);
      case 'scroll_down':          return { ok: true, scrolled: scrollModalDown() };
      case 'detect_captcha':       return { captcha: detectCaptcha() };
      case 'show_captcha_alert':   return showCaptchaAlert(req.jobTitle);
      case 'dismiss_modal':        return dismissModal();
      default:                     return { error: 'Unknown action' };
    }
  };

  try {
    sendResponse(handle());
  } catch (e) {
    sendResponse({ error: String(e) });
  }
  return false;
});

// ─── Persistent In-Page Dock & Live HUD ───────────────────────────────────────

function showCaptchaAlert(jobTitle) {
  scrollModalDown();
  detectCaptcha(); // will scroll visible captcha into view
  const dock = document.getElementById('ja-dock');
  if (dock) {
    dock.style.borderColor = 'rgba(245, 158, 11, 0.9)';
    dock.style.boxShadow = '0 0 25px rgba(245, 158, 11, 0.6)';
    const status = document.getElementById('ja-dock-status');
    if (status) {
      status.textContent = 'Solve CAPTCHA then click 👉';
      status.style.color = '#f59e0b';
    }
    const resumeBtn = document.getElementById('ja-dock-resume');
    if (resumeBtn) resumeBtn.style.display = '';
    const apBtn = document.getElementById('ja-dock-ap');
    if (apBtn) apBtn.style.display = 'none';
    const stopBtn = document.getElementById('ja-dock-stop');
    if (stopBtn) stopBtn.style.display = 'none';
  }
  return { ok: true };
}

function mountDock() {
  if (document.getElementById('ja-dock')) return;

  const dock = document.createElement('div');
  dock.id = 'ja-dock';
  dock.style.cssText = `
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    gap: 8px;
    background: rgba(9, 13, 22, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.5);
    border-radius: 999px;
    padding: 7px 16px 7px 14px;
    box-shadow: 0 10px 30px rgba(0,0,0,0.7), 0 0 20px rgba(56,189,248,0.2);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 12px;
    backdrop-filter: blur(16px);
    user-select: none;
    transition: all 0.25s ease;
  `;

  dock.innerHTML = `
    <span style="font-weight:800; color:#38bdf8; display:flex; align-items:center; gap:5px; white-space:nowrap;">
      ⚡ Job Agent
    </span>
    <span id="ja-dock-pulse" style="display:none; width:8px; height:8px; border-radius:50%; background:#10b981; box-shadow:0 0 8px #10b981; animation: ja-pulse 1.5s infinite;"></span>
    <span id="ja-dock-status" style="font-size:11px; color:#94a3b8; white-space:nowrap; max-width:180px; overflow:hidden; text-overflow:ellipsis;">Ready</span>
    <span id="ja-dock-stats" style="font-size:10px; font-weight:700; color:#10b981; white-space:nowrap; display:none;"></span>
    <button id="ja-dock-ap" style="
      background: linear-gradient(135deg, #10b981, #059669);
      color: #fff; border: none; border-radius: 999px;
      padding: 5px 13px; font-size: 11px; font-weight: 700;
      cursor: pointer; white-space: nowrap; box-shadow: 0 2px 8px rgba(16,185,129,0.4);
    ">🚀 Auto-Pilot</button>
    <button id="ja-dock-resume" style="
      display:none; background: linear-gradient(135deg, #f59e0b, #d97706);
      color: #fff; border: none; border-radius: 999px;
      padding: 5px 13px; font-size: 11px; font-weight: 700;
      cursor: pointer; white-space: nowrap; box-shadow: 0 2px 8px rgba(245,158,11,0.4);
    ">👉 Submit & Resume</button>
    <button id="ja-dock-stop" style="
      display:none; background: #ef4444; color: #fff;
      border: none; border-radius: 999px; padding: 5px 13px;
      font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap;
    ">🛑 Stop</button>
    <button id="ja-dock-db" style="
      background: rgba(255,255,255,0.08); color: #cbd5e1;
      border: 1px solid rgba(255,255,255,0.15); border-radius: 999px;
      padding: 5px 11px; font-size: 11px; font-weight: 600; cursor: pointer;
    " title="Open Auto-Pilot Dashboard">📊</button>
    <button id="ja-dock-x" style="
      background:none; border:none; color:#475569; cursor:pointer; font-size:14px; padding:0 2px;
    " title="Hide dock">✕</button>
  `;

  document.body.appendChild(dock);

  // Setup buttons
  document.getElementById('ja-dock-ap')?.addEventListener('click', async () => {
    const btn = document.getElementById('ja-dock-ap');
    const stopBtn = document.getElementById('ja-dock-stop');
    const status = document.getElementById('ja-dock-status');

    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Starting...';
    }
    const platform = detectPlatform();

    try {
      const res = await chrome.runtime.sendMessage({
        type: 'START_AUTOPILOT',
        platform,
      });

      if (res?.error) {
        alert('Job Agent: ' + res.error);
        if (btn) {
          btn.disabled = false;
          btn.textContent = '🚀 Auto-Pilot';
        }
      } else {
        // Successfully started: switch to running UI immediately
        if (btn) btn.style.display = 'none';
        if (stopBtn) stopBtn.style.display = '';
        if (status) {
          status.textContent = 'Scanning jobs...';
          status.style.color = '#38bdf8';
        }
      }
    } catch (e) {
      alert('Job Agent: ' + String(e.message || e));
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🚀 Auto-Pilot';
      }
    }
  });

  document.getElementById('ja-dock-resume')?.addEventListener('click', () => {
    const resumeBtn = document.getElementById('ja-dock-resume');
    if (resumeBtn) resumeBtn.textContent = '⏳ Submitting...';
    chrome.runtime.sendMessage({ type: 'RESUME_AUTOPILOT' });
  });

  document.getElementById('ja-dock-stop')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'STOP_AUTOPILOT' });
  });

  document.getElementById('ja-dock-db')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
  });

  document.getElementById('ja-dock-x')?.addEventListener('click', () => {
    dock.style.opacity = '0';
    dock.style.transform = 'translateY(10px)';
    setTimeout(() => dock.remove(), 250);
  });

  // Initial sync
  chrome.runtime.sendMessage({ type: 'GET_STATE' }).then(res => {
    if (res?.state) updateDockFromState(res.state);
  }).catch(() => {});
}

function updateDockFromState(st) {
  if (!st) return;
  const apBtn     = document.getElementById('ja-dock-ap');
  const resumeBtn = document.getElementById('ja-dock-resume');
  const stopBtn   = document.getElementById('ja-dock-stop');
  const status    = document.getElementById('ja-dock-status');
  const pulse     = document.getElementById('ja-dock-pulse');
  const stats     = document.getElementById('ja-dock-stats');
  const dbBtn     = document.getElementById('ja-dock-db');
  const dock      = document.getElementById('ja-dock');

  if (!apBtn || !stopBtn || !status) return;

  const running = !!st.running;
  const isCaptcha = st.phase === 'paused_captcha';

  if (isCaptcha) {
    apBtn.style.display = 'none';
    stopBtn.style.display = 'none';
    if (resumeBtn) {
      resumeBtn.style.display = '';
      resumeBtn.textContent = '👉 Submit & Resume';
    }
    if (pulse) pulse.style.display = 'none';
    status.textContent = 'Solve CAPTCHA then click 👉';
    status.style.color = '#f59e0b';
    if (dock) {
      dock.style.borderColor = 'rgba(245, 158, 11, 0.9)';
      dock.style.boxShadow = '0 10px 30px rgba(0,0,0,0.7), 0 0 20px rgba(245,158,11,0.4)';
    }
  } else {
    if (resumeBtn) resumeBtn.style.display = 'none';
    apBtn.style.display   = running ? 'none' : '';
    stopBtn.style.display = running ? '' : 'none';
    if (pulse) pulse.style.display = running ? 'inline-block' : 'none';
    status.textContent = (st.statusMsg || 'Ready').slice(0, 35);
    status.style.color = running ? '#38bdf8' : '#94a3b8';
    if (dock) {
      dock.style.borderColor = 'rgba(56, 189, 248, 0.5)';
      dock.style.boxShadow = '0 10px 30px rgba(0,0,0,0.7), 0 0 20px rgba(56,189,248,0.2)';
    }
  }

  const applied = st.appliedJobs?.length || 0;
  const pending = st.pendingJobs?.length || 0;

  if (stats) {
    if (running || applied > 0 || pending > 0) {
      stats.style.display = 'inline-block';
      stats.textContent = `✅${applied} ${pending > 0 ? `⏸️${pending}` : ''}`;
    } else {
      stats.style.display = 'none';
    }
  }

  if (dbBtn && pending > 0) {
    dbBtn.textContent = `📊 ${pending}`;
    dbBtn.style.color = '#f59e0b';
    dbBtn.style.borderColor = 'rgba(245,158,11,0.5)';
  }
}

// Mount dock after DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(mountDock, 1000));
} else {
  setTimeout(mountDock, 1000);
}

// Re-mount on SPA navigation (Indeed/LinkedIn route changes)
window.__JA_LAST_HREF__ = location.href;
new MutationObserver(() => {
  if (location.href !== window.__JA_LAST_HREF__) {
    window.__JA_LAST_HREF__ = location.href;
    setTimeout(mountDock, 1500);
  }
}).observe(document.body || document.documentElement, { subtree: true, childList: true });
