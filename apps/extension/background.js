/**
 * Job Agent — Background Service Worker (MV3)
 * 
 * ARCHITECTURE: Background Orchestrator
 * - Runs state machine via dynamic setTimeout chain
 * - Keeps running even when user switches tabs or minimizes
 * - Fallback profile ensures it NEVER hangs on "Loading profile..."
 * - Automatically moves questions to Pending queue and advances to next job
 */

const API_BASE = 'http://localhost:8000/api/v1';
const STATE_KEY = 'apState';

function platformLabel(platform) {
  return ({ indeed: 'Indeed', internshala: 'Internshala', linkedin: 'LinkedIn', naukri: 'Naukri' })[platform] || 'job site';
}

// ─── Default Profile (instant fallback if backend is offline) ────────────────
// ─── Profile helpers ──────────────────────────────────────────────────────────

async function fetchProfile(timeoutMs = 2000) {
  try {
    const res = await fetch(`${API_BASE}/profile`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const data = await res.json();
    await chrome.storage.local.set({ cachedProfile: data, profileTs: Date.now() });
    return data;
  } catch {
    return null;
  }
}

async function getProfile() {
  try {
    const { userProfile, cachedProfile } = await chrome.storage.local.get(['userProfile', 'cachedProfile']);
    // 1. Explicit user profile saved in extension dashboard
    if (userProfile?.full_name && userProfile.email !== 'kartik.dev@example.com') return userProfile;
    // 2. Cached API profile
    if (cachedProfile?.full_name && cachedProfile.email !== 'kartik.dev@example.com') return cachedProfile;
  } catch {}
  return null;
}

// ─── State helpers ────────────────────────────────────────────────────────────

async function getState() {
  const data = await chrome.storage.local.get(STATE_KEY);
  return data[STATE_KEY] || { running: false, phase: 'idle' };
}

async function setState(patch) {
  const cur = await getState();
  const next = { ...cur, ...patch, updatedAt: Date.now() };
  await chrome.storage.local.set({ [STATE_KEY]: next });
  // Broadcast to all extension views
  chrome.runtime.sendMessage({ type: 'AP_STATE', state: next }).catch(() => {});
  // Also send directly to the active tab content script
  if (next.tabId) {
    chrome.tabs.sendMessage(next.tabId, { type: 'AP_STATE', state: next }).catch(() => {});
  }
  return next;
}

// ─── Send command to content script (with auto-inject recovery) ─────────────

async function cmd(tabId, action, payload = {}) {
  try {
    return await chrome.tabs.sendMessage(tabId, { action, ...payload });
  } catch (e) {
    // Reinject if the tab was open before an extension reload invalidated its old content context.
    const message = String(e.message || e);
    if (/Receiving end does not exist|Extension context invalidated/i.test(message)) {
      try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
        await new Promise(r => setTimeout(r, 400));
        return await chrome.tabs.sendMessage(tabId, { action, ...payload });
      } catch (err) {
        return { error: String(err.message || err) };
      }
    }
    return { error: String(e.message || e) };
  }
}

// ─── Main loop (dynamic setTimeout chain) ────────────────────────────────────

let _tickTimer = null;

function scheduleTick(delayMs = 1000) {
  if (_tickTimer) clearTimeout(_tickTimer);
  _tickTimer = setTimeout(async () => {
    _tickTimer = null;
    try {
      await tick();
    } catch (e) {
      console.error('[AP] tick error:', e);
      // Don't stop — reschedule so a single error doesn't kill the loop
      const st = await getState();
      if (st.running) scheduleTick(2000);
    }
  }, delayMs);
}

// Watchdog alarm (1 min) restarts loop if SW went to sleep mid-run
try {
  if (typeof chrome !== 'undefined' && chrome?.alarms?.create) {
    chrome.alarms.create('ap_watchdog', { periodInMinutes: 1 });
    chrome.alarms.create('profile_refresh', { periodInMinutes: 5 });

    chrome.alarms.onAlarm.addListener(async ({ name }) => {
      try {
        if (name === 'ap_watchdog') {
          const state = await getState();
          if (state.running && !_tickTimer) {
            console.log('[AP] Watchdog waking up loop');
            scheduleTick(200);
          }
        }
        if (name === 'profile_refresh') {
          fetchProfile(2000);
        }
      } catch (err) {
        console.warn('[AP] onAlarm error:', err);
      }
    });
  }
} catch (e) {
  console.warn('[AP] chrome.alarms setup skipped:', e);
}

// ─── State machine ────────────────────────────────────────────────────────────

