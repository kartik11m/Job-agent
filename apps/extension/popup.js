/**
 * Job Agent Companion — Popup Controller v2.2
 * Instant 0ms load, non-blocking UI, resilient tab detection
 */

const DEFAULT_PROFILE = {
  full_name: "Kartik Sharma",
  email: "kartik.dev@example.com"
};

async function getProfile() {
  try {
    const { userProfile, cachedProfile } = await chrome.storage.local.get(['userProfile', 'cachedProfile']);
    if (userProfile?.full_name) return userProfile;
    if (cachedProfile?.full_name) return cachedProfile;
  } catch {}
  return DEFAULT_PROFILE;
}

async function getState() {
  try {
    const { apState } = await chrome.storage.local.get('apState');
    if (apState) return apState;
    const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    return resp?.state || { running: false, phase: 'idle' };
  } catch {
    return { running: false, phase: 'idle' };
  }
}

function renderState(state) {
  if (!state) return;
  const statusEl = document.getElementById('apStatus');
  const startBtn = document.getElementById('btnStart');
  const stopBtn  = document.getElementById('btnStop');
  const applied  = state.appliedJobs?.length  || 0;
  const pending  = state.pendingJobs?.length  || 0;
  const skipped  = state.skippedJobs?.length  || 0;

  if (state.running) {
    if (statusEl) {
      statusEl.textContent = state.statusMsg || 'Auto-Pilot is actively running...';
      statusEl.style.color = '#10b981';
    }
    if (startBtn) startBtn.style.display = 'none';
    if (stopBtn)  stopBtn.style.display  = '';
  } else {
    if (statusEl) {
      statusEl.textContent = state.statusMsg || 'Idle — open a job search page and start.';
      statusEl.style.color = '';
    }
    if (startBtn) {
      startBtn.style.display = '';
      startBtn.disabled = false;
      startBtn.textContent = '🚀 Start Auto-Pilot on This Page';
    }
    if (stopBtn) stopBtn.style.display = 'none';
  }

  const statA = document.getElementById('statApplied');
  const statP = document.getElementById('statPending');
  const statS = document.getElementById('statSkipped');
  if (statA) statA.textContent = applied;
  if (statP) statP.textContent = pending;
  if (statS) statS.textContent = skipped;

  const alertBox = document.getElementById('pendingAlert');
  const alertCnt = document.getElementById('pendingCount');
  if (alertBox && alertCnt) {
    if (pending > 0) {
      alertBox.style.display = '';
      alertCnt.textContent = pending;
    } else {
      alertBox.style.display = 'none';
    }
  }
}

async function detectActiveTab() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    const platEl = document.getElementById('activePlatform');
    if (!platEl) return tab;

    if (!tab || !tab.url) {
      platEl.textContent = 'Chrome Tab';
      return tab;
    }

    const url = tab.url.toLowerCase();
    let plat = 'Web Page';
    if (url.includes('indeed.'))           plat = 'Indeed Jobs';
    else if (url.includes('linkedin.com')) plat = 'LinkedIn Jobs';
    else if (url.includes('naukri.com'))   plat = 'Naukri Jobs';
    else if (url.includes('internshala.')) plat = 'Internshala';
    else if (url.includes('greenhouse.io')) plat = 'Greenhouse ATS';
    else if (url.includes('lever.co'))     plat = 'Lever ATS';
    else if (url.startsWith('chrome://'))  plat = 'Chrome Settings';

    platEl.textContent = plat;
    return tab;
  } catch (e) {
    console.error('detectActiveTab error:', e);
    const platEl = document.getElementById('activePlatform');
    if (platEl) platEl.textContent = 'Active Tab';
    return null;
  }
}

