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

// ─── Default Profile (instant fallback if backend is offline) ────────────────
const DEFAULT_PROFILE = {
  full_name: "Kartik Sharma",
  email: "kartik.dev@example.com",
  phone: "+91 98765 43210",
  current_location: "Bengaluru, India",
  linkedin_url: "https://linkedin.com/in/kartik-sharma-dev",
  github_url: "https://github.com/kartik-sharma",
  portfolio_url: "https://kartiksharma.dev",
  employment_status: "Actively looking",
  notice_period_days: 15,
  joining_availability: "Immediate / 15 days",
  years_of_experience: 3,
  skills: [
    { name: "React.js" },
    { name: "Node.js" },
    { name: "TypeScript" },
    { name: "Python" },
    { name: "PostgreSQL" },
    { name: "Docker" }
  ],
  experiences: [
    {
      company_name: "Tech Solutions",
      title: "Full Stack Developer",
      start_date: "2022-01-01",
      is_current: true,
      description: "Building scalable web applications, REST APIs, and responsive user interfaces."
    }
  ],
  educations: [
    {
      institution: "State University",
      degree: "B.Tech",
      field_of_study: "Computer Science and Engineering",
      graduation_year: 2022
    }
  ]
};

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
    if (userProfile && userProfile.full_name) return userProfile;
    // 2. Cached API profile
    if (cachedProfile && cachedProfile.full_name) return cachedProfile;
  } catch {}
  // 3. Instant default profile (never blocks or hangs)
  return DEFAULT_PROFILE;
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
    // If the tab was open before the extension was reloaded, content script isn't there yet.
    // Dynamically inject content.js and retry the command.
    if (String(e.message || e).includes('Receiving end does not exist')) {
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
    }
  }, delayMs);
}

// Watchdog alarm (1 min) restarts loop if SW went to sleep mid-run
chrome.alarms.create('ap_watchdog', { periodInMinutes: 1 });
chrome.alarms.create('profile_refresh', { periodInMinutes: 5 });

chrome.alarms.onAlarm.addListener(async ({ name }) => {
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
});

// ─── State machine ────────────────────────────────────────────────────────────

