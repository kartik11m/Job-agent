/**
 * Job Agent — Content Script
 * 
 * ROLE: ATOMIC DOM WORKER only.
 * - Each message handler does ONE thing and returns immediately
 * - NO long loops, NO setTimeout chains here (those live in background.js)
 * - Background service worker orchestrates; we just execute single steps
 */

// ─── Utilities ────────────────────────────────────────────────────────────────

function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

function setVal(el, val) {
  if (!el || val === undefined || val === null) return false;
  const str = String(val);
  el.focus();
  // React / Vue compatible value setter
  const nativeInput = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value') ||
                      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
  if (nativeInput?.set) nativeInput.set.call(el, str);
  else el.value = str;
  el.dispatchEvent(new Event('input',  { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur',   { bubbles: true }));
  return true;
}

function findOne(selectors, root = document) {
  for (const s of selectors) {
    const el = root.querySelector(s);
    if (el) return el;
  }
  return null;
}

function detectPlatform() {
  const h = location.hostname;
  if (h.includes('linkedin.com'))   return 'linkedin';
  if (h.includes('naukri.com'))     return 'naukri';
  if (h.includes('indeed.'))        return 'indeed';
  if (h.includes('internshala.com')) return 'internshala';
  if (h.includes('greenhouse.io'))  return 'greenhouse';
  if (h.includes('lever.co'))       return 'lever';
  return 'generic';
}

// ─── COMMAND: scan_jobs ───────────────────────────────────────────────────────

function scanJobs(platform) {
  const p = platform || detectPlatform();

  if (p === 'indeed') {
    // Indeed search results page
    const cards = $$('.job_seen_beacon, [data-testid="slider_item"], .resultContent');
    return {
      jobs: cards.slice(0, 25).map((el, i) => {
        const link = el.querySelector('a[data-jk], h2 a[data-jk], a[id^="job_"]');
        const jk = link?.dataset?.jk || link?.href?.match(/jk=([a-f0-9]+)/)?.[1] || `job_${i}`;
        return {
          index: i, id: jk,
          title: (el.querySelector('[data-testid="jobTitle"] span, .jcs-JobTitle span, h2 a span, .jobTitle')?.innerText || `Job ${i+1}`).trim(),
          company: (el.querySelector('[data-testid="company-name"], .companyName, [class*="company"]')?.innerText || '').trim(),
        };
      })
    };
  }

  if (p === 'linkedin') {
    const selSets = [
      '[data-occludable-job-id]',
      '.jobs-search-results__list-item',
      'li:has(a[href*="/jobs/view/"])',
    ];
    let cards = [];
    for (const s of selSets) {
      cards = $$(s).filter(el =>
        el.querySelector('a[href*="/jobs/view/"]') || el.dataset.occludableJobId
      );
      if (cards.length > 0) break;
    }
    return {
      jobs: cards.slice(0, 20).map((el, i) => ({
        index: i,
        id: el.dataset.occludableJobId || el.dataset.jobId || `li_${i}`,
        title: (el.querySelector('.job-card-list__title, a[aria-label], .job-card-container__link')?.innerText || `Job ${i+1}`).trim(),
        company: (el.querySelector('.job-card-container__primary-description, .job-card-container__company-name')?.innerText || '').trim(),
      }))
    };
  }

  if (p === 'naukri') {
    const cards = $$('.srp-jobtuple-wrapper, article.jobTuple, [data-job-id]');
    return {
      jobs: cards.slice(0, 20).map((el, i) => ({
        index: i,
        id: el.dataset.jobId || `nk_${i}`,
        title: (el.querySelector('a.title, .title, h3 a')?.innerText || `Job ${i+1}`).trim(),
        company: (el.querySelector('.comp-name, .companyInfo a')?.innerText || '').trim(),
      }))
    };
  }

  if (p === 'internshala') {
    const cards = $$('.internship_meta, .individual_internship');
    return {
      jobs: cards.slice(0, 20).map((el, i) => ({
        index: i,
        id: el.id || `is_${i}`,
        title: (el.querySelector('.profile, .heading_4_5')?.innerText || `Internship ${i+1}`).trim(),
        company: (el.querySelector('.company_name, .heading_6')?.innerText || '').trim(),
      }))
    };
  }

  return { jobs: [] };
}

// ─── COMMAND: click_job_card ──────────────────────────────────────────────────

function clickJobCard(index, jobId, platform) {
  const p = platform || detectPlatform();

  if (p === 'indeed') {
    const cards = $$('.job_seen_beacon, [data-testid="slider_item"], .resultContent');
    const card = cards[index];
    if (!card) return { clicked: false };
    // Click the job title link to load detail panel
    const link = card.querySelector(`a[data-jk="${jobId}"], a[data-jk], h2 a, a`);
    if (link) { link.click(); return { clicked: true }; }
    card.click();
    return { clicked: true };
  }

  if (p === 'linkedin') {
    const cards = $$('[data-occludable-job-id], .jobs-search-results__list-item, li:has(a[href*="/jobs/view/"])');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a[href*="/jobs/view/"]') || card;
    link.click();
    return { clicked: true };
  }

  if (p === 'naukri') {
    const cards = $$('.srp-jobtuple-wrapper, article.jobTuple');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a.title, a[href*="naukri.com/job-listings"], a');
    if (link) { link.click(); return { clicked: true }; }
    return { clicked: false };
  }

  if (p === 'internshala') {
    const cards = $$('.internship_meta, .individual_internship');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a.view_detail_button, a[href*="internship/detail"], a');
    if (link) { link.click(); return { clicked: true }; }
    return { clicked: false };
  }

  return { clicked: false };
}

// ─── COMMAND: get_job_detail ──────────────────────────────────────────────────

function getJobDetail(platform) {
  const p = platform || detectPlatform();

  if (p === 'indeed') {
    // Indeed loads job detail in right panel (.jobsearch-ViewJobLayout--detail)
    // or on job detail page directly
    const titleEl = findOne([
      '[data-testid="jobsearch-JobInfoHeader-title"]',
      'h1.jobsearch-JobInfoHeader-title',
      '.jobsearch-JobInfoHeader-title',
      '.jobViewHeader h1',
      'h1',
    ]);
    if (!titleEl) return { loaded: false };

    const compEl = findOne([
      '[data-testid="inlineHeader-companyName"] a',
      '[data-testid="employer-name"]',
      '.jobsearch-JobInfoHeader-companyName',
      '[data-company-name]',
    ]);

    const hasApplyBtn = !!(findOne([
      '#indeedApplyButton',
      '[data-testid="indeedApplyButton"]',
      '.indeed-apply-button',
      '.jobsearch-IndeedApplyButton-contentWrapper button',
      'button[data-tn-element*="applyButton"]',
    ]));

    return {
      loaded: true,
      title: titleEl.innerText?.trim(),
      company: compEl?.innerText?.trim() || '',
      hasApplyBtn,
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
    return { loaded: !!(titleEl || hasApplyBtn), title: titleEl?.innerText?.trim(), hasApplyBtn };
  }

  if (p === 'naukri') {
    const titleEl = findOne(['h1.jd-header-title, .jd-header-title, h1']);
    return { loaded: !!titleEl, title: titleEl?.innerText?.trim() };
  }

  return { loaded: true };
}

// ─── COMMAND: click_apply_btn ─────────────────────────────────────────────────

function clickApplyBtn(platform) {
  const p = platform || detectPlatform();

  // Check "already applied" state first
  const alreadyMarkers = [
    '[aria-label*="Applied" i]',
    '.applied-status',
    '[data-testid*="applied" i]',
  ];
  if (alreadyMarkers.some(s => document.querySelector(s)?.offsetParent !== null)) {
    return { clicked: false, alreadyApplied: true };
  }

  let selectors = [];
  if (p === 'indeed') {
    selectors = [
      '#indeedApplyButton',
      '[data-testid="indeedApplyButton"]',
      '.indeed-apply-button',
      'button[data-tn-element*="applyButton"]',
      '.jobsearch-IndeedApplyButton-contentWrapper button',
      '.jobsearch-IndeedApplyButton-buttonContainer button',
      // Generic fallback
      'button[class*="apply" i]',
    ];
  } else if (p === 'linkedin') {
    selectors = [
      '.jobs-apply-button:not([disabled])',
      'button[aria-label*="Easy Apply" i]:not([disabled])',
      '.jobs-s-apply button',
    ];
  } else if (p === 'naukri') {
    selectors = [
      'button.apply-button:not([disabled])',
      'a.apply-button',
      '#apply-button',
      'button[title="Apply"]',
    ];
  } else if (p === 'internshala') {
    selectors = [
      '#easy_apply_button',
      '.easy_apply_button',
      '#continue_button',
    ];
  } else {
    selectors = ['button[class*="apply" i]', 'a[class*="apply" i]'];
  }

  for (const s of selectors) {
    const btn = document.querySelector(s);
    if (btn && btn.offsetParent !== null && !btn.disabled) {
      const txt = (btn.innerText || btn.value || '').toLowerCase();
      if (txt.includes('applied')) return { clicked: false, alreadyApplied: true };

      // Check if external redirect (href to another domain)
      const href = btn.getAttribute('href') || btn.closest('a')?.href;
      if (href && !href.includes(location.hostname) && !href.startsWith('#')) {
        return { clicked: false, external: true, reason: 'Redirects to company site' };
      }

      btn.scrollIntoView({ behavior: 'instant', block: 'center' });
      btn.click();
      return { clicked: true, btnText: btn.innerText?.trim() };
    }
  }

  return { clicked: false, reason: 'No visible Apply button found' };
}

// ─── COMMAND: check_modal_open ────────────────────────────────────────────────

function checkModalOpen(platform) {
  const p = platform || detectPlatform();

  if (p === 'indeed') {
    // IndeedApply modal / overlay
    const modal = findOne([
      '.ia-BasePage',
      '.indeed-apply-widget',
      '#ia-container',
      '.ia-container',
      '[class*="ia-"] form',
      '.jobsearch-IndeedApplyWidget',
    ]);
    return { open: !!modal };
  }

  if (p === 'linkedin') {
    const modal = findOne([
      '.jobs-easy-apply-modal',
      '.artdeco-modal[role="dialog"]',
      '.jobs-apply-form',
    ]);
    return { open: !!modal };
  }

  if (p === 'naukri') {
    const modal = findOne(['.apply-form-container', '.overlay-container', '#apply-floating-button2']);
    return { open: !!modal };
  }

  if (p === 'internshala') {
    const modal = findOne(['.modal-dialog', '.apply-form', '#cover_letter_text']);
    return { open: !!modal };
  }

  // Check for any visible form with required fields
  const form = document.querySelector('form input[required], form textarea[required]');
  return { open: !!form };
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

  // ── Standard field patterns ─────────────────────────────────────────────────
  const fieldMap = [
    { keys: ['first_name', 'firstname', 'given-name', 'given_name'], val: firstName },
    { keys: ['last_name',  'lastname',  'family-name', 'family_name', 'surname'], val: lastName },
    { keys: ['email'], val: profile.email || '' },
    { keys: ['phone', 'tel', 'mobile'], val: profile.phone || '' },
    { keys: ['location', 'city', 'address'], val: profile.current_location || '' },
    { keys: ['linkedin'], val: profile.linkedin_url || '' },
    { keys: ['github'], val: profile.github_url || '' },
    { keys: ['website', 'portfolio'], val: profile.portfolio_url || profile.github_url || '' },
    { keys: ['notice', 'availability'], val: String(profile.notice_period_days || 15) },
  ];

  for (const { keys, val } of fieldMap) {
    if (!val) continue;
    for (const input of $$('input:not([type="hidden"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"])')) {
      if (input.value) continue; // already filled
      const id   = (input.id   || '').toLowerCase();
      const name = (input.name || '').toLowerCase();
      const ph   = (input.placeholder || '').toLowerCase();
      const ac   = (input.autocomplete || '').toLowerCase();
      if (keys.some(k => id.includes(k) || name.includes(k) || ph.includes(k) || ac.includes(k))) {
        if (setVal(input, val)) { fieldsFilled++; break; }
      }
    }
  }

  // Full name fallback (single field)
  if (fullName) {
    for (const input of $$('input[name*="name" i]:not([type="hidden"])', )) {
      if (!input.value && (input.name.toLowerCase().includes('full') || input.name === 'name' || input.autocomplete === 'name')) {
        if (setVal(input, fullName)) { fieldsFilled++; break; }
      }
    }
  }

  // Years of experience
  const expYears = (() => {
    if (!profile.experiences?.length) return 2;
    const startY = new Date(profile.experiences[0].start_date || '2020').getFullYear();
    return Math.max(0, new Date().getFullYear() - startY);
  })();
  for (const input of $$('input:not([type="hidden"])')) {
    const combo = `${input.name} ${input.id} ${input.placeholder}`.toLowerCase();
    if (!input.value && combo.includes('experience') && !combo.includes('work')) {
      if (setVal(input, String(expYears))) { fieldsFilled++; break; }
    }
  }

  // Cover letter / motivation textarea
  const coverTa = findOne([
    'textarea[name*="cover" i]', 'textarea[id*="cover" i]',
    'textarea[name*="motivation" i]', 'textarea[placeholder*="why" i]',
    'textarea[placeholder*="cover" i]', 'textarea[name*="letter" i]',
    'textarea#coverletter', 'textarea[id*="letter" i]',
  ]);
  if (coverTa && !coverTa.value) {
    const exp0 = profile.experiences?.[0];
    const skillList = profile.skills?.slice(0, 5).map(s => s.name).join(', ') || 'modern technologies';
    const pitch = `Hi, I am ${fullName || 'a motivated professional'}${exp0 ? `, currently a ${exp0.title} at ${exp0.company_name}` : ''}. My core skills include ${skillList}. I am excited about this opportunity and confident I can contribute meaningfully from day one. I am available to join with ${profile.notice_period_days || 15} days notice.`;
    if (setVal(coverTa, pitch)) fieldsFilled++;
  }

  // Platform-specific fields
  if (p === 'indeed') {
    // IndeedApply modal fields
    const iaModal = findOne(['.ia-BasePage', '.indeed-apply-widget', '#ia-container', '.ia-container']);
    if (iaModal) {
      const iaFields = [
        { sels: ['.ia-Name .ia-NameInput input', 'input[name="name"]'], val: fullName },
        { sels: ['input[name="phone"]', '.ia-Phone input'], val: profile.phone || '' },
        { sels: ['input[type="email"]'], val: profile.email || '' },
      ];
      for (const { sels, val } of iaFields) {
        if (!val) continue;
        const el = findOne(sels, iaModal);
        if (el && !el.value && setVal(el, val)) fieldsFilled++;
      }

      // Work authorization radio (pick "Yes, I am authorized")
      $$('input[type="radio"]', iaModal).forEach(r => {
        const lbl = document.querySelector(`label[for="${r.id}"]`)?.innerText?.toLowerCase() || '';
        if ((lbl.includes('yes') || lbl.includes('authorized') || r.value?.toLowerCase().includes('yes')) && !r.checked) {
          r.click(); fieldsFilled++;
        }
      });
    }
  }

  if (p === 'linkedin') {
    // Auto-answer simple Yes/No radios in LinkedIn Easy Apply
    $$('input[type="radio"]').forEach(r => {
      const lbl = document.querySelector(`label[for="${r.id}"]`)?.innerText?.toLowerCase() || r.value?.toLowerCase() || '';
      if (lbl === 'yes' && !r.checked) { r.click(); fieldsFilled++; }
    });

    // Select experience dropdowns
    $$('select').forEach(sel => {
      if (!sel.value && sel.options.length > 1) {
        // Pick first non-empty option
        for (const opt of sel.options) {
          if (opt.value && opt.value !== '0') {
            sel.value = opt.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            fieldsFilled++;
            break;
          }
        }
      }
    });
  }

  // Apply saved answers from pending queue
  for (const [label, answer] of Object.entries(savedAnswers || {})) {
    const lc = label.toLowerCase();
    for (const lbl of $$('label')) {
      if (!lbl.innerText?.toLowerCase().includes(lc)) continue;
      const inputId = lbl.htmlFor;
      const input = inputId ? document.getElementById(inputId) : lbl.nextElementSibling;
      if (input && !input.value && setVal(input, answer)) { fieldsFilled++; break; }
    }
  }

  // ── Detect unanswered REQUIRED fields ─────────────────────────────────────
  const unansweredRequired = [];
  const skipLabels = ['name','email','phone','location','city','linkedin','github','website','notice'];

  $$('input[required]:not([type="hidden"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea[required], select[required]').forEach(el => {
    if (el.value?.trim()) return;
    const lbl = document.querySelector(`label[for="${el.id}"]`) ||
                el.closest('.form-group, .artdeco-form-element, .ia-FormElement, [class*="field"]')?.querySelector('label');
    const labelText = (lbl?.innerText || el.placeholder || el.name || 'Unknown field').trim();
    const lc = labelText.toLowerCase();
    if (skipLabels.some(s => lc.includes(s))) return;
    const options = el.tagName === 'SELECT' ? Array.from(el.options).map(o => o.text).filter(t => t) : [];
    unansweredRequired.push({ label: labelText, type: el.type || el.tagName.toLowerCase(), options });
  });

  return { fieldsFilled, unansweredRequired };
}

// ─── COMMAND: click_next_or_submit ────────────────────────────────────────────

function clickNextOrSubmit(platform) {
  const p = platform || detectPlatform();
  const unknownFields = [];

  // Submit selectors (platform-specific first)
  const submitSels = p === 'linkedin' ? [
    'button[aria-label*="Submit application" i]',
    '.jobs-easy-apply-modal footer button.artdeco-button--primary[aria-label*="submit" i]',
  ] : p === 'indeed' ? [
    '.ia-continueButton[data-tn-element*="submit"]',
    'button[data-tn-element*="submit"]',
    'button[type="submit"]:not([disabled])',
  ] : [
    'button[type="submit"]:not([disabled])',
    'input[type="submit"]',
  ];

  for (const s of submitSels) {
    const btn = document.querySelector(s);
    if (btn && btn.offsetParent !== null && !btn.disabled) {
      btn.click();
      return { submitted: true };
    }
  }

  // Generic submit
  const genericSubmit = findOne([
    'button[aria-label*="Submit application" i]',
    'button[type="submit"]:not([disabled])',
    'input[type="submit"]',
  ]);
  if (genericSubmit && genericSubmit.offsetParent !== null) {
    genericSubmit.click();
    return { submitted: true };
  }

  // Next / Continue selectors
  const nextSels = p === 'linkedin' ? [
    'button[aria-label*="Continue to next step" i]',
    'button[aria-label*="Review your application" i]',
    '.jobs-easy-apply-modal footer button.artdeco-button--primary:not([disabled])',
  ] : p === 'indeed' ? [
    '.ia-continueButton',
    'button[data-tn-element*="continue"]',
    'button[data-tn-element*="next"]',
    'a[data-tn-element*="continue"]',
  ] : [
    'button[class*="next" i]:not([disabled])',
    'button[class*="continue" i]:not([disabled])',
    '#next-button:not([disabled])',
    'button.btn-primary:not([disabled])',
  ];

  for (const s of nextSels) {
    const btn = document.querySelector(s);
    if (btn && btn.offsetParent !== null && !btn.disabled) {
      btn.click();
      return { advanced: true };
    }
  }

  return { stuck: true, unknownFields };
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
    '.ia-ModalCloseButton',
  ];
  for (const s of closeSelectors) {
    const btn = document.querySelector(s);
    if (btn) {
      btn.click();
      // Confirm discard if prompted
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
  return { closed: false };
}

// ─── Legacy: extractJobDetails (for popup) ───────────────────────────────────

function extractJobDetails() {
  const detail = getJobDetail(detectPlatform());
  return {
    title: detail.title || document.title,
    company: detail.company || '',
    description: document.querySelector('#job-details, #jobDescriptionText, .job-desc')?.innerText?.slice(0, 2000) || '',
    url: location.href,
  };
}

// ─── Message router ───────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
  const handle = () => {
    switch (req.action) {
      case 'scan_jobs':           return scanJobs(req.platform);
      case 'click_job_card':      return clickJobCard(req.index, req.jobId, req.platform);
      case 'get_job_detail':      return getJobDetail(req.platform);
      case 'click_apply_btn':     return clickApplyBtn(req.platform);
      case 'check_modal_open':    return checkModalOpen(req.platform);
      case 'fill_form':           return fillForm(req.profile, req.savedAnswers, req.platform);
      case 'click_next_or_submit':return clickNextOrSubmit(req.platform);
      case 'dismiss_modal':       return dismissModal();
      // Legacy popup actions
      case 'extract_job':         return extractJobDetails();
      case 'autofill':            return fillForm(req.profile, {}, detectPlatform());
      case 'auto_apply':          return { ok: true, msg: 'Use Auto-Pilot via dashboard for best results' };
      case 'batch_autopilot':     return { ok: true, msg: 'Batch now runs via background service worker' };
      case 'stop_autopilot':      return { ok: true };
      default:                    return { error: 'Unknown action' };
    }
  };

  try {
    sendResponse(handle());
  } catch (e) {
    sendResponse({ error: String(e) });
  }
  return false; // Synchronous — no need to keep channel open
});

// ─── Persistent In-Page Dock ─────────────────────────────────────────────────

function mountDock() {
  if (document.getElementById('ja-dock')) return;

  const dock = document.createElement('div');
  dock.id = 'ja-dock';
  dock.style.cssText = `
    position: fixed; bottom: 20px; right: 20px; z-index: 2147483647;
    display: flex; align-items: center; gap: 8px;
    background: rgba(9, 13, 22, 0.97);
    border: 1px solid rgba(56, 189, 248, 0.5); border-radius: 999px;
    padding: 8px 16px 8px 14px;
    box-shadow: 0 8px 32px rgba(0,0,0,0.7), 0 0 20px rgba(56,189,248,0.15);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 12px; backdrop-filter: blur(20px); user-select: none;
    transition: opacity 0.3s ease;
  `;

  dock.innerHTML = `
    <span style="font-weight:800;color:#38bdf8;white-space:nowrap;">⚡ Job Agent</span>
    <span id="ja-dock-status" style="font-size:10px;color:#94a3b8;white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis;"></span>
    <button id="ja-dock-ap" style="
      background:linear-gradient(135deg,#10b981,#059669);color:#fff;
      border:none;border-radius:999px;padding:5px 13px;font-size:11px;
      font-weight:700;cursor:pointer;white-space:nowrap;">🚀 Auto-Pilot</button>
    <button id="ja-dock-stop" style="
      display:none;background:#ef4444;color:#fff;
      border:none;border-radius:999px;padding:5px 13px;font-size:11px;
      font-weight:700;cursor:pointer;white-space:nowrap;">🛑 Stop</button>
    <button id="ja-dock-db" style="
      background:rgba(255,255,255,0.08);color:#cbd5e1;
      border:1px solid rgba(255,255,255,0.15);border-radius:999px;
      padding:5px 11px;font-size:11px;font-weight:600;cursor:pointer;">📊</button>
    <button id="ja-dock-x" style="background:none;border:none;color:#475569;cursor:pointer;font-size:14px;padding:0 2px;">✕</button>
  `;
  document.body.appendChild(dock);

  const apBtn   = document.getElementById('ja-dock-ap');
  const stopBtn = document.getElementById('ja-dock-stop');
  const dbBtn   = document.getElementById('ja-dock-db');
  const xBtn    = document.getElementById('ja-dock-x');
  const status  = document.getElementById('ja-dock-status');

  // Poll state from background every 2s to update dock UI
  async function pollState() {
    if (!document.getElementById('ja-dock')) return; // removed
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
      const st = resp?.state;
      if (st) {
        status.textContent = st.statusMsg?.slice(0, 40) || '';
        const running = st.running;
        apBtn.style.display   = running ? 'none' : '';
        stopBtn.style.display = running ? '' : 'none';
        if (st.pendingJobs?.length > 0) {
          dbBtn.textContent = `📊 ${st.pendingJobs.length}`;
          dbBtn.style.color = '#f59e0b';
        }
      }
    } catch {}
    setTimeout(pollState, 2000);
  }
  pollState();

  // Auto-Pilot start
  apBtn.addEventListener('click', async () => {
    apBtn.disabled = true;
    apBtn.textContent = '⏳...';
    const platform = detectPlatform();
    const [tab] = await chrome.tabs.query ? [] : []; // Not available in content script
    // Send to background via runtime message
    const result = await chrome.runtime.sendMessage({
      type: 'START_AUTOPILOT',
      tabId: null, // background will use the sender's tab
      platform,
    });
    if (result?.error) {
      alert('Job Agent: ' + result.error);
    }
    apBtn.disabled = false;
    apBtn.textContent = '🚀 Auto-Pilot';
  });

  stopBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'STOP_AUTOPILOT' });
  });

  dbBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
  });

  xBtn.addEventListener('click', () => {
    dock.style.opacity = '0';
    setTimeout(() => dock.remove(), 300);
  });

  // Listen for state updates broadcast from background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'AP_STATE') {
      const st = msg.state;
      status.textContent = st.statusMsg?.slice(0, 40) || '';
      const running = st.running;
      apBtn.style.display   = running ? 'none' : '';
      stopBtn.style.display = running ? '' : 'none';
    }
  });
}

// Mount after page load + re-mount on SPA navigation
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(mountDock, 1500));
} else {
  setTimeout(mountDock, 1500);
}

let _prevUrl = location.href;
new MutationObserver(() => {
  if (location.href !== _prevUrl) {
    _prevUrl = location.href;
    setTimeout(mountDock, 2000);
  }
}).observe(document.body || document.documentElement, { subtree: true, childList: true });