async function tick() {
  const state = await getState();
  if (!state.running) return;

  // Validate tab existence
  try {
    const targetTab = await chrome.tabs.get(state.tabId);
    if (state.platform === 'internshala' && state.currentJob && ['wait_detail', 'apply', 'wait_modal', 'fill', 'advance', 'confirm_submit'].includes(state.phase)) {
      const currentUrl = new URL(targetTab.url || '');
      const expectedUrl = new URL(state.currentJob.url);
      const correctInternshalaHost = /(^|\.)internshala\.com$/i.test(currentUrl.hostname) && !/(^|\.)trainings\.internshala\.com$/i.test(currentUrl.hostname);
      const sameInternship = currentUrl.pathname === expectedUrl.pathname;
      if (!correctInternshalaHost || !sameInternship) {
        await setState({
          running: false,
          phase: 'paused_manual',
          statusMsg: `Paused: the Internshala tab left "${state.currentJob.title}". Open that internship again before retrying.`
        });
        return;
      }
    }
  } catch {
    await setState({ running: false, statusMsg: '❌ Target tab was closed. Reopen a job search page and restart.' });
    return;
  }

  console.log(`[AP] tick — phase=${state.phase} jobIndex=${state.currentJobIndex}/${state.jobQueue?.length}`);

  switch (state.phase) {
    case 'scan':        return doScan(state);
    case 'next_job':    return doNextJob(state);
    case 'wait_detail': return doWaitDetail(state);
    case 'apply':       return doApply(state);
    case 'wait_modal':  return doWaitModal(state);
    case 'resume_current_job': return resumeCurrentJob(state);
    case 'confirm_submit': return confirmSubmit(state);
    case 'fill':        return doFill(state);
    case 'advance':     return doAdvance(state);
    case 'done':
      await setState({ running: false, phase: 'idle', statusMsg: buildDoneMsg(state) });
      updateBadge(state.pendingJobs?.length || 0);
      return;
    default:
      console.warn('[AP] Unknown phase:', state.phase, '— resetting to scan');
      await setState({ phase: 'scan' });
      scheduleTick(500);
  }
}

// PHASE: scan – list job cards on page
async function doScan(state) {
  await setState({ statusMsg: '🔍 Scanning job listings on page...' });

  // Up to 5 retries over 5s to let the page finish loading
  let result = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    result = await cmd(state.tabId, 'scan_jobs', { platform: state.platform });
    console.log(`[AP] scan attempt ${attempt}:`, result?.jobs?.length, 'jobs, error:', result?.error);
    if (result && !result.error && result.jobs && result.jobs.length > 0) break;
    if (attempt < 5) await new Promise(r => setTimeout(r, 1000));
  }

  if (!result || result.error || !result.jobs?.length) {
    // Don't stop — tell user to navigate to a job search page
    await setState({
      running: false,
      statusMsg: `❌ No job cards found. Please go to Indeed/LinkedIn search results (e.g. indeed.com/jobs?q=developer) then restart.`
    });
    return;
  }

  console.log(`[AP] Scan found ${result.jobs.length} jobs`);
  await setState({
    phase: 'next_job',
    jobQueue: result.jobs,
    currentJobIndex: 0,
    appliedJobs: state.appliedJobs || [],
    pendingJobs: state.pendingJobs || [],
    skippedJobs: state.skippedJobs || [],
    statusMsg: `✅ Found ${result.jobs.length} jobs. Starting to apply...`,
  });
  scheduleTick(500);
}

// PHASE: next_job – pick next job from queue
async function doNextJob(state) {
  const { jobQueue = [], currentJobIndex = 0 } = state;
  if (currentJobIndex >= jobQueue.length) {
    await setState({ phase: 'done' });
    scheduleTick(100);
    return;
  }

  const job = jobQueue[currentJobIndex];
  console.log(`[AP] Processing job ${currentJobIndex + 1}/${jobQueue.length}: "${job.title}"`);
  await setState({
    phase: 'wait_detail',
    currentJob: job,
    waitCount: 0,
    fillStep: 0,
    statusMsg: `📋 [${currentJobIndex + 1}/${jobQueue.length}] Opening: ${job.title}${job.company ? ' @ ' + job.company : ''}`,
  });

  if (state.platform === 'internshala') {
    let target;
    try { target = new URL(job.url); } catch {}
    if (!target || !/(^|\.)internshala\.com$/i.test(target.hostname) || /(^|\.)trainings\.internshala\.com$/i.test(target.hostname) || !/\/internship\/detail\//i.test(target.pathname)) {
      return pauseForManualReview({ ...state, currentJob: job }, 'This Internshala result does not have a valid internship detail link.');
    }
    await chrome.tabs.update(state.tabId, { url: target.href });
    await setState({ currentJob: job, phase: 'wait_detail', waitCount: 0, fillStep: 0, statusMsg: `Opening selected internship: ${job.title}...` });
  } else {
    const clickResult = await cmd(state.tabId, 'click_job_card', { index: currentJobIndex, jobId: job.id, platform: state.platform });
    console.log('[AP] click_job_card result:', clickResult);
  }
  scheduleTick(1500); // Let job detail pane start loading
}