async function tick() {
  const state = await getState();
  if (!state.running) return;

  // Validate tab existence
  try {
    await chrome.tabs.get(state.tabId);
  } catch {
    await setState({ running: false, statusMsg: '❌ Target tab was closed. Open a job search page to restart.' });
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

// PHASE: scan – list job cards on page
async function doScan(state) {
  await setState({ statusMsg: '🔍 Scanning for job listings...' });

  let result = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    result = await cmd(state.tabId, 'scan_jobs', { platform: state.platform });
    if (result && !result.error && result.jobs && result.jobs.length > 0) {
      break;
    }
    if (attempt < 3) {
      await setState({ statusMsg: `🔍 Scanning for job listings (attempt ${attempt}/3)...` });
      await new Promise(r => setTimeout(r, 900));
    }
  }

  if (!result || result.error || !result.jobs?.length) {
    await setState({
      running: false,
      statusMsg: `❌ No job cards detected on page. Ensure you are on a search results page (e.g. indeed.com/jobs?q=developer).`
    });
    return;
  }

  await setState({
    phase: 'next_job',
    jobQueue: result.jobs,
    currentJobIndex: 0,
    appliedJobs: state.appliedJobs || [],
    pendingJobs: state.pendingJobs || [],
    skippedJobs: state.skippedJobs || [],
    statusMsg: `Found ${result.jobs.length} jobs. Starting sequence...`,
  });
  scheduleTick(400); // Quick transition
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
  await setState({
    phase: 'wait_detail',
    currentJob: job,
    waitCount: 0,
    fillStep: 0,
    statusMsg: `📋 [${currentJobIndex + 1}/${jobQueue.length}] Opening: ${job.title} @ ${job.company || ''}`,
  });

  await cmd(state.tabId, 'click_job_card', { index: currentJobIndex, jobId: job.id, platform: state.platform });
  scheduleTick(1200); // Allow pane to start rendering
}

// PHASE: wait_detail – verify job detail loaded
async function doWaitDetail(state) {
  const wait = (state.waitCount || 0) + 1;
  const detail = await cmd(state.tabId, 'get_job_detail', { platform: state.platform });

  if (detail && !detail.error && detail.loaded) {
    await setState({
      currentJob: { ...state.currentJob, ...detail },
      phase: 'apply',
      waitCount: 0,
      statusMsg: `🔍 Details loaded for "${state.currentJob?.title}". Looking for apply button...`
    });
    scheduleTick(600);
    return;
  }

  if (wait >= 4) {
    // Timed out waiting for detail — proceed to try apply anyway
    await setState({ phase: 'apply', waitCount: 0 });
    scheduleTick(600);
    return;
  }

  await setState({ waitCount: wait, statusMsg: `⏳ Loading job details... (${wait}/4)` });
  scheduleTick(1000);
}

// PHASE: apply – click Apply / Easy Apply
async function doApply(state) {
  const result = await cmd(state.tabId, 'click_apply_btn', { platform: state.platform });

  if (!result || result.error) {
    return skipJob(state, 'Could not interact with Apply button');
  }
  if (result.alreadyApplied) {
    return skipJob(state, 'Already applied to this job');
  }
  if (!result.clicked) {
    return skipJob(state, result.reason || 'No Apply button found');
  }
  if (result.external) {
    return skipJob(state, 'External company website — skipped');
  }

  await setState({
    phase: 'wait_modal',
    waitCount: 0,
    statusMsg: `🖊️ Clicked Apply for "${state.currentJob?.title}"... waiting for form`
  });
  scheduleTick(1200);
}

// PHASE: wait_modal – wait for modal/form to open
async function doWaitModal(state) {
  const wait = (state.waitCount || 0) + 1;
  const result = await cmd(state.tabId, 'check_modal_open', { platform: state.platform });

  if (result?.open) {
    await setState({ phase: 'fill', waitCount: 0, fillStep: 0 });
    scheduleTick(500);
    return;
  }

  if (wait >= 3) {
    // Might have submitted via 1-click or form is embedded
    return applyJob(state);
  }

  await setState({ waitCount: wait, statusMsg: `⏳ Waiting for application form... (${wait}/3)` });
  scheduleTick(1000);
}

// PHASE: fill – autofill visible fields
async function doFill(state) {
  const profile = await getProfile();
  const { userAnswers = {} } = await chrome.storage.local.get('userAnswers');
  const savedAnswers = userAnswers[state.currentJob?.id] || {};

  const result = await cmd(state.tabId, 'fill_form', { profile, savedAnswers, platform: state.platform });

  if (!result || result.error) {
    return skipJob(state, 'Could not interact with form');
  }
  if (result.submitted) {
    return applyJob(state);
  }

  const unanswered = result.unansweredRequired || [];
  // If there are unanswered required questions that profile cannot answer:
  if (unanswered.length > 0 && (state.fillStep || 0) >= 1) {
    return pendingJob(state, unanswered, result.fieldsFilled || 0);
  }

  await setState({
    phase: 'advance',
    statusMsg: `✍️ Filled ${result.fieldsFilled || 0} fields for "${state.currentJob?.title}". Submitting / Continuing...`,
  });
  scheduleTick(700);
}

// PHASE: advance – click Next / Review / Submit
async function doAdvance(state) {
  const result = await cmd(state.tabId, 'click_next_or_submit', { platform: state.platform });

  if (!result || result.error) {
    return skipJob(state, 'Could not advance form');
  }

  if (result.submitted) {
    await cmd(state.tabId, 'dismiss_modal');
    return applyJob(state);
  }

  if (result.advanced) {
    const fillStep = (state.fillStep || 0) + 1;
    if (fillStep > 8) return skipJob(state, 'Too many form steps (8+)');
    await setState({ phase: 'fill', fillStep, statusMsg: `📄 Step ${fillStep + 1} of application form...` });
    scheduleTick(900);
    return;
  }

  // If stuck on first step with no advance/submit button, check for unanswered questions
  const inspect = await cmd(state.tabId, 'fill_form', { profile: await getProfile(), savedAnswers: {}, platform: state.platform });
  const unanswered = inspect?.unansweredRequired || [];
  if (unanswered.length > 0) {
    return pendingJob(state, unanswered, inspect?.fieldsFilled || 0);
  }

  // 1-click apply fallback
  if ((state.fillStep || 0) === 0) return applyJob(state);
  return skipJob(state, 'Could not submit or advance past current form step');
}

// ─── Queue helpers ────────────────────────────────────────────────────────────

function buildDoneMsg(s) {
  const a = s.appliedJobs?.length || 0;
  const p = s.pendingJobs?.length || 0;
  const sk = s.skippedJobs?.length || 0;
  return `🏁 Done! Applied: ${a} | Needs info: ${p} | Skipped: ${sk}`;
}

async function applyJob(state) {
  const applied = [
    ...(state.appliedJobs || []),
    { ...state.currentJob, appliedAt: new Date().toISOString(), status: 'applied' }
  ];
  await setState({
    appliedJobs: applied,
    currentJobIndex: (state.currentJobIndex || 0) + 1,
    phase: 'next_job',
    waitCount: 0,
    statusMsg: `✅ Applied to "${state.currentJob?.title}"! (${applied.length} applied)`,
  });
  scheduleTick(1200); // Brief pause before opening next job
}

async function skipJob(state, reason) {
  const skipped = [
    ...(state.skippedJobs || []),
    { ...state.currentJob, reason, skippedAt: new Date().toISOString() }
  ];
  await setState({
    skippedJobs: skipped,
    currentJobIndex: (state.currentJobIndex || 0) + 1,
    phase: 'next_job',
    waitCount: 0,
    statusMsg: `⏭️ Skipped: "${state.currentJob?.title}" — ${reason}`,
  });
  scheduleTick(800);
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
        await setState({
          running: true,
          tabId,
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

  handle().then(r => sendResponse(r)).catch(e => sendResponse({ error: String(e) }));
  return true;
});

// Seed default profile immediately on installation
chrome.runtime.onInstalled.addListener(async () => {
  const { userProfile } = await chrome.storage.local.get('userProfile');
  if (!userProfile) {
    await chrome.storage.local.set({ userProfile: DEFAULT_PROFILE, cachedProfile: DEFAULT_PROFILE, profileTs: Date.now() });
  }
  fetchProfile(2000);
});

chrome.runtime.onStartup.addListener(() => {
  fetchProfile(2000);
});
