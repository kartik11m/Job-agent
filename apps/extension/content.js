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

function getExtensionRuntime() {
  try {
    return typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime : null;
  } catch {
    return null;
  }
}

function showContextRefreshNotice() {
  const status = document.getElementById('ja-dock-status');
  const dock = document.getElementById('ja-dock');
  const apBtn = document.getElementById('ja-dock-ap');
  const resumeBtn = document.getElementById('ja-dock-resume');
  const stopBtn = document.getElementById('ja-dock-stop');
  if (status) {
    status.textContent = 'Extension reloaded — refresh this tab to reconnect.';
    status.style.color = '#f59e0b';
  }
  if (apBtn) apBtn.style.display = 'none';
  if (resumeBtn) resumeBtn.style.display = 'none';
  if (stopBtn) stopBtn.style.display = 'none';
  if (dock) dock.style.borderColor = 'rgba(245,158,11,0.9)';
}

function sendExtensionMessage(message) {
  const runtime = getExtensionRuntime();
  if (!runtime) {
    showContextRefreshNotice();
    return Promise.resolve(null);
  }
  try {
    return Promise.resolve(runtime.sendMessage(message)).catch(error => {
      if (/extension context invalidated|context.*invalidated/i.test(String(error?.message || error))) {
        showContextRefreshNotice();
      }
      return null;
    });
  } catch (error) {
    showContextRefreshNotice();
    return Promise.resolve(null);
  }
}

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
  if (/(^|\.)internshala\.com$/i.test(h) && !/(^|\.)trainings\.internshala\.com$/i.test(h)) return 'internshala';
  if (h.includes('greenhouse.io'))   return 'greenhouse';
  if (h.includes('lever.co'))        return 'lever';
  return 'generic';
}

function getInternshalaDetailInfo() {
  if (!/\/internship\/detail\//i.test(location.pathname)) return null;
  const titleEl = findOne(['.profile_on_detail_page', '.detail_view .profile', '.detail_body .profile', 'h1', 'h2', '[role="heading"]', '[class*="internship-title" i]', '[class*="job-title" i]']) ||
    $$('h1, h2, h3, [role="heading"]').find(el => {
      const text = el.innerText?.trim() || '';
      return isVisible(el) && text.length > 3 && text.length < 180 && /\b(internship|intern|job)\b/i.test(text) && !/about the|who can apply|perks|requirements/i.test(text);
    });
  const companyEl = findOne(['a[href*="/company/"]', '.company_name', '[class*="company_name"]']);
  if (!titleEl) return null;
  return {
    index: 0,
    id: location.pathname.split('/').filter(Boolean).pop() || 'current_internship',
    title: titleEl.innerText.trim(),
    company: companyEl?.innerText?.trim() || '',
    url: location.href,
  };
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
    const detailJob = getInternshalaDetailInfo();
    if (detailJob) return { jobs: [detailJob] };
    const cards = $$('.internship_meta, .individual_internship');
    const jobs = cards.slice(0, 25).map((el, i) => ({
        index: i,
        id: el.id || `is_${i}`,
        title: (el.querySelector('.profile, .heading_4_5, [class*="profile"]')?.innerText || `Internship ${i + 1}`).trim(),
        company: (el.querySelector('.company_name, .heading_6, [class*="company_name"]')?.innerText || '').trim(),
        url: el.querySelector('a.view_detail_button, a[href*="/internship/detail/"]')?.href || location.href,
      }));
    if (jobs.length) return { jobs };

    return { jobs: [] };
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
    const detail = getInternshalaDetailInfo();
    const apply = findOne(['#top_easy_apply_button', '#easy_apply_button', 'button[id*="easy_apply" i]', 'a[id*="easy_apply" i]']);
    return {
      loaded: !!detail || isVisible(apply),
      title: detail?.title || document.title.replace(/\s*[-|].*$/, '').trim(),
      company: detail?.company || '',
      hasApplyBtn: isVisible(apply),
      url: location.href,
    };
  }

  return { loaded: true };
}

// ─── COMMAND: click_apply_btn ─────────────────────────────────────────────────