async function checkApiHealth() {
  try {
    const r = await fetch('http://localhost:8000/health/live', { signal: AbortSignal.timeout(600) });
    const dot = document.getElementById('statusDot');
    const txt = document.getElementById('statusText');
    if (r.ok) {
      if (dot) dot.className = 'dot connected';
      if (txt) txt.textContent = 'API Connected';
    } else {
      if (txt) txt.textContent = 'Local Standalone';
    }
  } catch {
    const txt = document.getElementById('statusText');
    if (txt) txt.textContent = 'Local Standalone';
  }
}

async function init() {
  // 1. Detect active tab immediately
  await detectActiveTab();

  // 2. Load profile from storage (instant 0ms)
  const profile = await getProfile();
  const nameEl  = document.getElementById('profileName');
  const emailEl = document.getElementById('profileEmail');
  if (nameEl)  nameEl.textContent  = profile?.full_name || 'Kartik Sharma';
  if (emailEl) emailEl.textContent = profile?.email || 'kartik.dev@example.com';

  // 3. Load state immediately
  const state = await getState();
  renderState(state);

  // 4. Ping API non-blocking in background
  checkApiHealth();
}

// ── Buttons ───────────────────────────────────────────────────────────────────

document.getElementById('btnStart')?.addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || !tab.id) return;

  const url = (tab.url || '').toLowerCase();
  const jobSites = ['indeed.', 'linkedin.com', 'naukri.com', 'internshala.com', 'greenhouse.io', 'lever.co'];
  const isJob = jobSites.some(s => url.includes(s));

  if (!isJob) {
    const statusEl = document.getElementById('apStatus');
    if (statusEl) {
      statusEl.textContent = '⚠️ Open an Indeed or LinkedIn jobs page first!';
      statusEl.style.color = '#f59e0b';
    }
    return;
  }

  let platform = 'indeed';
  if (url.includes('linkedin.com'))      platform = 'linkedin';
  else if (url.includes('naukri.com'))   platform = 'naukri';
  else if (url.includes('internshala.')) platform = 'internshala';

  const btn = document.getElementById('btnStart');
  const stopBtn = document.getElementById('btnStop');
  const statusEl = document.getElementById('apStatus');

  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Starting...';
  }

  try {
    const result = await chrome.runtime.sendMessage({
      type: 'START_AUTOPILOT',
      tabId: tab.id,
      platform,
    });

    if (result?.error) {
      if (statusEl) {
        statusEl.textContent = '❌ ' + result.error;
        statusEl.style.color = '#ef4444';
      }
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🚀 Start Auto-Pilot on This Page';
      }
    } else {
      // Switched to running state
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🚀 Start Auto-Pilot on This Page';
        btn.style.display = 'none';
      }
      if (stopBtn) stopBtn.style.display = '';
      if (statusEl) {
        statusEl.textContent = '🚀 Scanning job listings on page...';
        statusEl.style.color = '#10b981';
      }
    }
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🚀 Start Auto-Pilot on This Page';
    }
    if (statusEl) {
      statusEl.textContent = '❌ ' + String(err.message || err);
      statusEl.style.color = '#ef4444';
    }
  }
});

document.getElementById('btnStop')?.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'STOP_AUTOPILOT' });
  renderState(await getState());
});

document.getElementById('btnDashboard')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
  window.close();
});

document.getElementById('btnAutofill')?.addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || !tab.id) return;

  const btn = document.getElementById('btnAutofill');
  if (btn) btn.textContent = '⏳ Filling...';

  try {
    const profile = await getProfile();
    const result = await chrome.tabs.sendMessage(tab.id, { action: 'fill_form', profile });
    if (btn) btn.textContent = result?.fieldsFilled > 0 ? `✓ ${result.fieldsFilled} fields` : '🪄 Autofill';
  } catch {
    if (btn) btn.textContent = '🪄 Autofill';
  }
  setTimeout(() => { if (btn) btn.textContent = '🪄 Autofill'; }, 2500);
});

// Periodic refresh while popup is open
setInterval(async () => {
  const state = await getState();
  renderState(state);
}, 1500);

// Initialize
init();