// PHASE: wait_detail – verify job detail panel loaded
async function doWaitDetail(state) {
  const wait = (state.waitCount || 0) + 1;
  const detail = await cmd(state.tabId, 'get_job_detail', { platform: state.platform });
  console.log(`[AP] wait_detail (${wait}):`, detail);

  if (detail && !detail.error && detail.loaded) {
    await setState({
      // Preserve the queue title when a detail page exposes only a generic title.
      currentJob: { ...state.currentJob, ...detail, title: detail.title || state.currentJob?.title },
      phase: 'apply',
      waitCount: 0,
      statusMsg: `🔍 "${state.currentJob?.title}" loaded. Looking for Apply button...`
    });
    scheduleTick(800);
    return;
  }

  if (wait >= 6) {
    // After 6s give up waiting and try to apply anyway
    console.log('[AP] wait_detail timed out — proceeding to apply phase');
    await setState({ phase: 'apply', waitCount: 0 });
    scheduleTick(600);
    return;
  }

  await setState({ waitCount: wait, statusMsg: `⏳ Loading job details... (${wait}/6)` });
  scheduleTick(1000);
}

// PHASE: apply – click Apply / Easy Apply
async function doApply(state) {
  // Retry loop: give Indeed up to 4 attempts (4 seconds) to render the Apply button in the pane
  let result = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    result = await cmd(state.tabId, 'click_apply_btn', { platform: state.platform });
    console.log(`[AP] click_apply_btn attempt ${attempt}:`, result);
    if (result && result.clicked) {
      break;
    }
    if (result && (result.alreadyApplied || result.external)) {
      break;
    }
    if (attempt < 4) {
      await setState({ statusMsg: `🔍 Looking for Apply button (attempt ${attempt}/4)...` });
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  if (!result || result.error) {
    console.log('[AP] apply error — skipping:', result?.error);
    return pauseForManualReview(state, `Could not interact with ${platformLabel(state.platform)}: ${result?.error || 'unknown'}`);
  }
  if (result.alreadyApplied) {
    return skipJob(state, 'Already applied to this job');
  }
  if (result.external) {
    return skipJob(state, 'External company website — skipped');
  }
  if (!result.clicked) {
    return pauseForManualReview(state, result.reason || 'No visible Apply control found. Check this job before continuing.');
  }

  await setState({
    phase: 'wait_modal',
    waitCount: 0,
    modalRetryCount: 0,
    statusMsg: `🖊️ Clicked Apply for "${state.currentJob?.title}" — waiting for form...`
  });
  scheduleTick(1500);
}

// PHASE: wait_modal – wait for modal / inline form to appear
async function findIndeedApplicationTab(state, fallbackTabId) {
  const current = await cmd(fallbackTabId, 'get_application_context');
  if (current?.open) return fallbackTabId;
  const tabs = await chrome.tabs.query({ url: '*://smartapply.indeed.com/beta/indeedapply/*' });
  const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const title = normalize(state.currentJob?.title);
  const company = normalize(state.currentJob?.company);
  const candidates = [];
  for (const tab of tabs) {
    if (!tab.id) continue;
    const context = await cmd(tab.id, 'get_application_context');
    const text = normalize(context?.text);
    const titleWords = title.split(' ').filter(Boolean);
    const companyWords = company.split(' ').filter(Boolean);
    const titleMatches = !!title && (text.includes(title) || (titleWords.length >= 2 && titleWords.every(word => text.includes(word))));
    const companyMatches = !company || text.includes(company) || (companyWords.length >= 2 && companyWords.every(word => text.includes(word)));
    const openedFromCurrentJobTab = tab.openerTabId === fallbackTabId;
    if (context?.open && ((titleMatches && companyMatches) || (context.alreadyApplied && openedFromCurrentJobTab))) {
      candidates.push({ id: tab.id, lastAccessed: tab.lastAccessed || 0 });
    }
  }
  candidates.sort((a, b) => b.lastAccessed - a.lastAccessed);
  return candidates[0]?.id || fallbackTabId;
}

async function doWaitModal(state) {
  const wait = (state.waitCount || 0) + 1;
  const initialStatus = await cmd(state.tabId, 'check_application_status', { platform: state.platform });
  if (initialStatus?.alreadyApplied) return skipJob(state, `${platformLabel(state.platform)} says this job was already applied to`);
  if (initialStatus?.submitted) return applyJob(state, initialStatus);
  const targetTabId = state.platform === 'indeed'
    ? await findIndeedApplicationTab(state, state.tabId)
    : state.tabId;
  if (targetTabId !== state.tabId) {
    await setState({ tabId: targetTabId, statusMsg: `Found the Indeed application for "${state.currentJob?.title}". Continuing there...` });
  }
  const targetStatus = await cmd(targetTabId, 'check_application_status', { platform: state.platform });
  if (targetStatus?.alreadyApplied) return skipJob(state, `${platformLabel(state.platform)} says this job was already applied to`);
  if (targetStatus?.submitted) return applyJob(state, targetStatus);
  const result = await cmd(targetTabId, 'check_modal_open', { platform: state.platform });
  console.log(`[AP] wait_modal (${wait}):`, result);

  if (result?.open) {
    await setState({ tabId: targetTabId, phase: 'fill', waitCount: 0, fillStep: 0, statusMsg: `✍️ Form opened for "${state.currentJob?.title}"` });
    scheduleTick(600);
    return;
  }

  // Internshala occasionally acknowledges the first press visually before its
  // application modal is ready. Retry the same Apply control once after the
  // page has settled, then keep waiting for a real form instead of guessing.
  if (state.platform === 'internshala' && wait >= 4 && !(state.modalRetryCount > 0)) {
    const retry = await cmd(targetTabId, 'click_apply_btn', { platform: state.platform });
    if (retry?.clicked) {
      await setState({
        tabId: targetTabId,
        waitCount: 0,
        modalRetryCount: 1,
        statusMsg: 'Retrying Internshala Apply now after the page finished loading...'
      });
      scheduleTick(1500);
      return;
    }
  }

  // Internshala can take several seconds to render the final modal after Apply.
  const maxFormWait = state.platform === 'internshala' ? 12 : 5;
  if (wait >= maxFormWait) {
    const status = await cmd(targetTabId, 'check_application_status', { platform: state.platform });
    if (status?.alreadyApplied) return skipJob(state, `${platformLabel(state.platform)} says this job was already applied to`);
    if (status?.submitted) return applyJob(state, status);
    return pauseForManualReview(state, `The ${platformLabel(state.platform)} application form did not open or confirm submission. Check this tab before continuing.`);
  }

  await setState({ waitCount: wait, statusMsg: `⏳ Waiting for application form... (${wait}/${maxFormWait})` });
  scheduleTick(1000);
}

// PHASE: fill – autofill visible form fields
async function doFill(state) {
  const profile = await getProfile();
  if (!profile) return pendingJob(state, [{ label: 'Candidate profile is missing. Add your verified profile before applying.', type: 'profile', options: [] }], 0);
  const { userAnswers = {} } = await chrome.storage.local.get('userAnswers');
  const savedAnswers = userAnswers[state.currentJob?.id] || {};

  const result = await cmd(state.tabId, 'fill_form', { profile, savedAnswers, platform: state.platform });
  console.log('[AP] fill_form result:', result?.fieldsFilled, 'fields, unanswered:', result?.unansweredRequired?.length);

  if (!result || result.error) {
    console.log('[AP] fill error:', result?.error);
    return pauseForManualReview(state, 'Could not read this application form. It is left open for manual review.');
  }
  const unanswered = result.unansweredRequired || [];
  const fillStep = state.fillStep || 0;
  // Stop before advancing whenever a required answer is unknown.
  if (unanswered.length > 0) {
    console.log('[AP] Unanswered required questions — moving to pending');
    return pendingJob(state, unanswered, result.fieldsFilled || 0);
  }

  await setState({
    phase: 'advance',
    fillStep,
    statusMsg: `✍️ Filled ${result.fieldsFilled || 0} field(s) for "${state.currentJob?.title}". Clicking Next/Submit...`,
  });
  scheduleTick(800);
}

// PHASE: advance – click Next / Review / Submit
async function doAdvance(state) {
  const result = await cmd(state.tabId, 'click_next_or_submit', { platform: state.platform });
  console.log('[AP] click_next_or_submit result:', result);

  if (!result || result.error) {
    return pauseForManualReview(state, `Could not inspect the ${platformLabel(state.platform)} application controls. Check this tab before continuing.`);
  }

  // 1. Human verification (CAPTCHA) detected
  if (result.captcha) {
    console.warn('[AP] CAPTCHA detected for job:', state.currentJob?.title);
    const pending = [
      ...(state.pendingJobs || []).filter(job => !(job.status === 'manual_action_required' && (job.id === state.currentJob?.id || job.url === state.currentJob?.url))),
      {
        ...state.currentJob,
        questions: [{ label: 'Human verification (CAPTCHA) detected on Indeed tab', type: 'captcha', options: [] }],
        addedAt: new Date().toISOString(),
        status: 'pending_captcha'
      }
    ];
    updateBadge(pending.length);

    // Keep modal OPEN for the user to solve in their tab!
    await setState({
      running: false,
      phase: 'paused_captcha',
      pendingJobs: pending,
      statusMsg: `⚠️ Action Required: CAPTCHA detected for "${state.currentJob?.title}". Please complete it in your Indeed tab!`,
    });

    try {
      await cmd(state.tabId, 'show_captcha_alert', {
        jobTitle: state.currentJob?.title || 'Indeed Job',
      });
    } catch {}
    return;
  }

  // 2. Submit was clicked; wait for an explicit success signal before advancing.
  if (result.submitClicked) {
    await setState({ phase: 'confirm_submit', waitCount: 0, statusMsg: `Checking submission status for "${state.currentJob?.title}"...` });
    scheduleTick(1500);
    return;
  }

  // 3. Advanced to next step
  if (result.advanced) {
    const fillStep = (state.fillStep || 0) + 1;
    if (fillStep > 10) return pauseForManualReview(state, 'Application has more than 10 steps. Check this Indeed form before continuing.');
    await setState({ phase: 'fill', fillStep, statusMsg: `📄 Form step ${fillStep + 1}...` });
    scheduleTick(1000);
    return;
  }

  // 4. Stuck — never infer a successful application from a missing button.
  const fillStep = state.fillStep || 0;
  if (fillStep === 0) {
    const status = await cmd(state.tabId, 'check_application_status', { platform: state.platform });
    if (status?.submitted) return applyJob(state, status);
    return pauseForManualReview(state, `Could not confirm application status. Review this ${platformLabel(state.platform)} tab; Auto-Pilot has paused here.`);
  }

  // Check for unanswered questions blocking progression
  const inspect = await cmd(state.tabId, 'fill_form', { profile: await getProfile(), savedAnswers: {}, platform: state.platform });
  const unanswered = inspect?.unansweredRequired || [];
  if (unanswered.length > 0) {
    return pendingJob(state, unanswered, inspect?.fieldsFilled || 0);
  }

  return pauseForManualReview(state, `No safe Next or Submit control was detected. Check this ${platformLabel(state.platform)} application; Auto-Pilot has paused here.`);
}

async function pauseForManualReview(state, message) {
  const pendingJobs = state.pendingJobs || [];
  const exists = pendingJobs.some(job => job.status === 'manual_action_required' &&
    (job.id === state.currentJob?.id || job.url === state.currentJob?.url));
  const nextPending = exists ? pendingJobs : [...pendingJobs, {
    ...state.currentJob,
    questions: [{ label: message, type: 'manual_action', options: [] }],
    addedAt: new Date().toISOString(),
    status: 'manual_action_required'
  }];
  updateBadge(nextPending.length);
  await setState({ running: false, phase: 'paused_manual', pendingJobs: nextPending, statusMsg: message });
}

async function confirmSubmit(state) {
  const status = await cmd(state.tabId, 'check_application_status', { platform: state.platform });
  if (status?.submitted) {
    await cmd(state.tabId, 'dismiss_modal');
    return applyJob(state, status);
  }
  const captcha = await cmd(state.tabId, 'detect_captcha');
  if (captcha?.captcha) {
    const pendingJobs = (state.pendingJobs || []).filter(job => !(job.status === 'manual_action_required' && (job.id === state.currentJob?.id || job.url === state.currentJob?.url)));
    if (!pendingJobs.some(job => job.status === 'pending_captcha' && (job.id === state.currentJob?.id || job.url === state.currentJob?.url))) {
      pendingJobs.push({ ...state.currentJob, questions: [{ label: 'Complete the reCAPTCHA verification in the Indeed tab.', type: 'captcha', options: [] }], addedAt: new Date().toISOString(), status: 'pending_captcha' });
    }
    updateBadge(pendingJobs.length);
    await setState({ running: false, phase: 'paused_captcha', pendingJobs, statusMsg: 'Complete the CAPTCHA in the Indeed tab. The application will submit automatically when Indeed enables Submit.' });
    await cmd(state.tabId, 'show_captcha_alert', { jobTitle: state.currentJob?.title || 'Indeed Job' });
    return;
  }
  const wait = (state.waitCount || 0) + 1;
  if (wait < 5) {
    await setState({ waitCount: wait, statusMsg: `Waiting for Indeed to confirm submission (${wait}/5)...` });
    scheduleTick(1500);
    return;
  }
  return pauseForManualReview(state, `${platformLabel(state.platform)} did not confirm submission. Check this application before continuing; Auto-Pilot has paused here.`);
}

async function resumeCurrentJob(state) {
  const platform = state.platform || 'indeed';
  const detail = await cmd(state.tabId, 'get_job_detail', { platform });
  const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const expectedTitle = normalize(state.currentJob?.title);
  const actualTitle = normalize(detail?.title);
  const sameTitle = expectedTitle && actualTitle && (expectedTitle === actualTitle || actualTitle.includes(expectedTitle) || expectedTitle.includes(actualTitle));
  const expectedCompany = normalize(state.currentJob?.company);
  const actualCompany = normalize(detail?.company);
  const sameCompany = !expectedCompany || !actualCompany || expectedCompany === actualCompany || actualCompany.includes(expectedCompany) || expectedCompany.includes(actualCompany);
  const canonicalUrl = value => {
    try { const url = new URL(value); return `${url.origin}${url.pathname}`.replace(/\/$/, '').toLowerCase(); }
    catch { return ''; }
  };
  const sameUrl = !!canonicalUrl(state.currentJob?.url) && canonicalUrl(state.currentJob?.url) === canonicalUrl(detail?.url);
  const expectedId = String(state.currentJob?.id || '');
  const actualId = String(detail?.url || '').match(/[?&](?:jk|vjk)=([^&]+)/i)?.[1] || '';
  const sameJobId = expectedId && !expectedId.startsWith('indeed_') && decodeURIComponent(actualId) === expectedId;

  if ((detail?.loaded && sameTitle && sameCompany) || sameUrl || (platform === 'indeed' && sameJobId)) {
    const applyResult = await cmd(state.tabId, 'click_apply_btn', { platform });
    if (applyResult?.alreadyApplied) {
      return skipJob(state, `${platformLabel(platform)} indicates this job was already applied to`);
    }
    if (applyResult?.clicked) {
      await setState({ phase: 'wait_modal', waitCount: 0, resumeNavigated: false, statusMsg: `Reopened the current application for "${state.currentJob?.title}"...` });
      scheduleTick(1200);
      return;
    }
    return pauseForManualReview(state, applyResult?.reason || 'Could not reopen the current job application.');
  }

  const wait = (state.waitCount || 0) + 1;
  if (wait === 1 && !state.resumeNavigated) {
    let target;
    try { target = new URL(state.currentJob?.url); } catch {}
    const allowedHost = target && ({
      indeed: /(^|\.)indeed\.(com|co\.in)$/i,
      internshala: /(^|\.)internshala\.com$/i,
      linkedin: /(^|\.)linkedin\.com$/i,
      naukri: /(^|\.)naukri\.com$/i,
    })[platform]?.test(target.hostname);
    if (!target || !allowedHost) {
      return pauseForManualReview(state, `The saved ${platformLabel(platform)} job link is unavailable. Open the same job manually before retrying.`);
    }
    await chrome.tabs.update(state.tabId, { url: target.href });
    await setState({ waitCount: wait, resumeNavigated: true, statusMsg: `Returning to "${state.currentJob?.title}" to resume its application...` });
    scheduleTick(1800);
    return;
  }

  if (wait >= 8) {
    return pauseForManualReview(state, `Could not reopen the same ${platformLabel(platform)} job. Check its status manually before starting another application.`);
  }
  await setState({ waitCount: wait, statusMsg: `Waiting for the current ${platformLabel(platform)} job to load (${wait}/8)...` });
  scheduleTick(1000);
}

// ─── Queue helpers ────────────────────────────────────────────────────────────

function buildDoneMsg(s) {
  const a = s.appliedJobs?.length || 0;
  const p = s.pendingJobs?.length || 0;
  const sk = s.skippedJobs?.length || 0;
  return `🏁 Done! Applied: ${a} | Needs info: ${p} | Skipped: ${sk}`;
}

async function applyJob(state, confirmation) {
  if (!confirmation?.submitted || !confirmation?.evidence) {
    return pauseForManualReview(state, `${platformLabel(state.platform)} has not confirmed submission. This job will not be marked applied or advanced.`);
  }
  const pendingJobs = (state.pendingJobs || []).filter(job =>
    !(['pending_captcha', 'manual_action_required'].includes(job.status) && (job.id === state.currentJob?.id || job.url === state.currentJob?.url))
  );
  const applied = [
    ...(state.appliedJobs || []),
    { ...state.currentJob, appliedAt: new Date().toISOString(), status: 'applied' }
  ];
  const queueTabId = await getQueueTabId(state);
  await setState({
    tabId: queueTabId,
    appliedJobs: applied,
    pendingJobs,
    currentJobIndex: (state.currentJobIndex || 0) + 1,
    phase: 'next_job',
    waitCount: 0,
    statusMsg: `✅ Applied to "${state.currentJob?.title}"! (${applied.length} applied)`,
  });
  updateBadge(pendingJobs.length);
  scheduleTick(1200); // Brief pause before opening next job
}

async function skipJob(state, reason) {
  const skipped = [
    ...(state.skippedJobs || []),
    { ...state.currentJob, reason, skippedAt: new Date().toISOString() }
  ];
  const queueTabId = await getQueueTabId(state);
  await setState({
    tabId: queueTabId,
    skippedJobs: skipped,
    currentJobIndex: (state.currentJobIndex || 0) + 1,
    phase: 'next_job',
    waitCount: 0,
    statusMsg: `⏭️ Skipped: "${state.currentJob?.title}" — ${reason}`,
  });
  scheduleTick(800);
}

async function getQueueTabId(state) {
  if (state.jobSearchTabId) return state.jobSearchTabId;
  try {
    const tab = await chrome.tabs.get(state.tabId);
    return tab.openerTabId || state.tabId;
  } catch {
    return state.tabId;
  }
}

async function pendingJob(state, questions, filledCount) {
  // Close the open modal so page is clean
  await cmd(state.tabId, 'dismiss_modal');

  const pending = [
    ...(state.pendingJobs || []),
    {
      ...state.currentJob,
      questions,
      filledCount,
      addedAt: new Date().toISOString(),
      status: 'pending',
    }
  ];
  updateBadge(pending.length);

  await setState({
    pendingJobs: pending,
    currentJobIndex: (state.currentJobIndex || 0) + 1,
    phase: 'next_job',
    waitCount: 0,
    statusMsg: `⏸️ Saved "${state.currentJob?.title}" to Pending (${questions.length} questions needed). Continuing to next job...`,
  });
  scheduleTick(1000);
}

function updateBadge(count) {
  if (count > 0) {
    chrome.action.setBadgeText({ text: String(count) });
    chrome.action.setBadgeBackgroundColor({ color: '#f59e0b' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

// ─── Message handler ──────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // ── START_AUTOPILOT: respond immediately, do work in detached async IIFE ──
  // This prevents the popup's await sendMessage() from hanging when setState()
  // triggers its own broadcasts back to the popup (creates a circular port wait).
  if (msg.type === 'START_AUTOPILOT') {
    const tabId = msg.tabId || sender?.tab?.id;
    if (!tabId) {
      sendResponse({ ok: false, error: 'Could not detect active tab.' });
      return false;
    }
    // Respond IMMEDIATELY so popup never hangs
    sendResponse({ ok: true });
    // Do the actual state work in a detached async context
    ;(async () => {
      try {
        if (!(await getProfile())) {
          await setState({ running: false, phase: 'idle', tabId, statusMsg: 'Add a verified candidate profile in the dashboard before starting Auto-Pilot.' });
          return;
        }
        await setState({
          running: true,
          tabId,
          jobSearchTabId: tabId,
          platform: msg.platform || 'indeed',
          phase: 'scan',
          appliedJobs: [],
          pendingJobs: [],
          skippedJobs: [],
          currentJobIndex: 0,
          jobQueue: [],
          statusMsg: '🚀 Auto-Pilot starting...',
          startedAt: new Date().toISOString(),
        });
        chrome.action.setBadgeText({ text: '' });
        scheduleTick(300);
      } catch (e) {
        console.error('[AP] START_AUTOPILOT async error:', e);
      }
    })();
    return false; // already responded synchronously
  }

  // ── STOP_AUTOPILOT: also respond immediately ──
  if (msg.type === 'STOP_AUTOPILOT') {
    if (_tickTimer) { clearTimeout(_tickTimer); _tickTimer = null; }
    sendResponse({ ok: true });
    setState({ running: false, statusMsg: '🛑 Stopped by user.' }).catch(() => {});
    return false;
  }

  // After the user solves Indeed's CAPTCHA, its enabled Submit control is the
  // signal to resume the same application automatically.
  if (msg.type === 'CAPTCHA_SOLVED') {
    sendResponse({ ok: true });
    ;(async () => {
      const state = await getState();
      if (state.phase !== 'paused_captcha' || !state.currentJob || sender?.tab?.id !== state.tabId) return;
      await setState({
        running: true,
        phase: 'advance',
        waitCount: 0,
        statusMsg: `CAPTCHA completed. Submitting "${state.currentJob.title}"...`,
      });
      scheduleTick(300);
    })().catch(error => console.warn('[AP] CAPTCHA_SOLVED error:', error));
    return false;
  }

  // ── RESUME_AUTOPILOT: Resume after CAPTCHA or paused state ──
  if (msg.type === 'RESUME_AUTOPILOT') {
    const tabId = msg.tabId || sender?.tab?.id;
    sendResponse({ ok: true });
    ;(async () => {
      try {
        const state = await getState();
        let activeTabId = tabId || state.tabId;
        if (state.platform === 'indeed' && state.currentJob) {
          activeTabId = await findIndeedApplicationTab(state, activeTabId);
        }
        await setState({
          running: true,
          tabId: activeTabId,
          statusMsg: `Checking the current ${platformLabel(state.platform)} application. Complete any verification prompt first...`,
        });

        // Try to click submit on the open modal
        const submitRes = await cmd(activeTabId, 'click_next_or_submit', { platform: state.platform });
        if (submitRes?.submitClicked) {
          await setState({ phase: 'confirm_submit', waitCount: 0, statusMsg: 'Checking submission status...' });
          scheduleTick(1500);
        } else if (submitRes?.advanced) {
          await setState({ phase: 'fill', fillStep: (state.fillStep || 0) + 1, statusMsg: 'Verification complete. Reviewing the next application step...' });
          scheduleTick(800);
        } else if (submitRes?.captcha) {
          // Still unsolved!
          await setState({
            running: false,
            phase: 'paused_captcha',
            statusMsg: `CAPTCHA is still active. Complete it in ${platformLabel(state.platform)}; submission will continue automatically.`,
          });
          try {
            await cmd(activeTabId, 'show_captcha_alert', { jobTitle: state.currentJob?.title });
          } catch {}
        } else {
          const status = await cmd(activeTabId, 'check_application_status', { platform: state.platform });
          if (status?.submitted) await applyJob(state, status);
          else {
            const form = await cmd(activeTabId, 'check_modal_open', { platform: state.platform });
            if (form?.open) {
              await pauseForManualReview(state, `The ${platformLabel(state.platform)} application form is still open but no safe submit action was detected. Check the form and retry.`);
            } else {
              await setState({ running: true, phase: 'resume_current_job', tabId: activeTabId, waitCount: 0, resumeNavigated: false, statusMsg: 'Returning to the same job to resume its application...' });
              scheduleTick(300);
            }
          }
        }
      } catch (e) {
        console.error('[AP] RESUME_AUTOPILOT error:', e);
      }
    })();
    return false;
  }

  // ── All other messages: standard async handler ──
  const handle = async () => {
    switch (msg.type) {

      case 'GET_PROFILE':
        return { profile: await getProfile() };

      case 'SAVE_PROFILE': {
        const { profile } = msg;
        if (profile) {
          await chrome.storage.local.set({ userProfile: profile, cachedProfile: profile, profileTs: Date.now() });
        }
        return { ok: true, profile };
      }

      case 'FORCE_REFRESH':
        return { profile: (await fetchProfile(3000)) || (await getProfile()) };

      case 'GET_STATE':
        return { state: await getState() };

      case 'SAVE_ANSWERS': {
        const { jobId, answers, tabId } = msg;
        const { userAnswers = {} } = await chrome.storage.local.get('userAnswers');
        userAnswers[jobId] = answers;
        await chrome.storage.local.set({ userAnswers });

        const state = await getState();
        const retryJob = (state.pendingJobs || []).find(j => j.id === jobId);
        const pending = (state.pendingJobs || []).filter(j => j.id !== jobId);
        updateBadge(pending.length);

        if (retryJob) {
          const queue = [retryJob];
          await setState({
            running: true,
            tabId: tabId || state.tabId,
            phase: 'scan',
            pendingJobs: pending,
            appliedJobs: state.appliedJobs || [],
            skippedJobs: state.skippedJobs || [],
            currentJobIndex: 0,
            jobQueue: queue,
            statusMsg: `🔄 Retrying "${retryJob.title}" with your answers...`,
          });
          scheduleTick(400);
        }
        return { ok: true };
      }

      case 'OPEN_DASHBOARD': {
        const url = chrome.runtime.getURL('dashboard.html');
        const tabs = await chrome.tabs.query({ url: `${url}*` });
        if (tabs.length > 0) {
          await chrome.tabs.update(tabs[0].id, { active: true });
        } else {
          await chrome.tabs.create({ url });
        }
        return { ok: true };
      }

      case 'PING':
        return { pong: true };
    }
    return {};
  };

  handle()
    .then(r => { try { sendResponse(r); } catch {} })
    .catch(e => { try { sendResponse({ error: String(e) }); } catch {} });
  return true;
});

// Remove the legacy demo profile on install or extension update.
chrome.runtime.onInstalled.addListener(async () => {
  const { userProfile, cachedProfile } = await chrome.storage.local.get(['userProfile', 'cachedProfile']);
  if (userProfile?.email === 'kartik.dev@example.com') await chrome.storage.local.remove('userProfile');
  if (cachedProfile?.email === 'kartik.dev@example.com') await chrome.storage.local.remove('cachedProfile');
  fetchProfile(2000);
});

chrome.runtime.onStartup.addListener(() => {
  fetchProfile(2000);
});
