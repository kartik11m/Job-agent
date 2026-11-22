/**
 * Job Agent — Background Service Worker (MV3)
 * 
 * ARCHITECTURE: This is the ORCHESTRATOR.
 * - Runs state machine via setTimeout chain (stays alive while running)
 * - chrome.alarms used only as 1-min watchdog to restart if SW goes to sleep
 * - Content script does ONLY single atomic DOM actions and returns immediately
 * - Tab switching / minimizing has ZERO effect on this loop
 */

const API_BASE = 'http://localhost:8000/api/v1';
const STATE_KEY = 'apState';

// ─── Profile helpers ──────────────────────────────────────────────────────────

async function fetchProfile() {
  try {
    const res = await fetch(`${API_BASE}/profile`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = await res.json();
    await chrome.storage.local.set({ cachedProfile: data, profileTs: Date.now() });
    return data;
  } catch { return null; }
}

async function getProfile() {
  const { cachedProfile, profileTs } = await chrome.storage.local.get(['cachedProfile', 'profileTs']);
  if (cachedProfile && (Date.now() - (profileTs || 0)) < 5 * 60 * 1000) return cachedProfile;
  return fetchProfile();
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
  chrome.runtime.sendMessage({ type: 'AP_STATE', state: next }).catch(() => {});
  return next;
}

// ─── Send command to content script ──────────────────────────────────────────

async function cmd(tabId, action, payload = {}) {
  try {
    return await chrome.tabs.sendMessage(tabId, { action, ...payload });
  } catch (e) {
    return { error: String(e.message || e) };
  }
}

// ─── Main loop (setTimeout chain, keeps SW alive while running) ──────────────

let _tickTimer = null;

function scheduleTick(delayMs = 3500) {
  if (_tickTimer) clearTimeout(_tickTimer);
  _tickTimer = setTimeout(async () => {
    _tickTimer = null;
    try { await tick(); } catch (e) { console.error('[AP] tick error:', e); }
    const state = await getState();
    if (state.running) scheduleTick(3500);
  }, delayMs);
}

// Watchdog alarm (1 min) restarts loop if SW went to sleep mid-run
chrome.alarms.create('ap_watchdog', { periodInMinutes: 1 });
chrome.alarms.create('profile_refresh', { periodInMinutes: 5 });

chrome.alarms.onAlarm.addListener(async ({ name }) => {
  if (name === 'ap_watchdog') {
    const state = await getState();
    if (state.running && !_tickTimer) {
      console.log('[AP] Watchdog restarting loop');
      scheduleTick(100);
    }
  }
  if (name === 'profile_refresh') fetchProfile();
});

// ─── State machine ────────────────────────────────────────────────────────────

async function tick() {
  const state = await getState();
  if (!state.running) return;

  try { await chrome.tabs.get(state.tabId); }
  catch {
    await setState({ running: false, statusMsg: '❌ Tab was closed. Open Indeed/LinkedIn and restart.' });
    return;
  }

  switch (state.phase) {
    case 'scan':        return doScan(state);
    case 'next_job':    return doNextJob(state);
    case 'wait_detail': return doWaitDetail(state);
    case 'apply':       return doApply(state);
    case 'wait_modal':  return doWaitModal(state);
    case 'fill':        return doFill(state);
    case 'advance':     return doAdvance(state);
    case 'done':
      await setState({ running: false, phase: 'idle', statusMsg: buildDoneMsg(state) });
      updateBadge(state.pendingJobs?.length || 0);
      return;
    default:
      await setState({ running: false });
  }
}

async function doScan(state) {
  await setState({ statusMsg: '🔍 Scanning for job listings on page...' });
  const result = await cmd(state.tabId, 'scan_jobs', { platform: state.platform });

  if (!result || result.error || !result.jobs?.length) {
    await setState({
      running: false,
      statusMsg: `❌ No jobs found. Make sure you are on a job search results page (e.g. indeed.com/jobs?q=developer).`
    });
    return;
  }

  await setState({
    phase: 'next_job',
    jobQueue: result.jobs,
    currentJobIndex: 0,
    appliedJobs: [],
    pendingJobs: [],
    skippedJobs: [],
    statusMsg: `Found ${result.jobs.length} jobs. Starting Auto-Pilot...`,
  });
}

async function doNextJob(state) {
  const { jobQueue = [], currentJobIndex = 0 } = state;
  if (currentJobIndex >= jobQueue.length) {
    await setState({ phase: 'done' });
    return;
  }
  const job = jobQueue[currentJobIndex];
  await setState({
    phase: 'wait_detail',
    currentJob: job,
    waitCount: 0,
    fillStep: 0,
    statusMsg: `📋 Opening ${currentJobIndex + 1}/${jobQueue.length}: ${job.title} @ ${job.company || ''}`,
  });
  await cmd(state.tabId, 'click_job_card', { index: currentJobIndex, jobId: job.id, platform: state.platform });
}

async function doWaitDetail(state) {
  const wait = (state.waitCount || 0) + 1;
  if (wait > 5) return skipJob(state, 'Detail panel did not load in time');

  const detail = await cmd(state.tabId, 'get_job_detail', { platform: state.platform });
  if (!detail || detail.error || !detail.loaded) {
    await setState({ waitCount: wait, statusMsg: `⏳ Waiting for job detail... (${wait}/5)` });
    return;
  }
  await setState({ currentJob: { ...state.currentJob, ...detail }, phase: 'apply', waitCount: 0 });
}

async function doApply(state) {
  const result = await cmd(state.tabId, 'click_apply_btn', { platform: state.platform });

  if (!result || result.error)       return skipJob(state, 'Could not interact with Apply button');
  if (result.alreadyApplied)         return skipJob(state, 'Already applied to this job');
  if (!result.clicked)               return skipJob(state, result.reason || 'No Apply button found');
  if (result.external)               return skipJob(state, 'External company ATS — skipped');

  await setState({ phase: 'wait_modal', waitCount: 0, statusMsg: `🖊️ Clicked Apply for "${state.currentJob?.title}"... waiting for form` });
}

async function doWaitModal(state) {
  const wait = (state.waitCount || 0) + 1;
  if (wait > 4) return applyJob(state); // Assume 1-click apply succeeded

  const result = await cmd(state.tabId, 'check_modal_open', { platform: state.platform });
  if (result?.open) {
    await setState({ phase: 'fill', waitCount: 0 });
  } else {
    await setState({ waitCount: wait, statusMsg: `⏳ Waiting for form... (${wait}/4)` });
  }
}

async function doFill(state) {
  const profile = await getProfile();
  const { userAnswers = {} } = await chrome.storage.local.get('userAnswers');
  const savedAnswers = userAnswers[state.currentJob?.id] || {};

  const result = await cmd(state.tabId, 'fill_form', { profile, savedAnswers, platform: state.platform });

  if (!result || result.error) return skipJob(state, 'Could not interact with form');
  if (result.submitted)         return applyJob(state);

  const unanswered = result.unansweredRequired || [];
  if (unanswered.length > 0 && (state.fillStep || 0) >= 1) {
    return pendingJob(state, unanswered, result.fieldsFilled || 0);
  }

  await setState({
    phase: 'advance',
    statusMsg: `✍️ Filled ${result.fieldsFilled || 0} fields for "${state.currentJob?.title}"`,
  });
}

async function doAdvance(state) {
  const result = await cmd(state.tabId, 'click_next_or_submit', { platform: state.platform });

  if (!result || result.error) return skipJob(state, 'Could not advance form');

  if (result.submitted) {
    await new Promise(r => setTimeout(r, 1200));
    await cmd(state.tabId, 'dismiss_modal');
    return applyJob(state);
  }

  if (result.advanced) {
    const fillStep = (state.fillStep || 0) + 1;
    if (fillStep > 10) return skipJob(state, 'Too many form steps');
    await setState({ phase: 'fill', fillStep, statusMsg: `📄 Form step ${fillStep}...` });
    return;
  }

  if ((state.fillStep || 0) === 0) return applyJob(state); // Likely 1-click
  return pendingJob(state, [{ label: 'Manual review required', type: 'text' }], 0);
}

// ─── Queue helpers ────────────────────────────────────────────────────────────

function buildDoneMsg(s) {
  return `🏁 Done! Applied: ${s.appliedJobs?.length || 0} | Needs info: ${s.pendingJobs?.length || 0} | Skipped: ${s.skippedJobs?.length || 0}`;
}

async function applyJob(state) {
  const applied = [...(state.appliedJobs || []), { ...state.currentJob, appliedAt: new Date().toISOString(), status: 'applied' }];
  await setState({
    appliedJobs: applied,
    currentJobIndex: (state.currentJobIndex || 0) + 1,
    phase: 'next_job', waitCount: 0,
    statusMsg: `✅ Applied to "${state.currentJob?.title}"! (${applied.length} total)`,
  });
}

async function skipJob(state, reason) {
  const skipped = [...(state.skippedJobs || []), { ...state.currentJob, reason, skippedAt: new Date().toISOString() }];
  await setState({
    skippedJobs: skipped,
    currentJobIndex: (state.currentJobIndex || 0) + 1,
    phase: 'next_job', waitCount: 0,
    statusMsg: `⏭️ Skipped: "${state.currentJob?.title}" — ${reason}`,
  });
}

async function pendingJob(state, questions, filledCount) {
  await cmd(state.tabId, 'dismiss_modal');
  const pending = [...(state.pendingJobs || []), {
    ...state.currentJob, questions, filledCount,
    addedAt: new Date().toISOString(), status: 'pending',
  }];
  updateBadge(pending.length);
  await setState({
    pendingJobs: pending,
    currentJobIndex: (state.currentJobIndex || 0) + 1,
    phase: 'next_job', waitCount: 0,
    statusMsg: `⏸️ Saved "${state.currentJob?.title}" to Pending — needs ${questions.length} answer(s). Open dashboard to respond.`,
  });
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

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handle = async () => {
    switch (msg.type) {

      case 'GET_PROFILE':
        return { profile: await getProfile() };

      case 'FORCE_REFRESH':
        return { profile: await fetchProfile() };

      case 'GET_STATE':
        return { state: await getState() };

      case 'START_AUTOPILOT': {
        const { tabId, platform } = msg;
        const profile = await getProfile();
        if (!profile) return { ok: false, error: 'No profile. Fill it at localhost:3000/onboarding first.' };
        await setState({
          running: true, tabId, platform, phase: 'scan',
          appliedJobs: [], pendingJobs: [], skippedJobs: [],
          currentJobIndex: 0, jobQueue: [],
          statusMsg: '🚀 Auto-Pilot starting...',
          startedAt: new Date().toISOString(),
        });
        chrome.action.setBadgeText({ text: '' });
        scheduleTick(500);
        return { ok: true };
      }

      case 'STOP_AUTOPILOT':
        if (_tickTimer) { clearTimeout(_tickTimer); _tickTimer = null; }
        await setState({ running: false, statusMsg: '🛑 Stopped by user.' });
        return { ok: true };

      case 'SAVE_ANSWERS': {
        const { jobId, answers, tabId, platform } = msg;
        const { userAnswers = {} } = await chrome.storage.local.get('userAnswers');
        userAnswers[jobId] = answers;
        await chrome.storage.local.set({ userAnswers });

        // Move job from pending back to queue for retry
        const state = await getState();
        const retryJob = (state.pendingJobs || []).find(j => j.id === jobId);
        const pending = (state.pendingJobs || []).filter(j => j.id !== jobId);
        updateBadge(pending.length);

        if (retryJob && tabId) {
          await setState({
            running: true, tabId, platform: platform || state.platform,
            phase: 'scan',
            pendingJobs: pending,
            appliedJobs: state.appliedJobs || [],
            skippedJobs: state.skippedJobs || [],
            currentJobIndex: 0,
            jobQueue: [retryJob],
            statusMsg: `🔄 Retrying "${retryJob.title}" with your answers...`,
          });
          scheduleTick(500);
        }
        return { ok: true };
      }

      case 'OPEN_DASHBOARD': {
        const url = chrome.runtime.getURL('dashboard.html');
        const tabs = await chrome.tabs.query({ url: `${url}*` });
        if (tabs.length > 0) await chrome.tabs.update(tabs[0].id, { active: true });
        else await chrome.tabs.create({ url });
        return { ok: true };
      }

      case 'PING':
        return { pong: true };
    }
    return {};
  };

  handle().then(r => sendResponse(r)).catch(e => sendResponse({ error: String(e) }));
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    const url = tab.url;
    let p = null;
    if (url.includes('greenhouse.io'))   p = 'greenhouse';
    else if (url.includes('lever.co'))   p = 'lever';
    else if (url.includes('linkedin.com')) p = 'linkedin';
    else if (url.includes('naukri.com')) p = 'naukri';
    else if (url.includes('indeed.'))    p = 'indeed';
    else if (url.includes('internshala.com')) p = 'internshala';
    else if (url.includes('myworkdayjobs.com')) p = 'workday';
    if (p) chrome.storage.local.set({ activePlatform: p, activeTabId: tabId });
  }
});

chrome.runtime.onInstalled.addListener(() => fetchProfile());
chrome.runtime.onStartup.addListener(() => fetchProfile());