function clickApplyBtn(platform) {
  const p = platform || detectPlatform();
  const controlText = el => [el?.innerText, el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, ' ').trim();
  const hasVisibleBox = el => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
  };

  if (p === 'internshala') {
    const internshalaApplied = Array.from(document.querySelectorAll('#top_easy_apply_button, #easy_apply_button, button, a[role="button"]'))
      .find(el => hasVisibleBox(el) && /\balready\s+applied\b/i.test(controlText(el)));
    if (internshalaApplied) return { clicked: false, alreadyApplied: true };
  }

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

  if (p === 'internshala') {
    const directApply = findOne(['#top_easy_apply_button', '#easy_apply_button', 'button[id*="easy_apply" i]', 'a[id*="easy_apply" i]']);
    if (hasVisibleBox(directApply) && !directApply.disabled && directApply.getAttribute('aria-disabled') !== 'true') {
      directApply.scrollIntoView({ behavior: 'instant', block: 'center' });
      safeClick(directApply);
      return { clicked: true, btnText: controlText(directApply), selector: 'internshala-apply-button' };
    }
  }

  // Current Indeed pages expose Easy Apply as a direct SmartApply anchor.
  if (p === 'indeed') {
    const smartApplyLinks = Array.from(document.querySelectorAll(
      'a[href*="applybyapplyablejobid" i], a[href*="smartapply.indeed.com" i]'
    ));
    for (const link of smartApplyLinks) {
      const text = controlText(link);
      if (!hasVisibleBox(link) || !/\bapply\b/i.test(text) || /\b(applied|submitted)\b/i.test(text)) continue;
      link.scrollIntoView({ behavior: 'instant', block: 'center' });
      safeClick(link);
      return { clicked: true, btnText: text, selector: 'smartapply-link' };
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
      if (!hasVisibleBox(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
      const txt = controlText(el);

      // Skip non-apply utility buttons (save, share, report)
      if (!txt.includes('apply')) continue;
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
    if (!hasVisibleBox(el)) continue;
    const txt = controlText(el);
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
    // Treat Indeed's SmartApply route as an application form. Search-page text fields
    // are not application forms, so keep these selectors scoped to apply UI only.
    const isSmartApplyRoute = location.hostname.includes('smartapply.indeed.com') && location.pathname.includes('/indeedapply/');
    if (isSmartApplyRoute) return { open: true };

    const modalSelectors = [
      // The Indeed apply overlay/page
      '.ia-BasePage', '.ia-container', '#ia-container',
      '[class*="IndeedApplyWidget"]', '[class*="indeedApplyWidget"]',
      // Iframe-based apply widget
      'iframe[name*="indeedapply"]', 'iframe[src*="indeedapply"]',
      // Role-based dialog
      'div[role="dialog"]',
      // Form elements inside a modal/overlay
      '.jobsearch-IndeedApplyWidget form',
    ];
    const open = modalSelectors.some(selector => $$(selector).some(el => isVisible(el)));
    return { open };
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
    const form = findOne(['.modal-dialog', '.apply-form', '#cover_letter_text', '#application-form', 'form#application_form', 'form[action*="apply" i]', '[id*="apply-form" i]']);
    const submit = document.querySelector('#submit');
    const availability = document.querySelector('#application-form input[type="radio"], #easy_apply_modal input[type="radio"]');
    return { open: isVisible(form) || isVisible(submit) || isVisible(availability) };
  }

  const hasForm = !!document.querySelector('div[role="dialog"] input, .modal input, form input');
  return { open: hasForm };
}

function getApplicationContext() {
  const onIndeedApply = /(^|\.)smartapply\.indeed\.com$/i.test(location.hostname) && /\/indeedapply\//i.test(location.pathname);
  if (!onIndeedApply) return { open: false, url: location.href };
  const alreadyApplied = /\byou\s+have\s+already\s+applied\s+to\s+this\s+job\b/i.test(document.body?.innerText || '');
  return {
    open: true,
    alreadyApplied,
    url: location.href,
    text: (document.body?.innerText || '').slice(0, 12000),
  };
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
    { keys: ['notice', 'availability'], val: profile.notice_period_days == null ? '' : String(profile.notice_period_days) },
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
  const expYears = profile.years_of_experience;
  for (const input of $$('input:not([type="hidden"])')) {
    const combo = `${input.name} ${input.id} ${input.placeholder} ${input.getAttribute('aria-label') || ''}`.toLowerCase();
    if (expYears != null && !input.value && combo.includes('experience') && !combo.includes('work')) {
      if (setVal(input, String(expYears))) fieldsFilled++;
    }
  }

  // Cover letters, eligibility, declarations, and resume choices require an explicit user answer.

  // Apply user-saved answers from pending queue
  for (const [label, answer] of Object.entries(savedAnswers || {})) {
    const lc = label.toLowerCase();
    for (const lbl of $$('label')) {
      if (!lbl.innerText?.toLowerCase().includes(lc)) continue;
      const inputs = lbl.htmlFor ? [document.getElementById(lbl.htmlFor)].filter(Boolean) : Array.from(lbl.querySelectorAll('input, select, textarea'));
      for (const input of inputs) {
        if (input.type === 'radio' || input.type === 'checkbox') {
          const answerText = String(answer).toLowerCase();
          const optionText = (lbl.innerText || input.value || '').toLowerCase();
          const selected = input.type === 'checkbox'
            ? answer === true || answerText === 'yes' || answerText === 'true' || answerText === optionText || answerText === String(input.value).toLowerCase()
            : answerText === optionText || answerText === String(input.value).toLowerCase();
          if (selected) {
            if (!input.checked) { input.click(); fieldsFilled++; }
          }
        } else if (setVal(input, answer)) fieldsFilled++;
      }
    }
  }

  // ── Detect UNANSWERED REQUIRED fields ──────────────────────────────────────
  const unansweredRequired = [];
  $$('input[required]:not([type="hidden"]):not([type="submit"]):not([type="file"]), textarea[required], select[required], [aria-required="true"]').forEach(el => {
    if (el.type === 'radio' || el.type === 'checkbox') {
      const group = el.name ? $$(`input[type="${el.type}"][name="${CSS.escape(el.name)}"]`) : [el];
      if (group.some(option => option.checked)) return;
    }
    if (el.type !== 'radio' && el.type !== 'checkbox' && el.value?.trim()) return;
    const lbl = document.querySelector(`label[for="${el.id}"]`) ||
                el.closest('.form-group, .ia-FormElement, .artdeco-form-element, [class*="field"]')?.querySelector('label');
    const labelText = (lbl?.innerText || el.placeholder || el.name || 'Application question').trim();
    const options = el.tagName === 'SELECT'
      ? Array.from(el.options).map(o => o.text.trim()).filter(t => t && !t.includes('Select'))
      : (el.type === 'radio' || el.type === 'checkbox')
        ? Array.from(el.name ? $$(`input[type="${el.type}"][name="${CSS.escape(el.name)}"]`) : [el]).map(option => document.querySelector(`label[for="${CSS.escape(option.id)}"]`)?.innerText?.trim() || option.value).filter(Boolean)
      : [];
    if (!unansweredRequired.some(q => q.label === labelText)) unansweredRequired.push({ label: labelText, type: el.type || el.tagName.toLowerCase(), options });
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
  // Indeed's final review keeps Submit disabled until its reCAPTCHA checkbox is completed.
  const isIndeedReview = location.hostname.includes('indeed.com') && location.pathname.includes('/indeedapply/form/review');
  const submitControl = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'))
    .find(btn => /submit\s+your\s+application/i.test([btn.innerText, btn.textContent, btn.value, btn.getAttribute('aria-label')].filter(Boolean).join(' ')));
  // Indeed can leave the reCAPTCHA iframe mounted after the user solves it. Its enabled
  // submit control is the reliable signal that verification has finished.
  if (isIndeedReview && submitControl && !submitControl.disabled && submitControl.getAttribute('aria-disabled') !== 'true' && submitControl.getAttribute('data-disabled') !== 'true') {
    return false;
  }
  const recaptchaFrame = Array.from(document.querySelectorAll(
    'iframe[src*="recaptcha" i], iframe[src*="recaptcha.net" i], iframe[title*="recaptcha" i]'
  )).find(frame => {
    const rect = frame.getBoundingClientRect();
    return (isVisible(frame) && rect.width >= 20 && rect.height >= 20) || isIndeedReview;
  });
  const disabledSubmit = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'))
    .find(btn => /submit\s+your\s+application/i.test([btn.innerText, btn.textContent, btn.value, btn.getAttribute('aria-label')].filter(Boolean).join(' ')) &&
      (btn.disabled || btn.getAttribute('aria-disabled') === 'true' || btn.getAttribute('data-disabled') === 'true'));
  const recaptchaNotice = /protected by\s+reCAPTCHA/i.test(document.body?.innerText || '');
  if (disabledSubmit && (recaptchaFrame || (isIndeedReview && recaptchaNotice))) {
    try { (recaptchaFrame || disabledSubmit).scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
    return true;
  }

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
  // Scroll page and containers down so review content and footer buttons are rendered.
  scrollModalDown();
  if (detectCaptcha()) {
    return {
      captcha: true,
      reason: 'Human verification (CAPTCHA) detected on page. Please complete verification in your browser tab.'
    };
  }

  // Internshala's final application control has a stable id and the visible
  // label is only "Submit". Prefer it over generic controls.
  if ((platform || detectPlatform()) === 'internshala') {
    const internshalaSubmit = document.querySelector('#submit');
    if (internshalaSubmit && isVisible(internshalaSubmit) && !internshalaSubmit.disabled && internshalaSubmit.getAttribute('aria-disabled') !== 'true') {
      safeClick(internshalaSubmit);
      return { submitClicked: true, selector: '#submit' };
    }
  }

  const buttons = Array.from(document.querySelectorAll('button:not([disabled]), input[type="submit"]:not([disabled]), a[role="button"]:not([aria-disabled="true"]), [role="button"]:not([aria-disabled="true"])'))
    .filter(btn => isVisible(btn));
  // Use only user-facing labels here. Indeed adds data-testid/other metadata to
  // buttons; concatenating those attributes made an otherwise exact Submit label fail.
  const label = btn => [btn.innerText, btn.textContent, btn.value, btn.getAttribute('aria-label')]
    .filter(Boolean).join(' ').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  const isSubmitLabel = text => text === 'submit' || /\bsubmit\b(?:\s+your)?\s+application\b/.test(text) ||
    /\b(?:send|confirm)\s+(?:your\s+)?application\b/.test(text) ||
    /\breview\s+and\s+submit\b/.test(text);
  const submit = buttons.find(btn => isSubmitLabel(label(btn)));
  if (submit) {
    safeClick(submit);
    return { submitClicked: true };
  }

  const nextLabels = new Set(['continue', 'next', 'next step', 'review', 'review application', 'review your application', 'proceed', 'save and continue']);
  const next = buttons.find(btn => nextLabels.has(label(btn)));
  if (next) {
    safeClick(next);
    return { advanced: true };
  }

  return { stuck: true };
}

function checkApplicationStatus() {
  const isIndeedApplyRoute = /(^|\.)smartapply\.indeed\.com$/i.test(location.hostname) && /\/indeedapply\//i.test(location.pathname);
  const bodyText = document.body?.innerText || '';
  if (isIndeedApplyRoute && /\byou\s+have\s+already\s+applied\s+to\s+this\s+job\b/i.test(bodyText)) {
    return { submitted: false, alreadyApplied: true, evidence: 'You have already applied to this job' };
  }
  if (detectPlatform() === 'internshala') {
    const internshalaApplied = Array.from(document.querySelectorAll('#top_easy_apply_button, #easy_apply_button, button, a[role="button"]'))
      .some(el => isVisible(el) && /\balready\s+applied\b/i.test([el.innerText, el.textContent, el.getAttribute('aria-label')].filter(Boolean).join(' ')));
    if (internshalaApplied) {
      return { submitted: false, alreadyApplied: true, evidence: 'Internshala shows Already applied' };
    }
    const recommendationDialog = findOne(['#easy_apply_modal', '[role="dialog"]']);
    const recommendationText = recommendationDialog?.innerText || '';
    if (/recommended\s+internships\s+for\s+you/i.test(recommendationText) &&
        /\b(skip|apply now)\b/i.test(recommendationText)) {
      return { submitted: true, evidence: 'Internshala showed recommended internships after submission' };
    }
  }
  const confirmationSelectors = [
    '[role="alert"]', '[role="status"]', '[aria-live="polite"]', '[aria-live="assertive"]',
    'h1', 'h2', 'h3', '[data-testid*="application-success" i]', '#ia-application-success'
  ];
  const visibleText = Array.from(document.querySelectorAll(confirmationSelectors.join(',')))
    .filter(el => isVisible(el))
    .map(el => (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  const confirmationPattern = /(?:your\s+)?application\s+(?:(?:has\s+been|was)\s+)?(?:successfully\s+)?(?:submitted|sent|received)\b|thanks\s+for\s+applying\b|you\s+have\s+successfully\s+applied\b/i;
  const evidence = visibleText.find(text => confirmationPattern.test(text));
  const alreadyAppliedEvidence = visibleText.find(text => /\byou\s+have\s+already\s+applied\s+to\s+this\s+job\b/i.test(text));
  return {
    submitted: !!evidence,
    alreadyApplied: !!alreadyAppliedEvidence,
    evidence: evidence || alreadyAppliedEvidence || null,
  };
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

const extensionRuntime = getExtensionRuntime();
if (extensionRuntime?.onMessage?.addListener) extensionRuntime.onMessage.addListener((req, sender, sendResponse) => {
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
      case 'get_application_context': return getApplicationContext();
      case 'fill_form':            return fillForm(req.profile, req.savedAnswers, req.platform);
      case 'click_next_or_submit': return clickNextOrSubmit(req.platform);
      case 'check_application_status': return checkApplicationStatus();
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
  watchForCaptchaCompletion();
  const dock = document.getElementById('ja-dock');
  if (dock) {
    dock.style.borderColor = 'rgba(245, 158, 11, 0.9)';
    dock.style.boxShadow = '0 0 25px rgba(245, 158, 11, 0.6)';
    const status = document.getElementById('ja-dock-status');
    if (status) {
      status.textContent = 'Solve CAPTCHA; submission will continue automatically';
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

let captchaCompletionObserver = null;
function watchForCaptchaCompletion() {
  if (captchaCompletionObserver) captchaCompletionObserver.disconnect();
  if (window.__jaCaptchaPoll) clearInterval(window.__jaCaptchaPoll);
  const enabledSubmitExists = () => {
    const button = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'))
      .find(el => /submit\s+your\s+application/i.test([el.innerText, el.textContent, el.value, el.getAttribute('aria-label')].filter(Boolean).join(' ')));
    return !!button && isVisible(button) && !button.disabled && button.getAttribute('aria-disabled') !== 'true' && button.getAttribute('data-disabled') !== 'true';
  };
  const check = () => {
    if (!enabledSubmitExists()) return;
    captchaCompletionObserver?.disconnect();
    captchaCompletionObserver = null;
    if (window.__jaCaptchaPoll) clearInterval(window.__jaCaptchaPoll);
    window.__jaCaptchaPoll = null;
    sendExtensionMessage({ type: 'CAPTCHA_SOLVED' });
  };
  captchaCompletionObserver = new MutationObserver(check);
  captchaCompletionObserver.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'data-disabled'] });
  window.__jaCaptchaPoll = setInterval(check, 500);
  check();
  setTimeout(() => {
    captchaCompletionObserver?.disconnect();
    captchaCompletionObserver = null;
    if (window.__jaCaptchaPoll) clearInterval(window.__jaCaptchaPoll);
    window.__jaCaptchaPoll = null;
  }, 10 * 60 * 1000);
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
      const res = await sendExtensionMessage({
        type: 'START_AUTOPILOT',
        platform,
      });

      if (!res) {
        showContextRefreshNotice();
        return;
      }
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
    sendExtensionMessage({ type: 'RESUME_AUTOPILOT' });
  });

  document.getElementById('ja-dock-stop')?.addEventListener('click', () => {
    sendExtensionMessage({ type: 'STOP_AUTOPILOT' });
  });

  document.getElementById('ja-dock-db')?.addEventListener('click', () => {
    sendExtensionMessage({ type: 'OPEN_DASHBOARD' });
  });

  document.getElementById('ja-dock-x')?.addEventListener('click', () => {
    dock.style.opacity = '0';
    dock.style.transform = 'translateY(10px)';
    setTimeout(() => dock.remove(), 250);
  });

  // Initial sync
  sendExtensionMessage({ type: 'GET_STATE' }).then(res => {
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
  const isManualReview = st.phase === 'paused_manual';

  if (isCaptcha) {
    apBtn.style.display = 'none';
    stopBtn.style.display = 'none';
    if (resumeBtn) {
      resumeBtn.style.display = '';
      resumeBtn.textContent = '👉 Submit & Resume';
    }
    if (pulse) pulse.style.display = 'none';
    status.textContent = 'Solve CAPTCHA; submission continues automatically';
    status.style.color = '#f59e0b';
    if (dock) {
      dock.style.borderColor = 'rgba(245, 158, 11, 0.9)';
      dock.style.boxShadow = '0 10px 30px rgba(0,0,0,0.7), 0 0 20px rgba(245,158,11,0.4)';
    }
  } else if (isManualReview) {
    apBtn.style.display = 'none';
    stopBtn.style.display = 'none';
    if (resumeBtn) {
      resumeBtn.style.display = '';
      resumeBtn.textContent = '↻ Retry Current Application';
    }
    if (pulse) pulse.style.display = 'none';
    status.textContent = (st.statusMsg || 'Manual review required').slice(0, 60);
    status.style.color = '#f59e0b';
    if (dock) {
      dock.style.borderColor = 'rgba(245,158,11,0.9)';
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
