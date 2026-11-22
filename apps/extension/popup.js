/**
 * Job Agent Companion — Popup Controller v2
 * Now just a launcher. All heavy work is in background.js
 */

const API_BASE = 'http://localhost:8000/api/v1';

async function getProfile() {
  const resp = await chrome.runtime.sendMessage({ type: 'GET_PROFILE' });
  return resp?.profile || null;
}

async function getState() {
  const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
  return resp?.state || null;
}

async function init() {
  // Check API health (short 1s timeout so popup opens instantly)
  try {
    const r = await fetch('http://localhost:8000/health/live', { signal: AbortSignal.timeout(1000) });
    if (r.ok) {
      document.getElementById('statusDot').className  = 'dot connected';
      document.getElementById('statusText').textContent = 'API Connected';
    } else throw new Error();
  } catch {
    document.getElementById('statusText').textContent = 'Local Mode';
  }

  // Show profile name
  const profile = await getProfile();
  if (profile?.full_name) {
    document.getElementById('profileName').textContent = profile.full_name;
    document.getElementById('profileEmail').textContent = profile.email || '';
  }

  // Show current state
  const state = await getState();
  renderState(state);

  // Detect active tab platform
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    const url = tab.url || '';
    let plat = 'Unknown Page';
    if (url.includes('linkedin.com'))   plat = 'LinkedIn Jobs';
    else if (url.includes('naukri.com')) plat = 'Naukri';
    else if (url.includes('indeed.'))   plat = 'Indeed';
    else if (url.includes('internshala.com')) plat = 'Internshala';
    else if (url.includes('greenhouse.io')) plat = 'Greenhouse ATS';
    else if (url.includes('lever.co')) plat = 'Lever ATS';
    document.getElementById('activePlatform').textContent = plat;
  }
}

function renderState(state) {
  if (!state) return;
  const statusEl  = document.getElementById('apStatus');
  const startBtn  = document.getElementById('btnStart');
  const stopBtn   = document.getElementById('btnStop');
  const applied   = state.appliedJobs?.length  || 0;
  const pending   = state.pendingJobs?.length  || 0;
  const skipped   = state.skippedJobs?.length  || 0;

  if (state.running) {
    statusEl.textContent = state.statusMsg || 'Running...';
    statusEl.style.color = '#10b981';
    startBtn.style.display = 'none';
    stopBtn.style.display  = '';
  } else {
    statusEl.textContent = state.statusMsg || 'Idle — go to a jobs search page and start.';
    statusEl.style.color = '';
    startBtn.style.display = '';
    stopBtn.style.display  = 'none';
  }

  document.getElementById('statApplied').textContent  = applied;
  document.getElementById('statPending').textContent  = pending;
  document.getElementById('statSkipped').textContent  = skipped;

  if (pending > 0) {
    document.getElementById('pendingAlert').style.display = '';
    document.getElementById('pendingCount').textContent = pending;
  }
}

// ── Buttons ───────────────────────────────────────────────────────────────────

document.getElementById('btnStart').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  const url = tab.url || '';
  const jobSites = ['indeed.', 'linkedin.com', 'naukri.com', 'internshala.com', 'greenhouse.io', 'lever.co'];
  if (!jobSites.some(s => url.includes(s))) {
    document.getElementById('apStatus').textContent = '⚠️ Navigate to a job search page first!';
    document.getElementById('apStatus').style.color = '#f59e0b';
    return;
  }

  let platform = 'generic';
  if (url.includes('linkedin.com'))   platform = 'linkedin';
  else if (url.includes('naukri.com')) platform = 'naukri';
  else if (url.includes('indeed.'))   platform = 'indeed';
  else if (url.includes('internshala.com')) platform = 'internshala';

  const btn = document.getElementById('btnStart');
  btn.disabled = true;
  btn.textContent = '⏳ Starting...';

  const result = await chrome.runtime.sendMessage({ type: 'START_AUTOPILOT', tabId: tab.id, platform });

  btn.disabled = false;
  btn.textContent = '🚀 Start Auto-Pilot';

  if (result?.error) {
    document.getElementById('apStatus').textContent = '❌ ' + result.error;
    document.getElementById('apStatus').style.color = '#ef4444';
  } else {
    renderState(await getState());
  }
});

document.getElementById('btnStop').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'STOP_AUTOPILOT' });
  renderState(await getState());
});

document.getElementById('btnDashboard').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
  window.close();
});

document.getElementById('btnAutofill').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const profile = await getProfile();
  const btn = document.getElementById('btnAutofill');
  btn.textContent = '⏳ Filling...';
  const result = await chrome.tabs.sendMessage(tab.id, { action: 'autofill', profile });
  btn.textContent = result?.fieldsFilled > 0 ? `✓ ${result.fieldsFilled} fields` : '🪄 Autofill';
  setTimeout(() => { btn.textContent = '🪄 Autofill'; }, 2500);
});

// Live refresh every 2s while popup is open
setInterval(async () => {
  const state = await getState();
  renderState(state);
}, 2000);

init();
