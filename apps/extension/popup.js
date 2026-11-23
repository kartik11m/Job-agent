/**
 * Job Agent Companion — Popup Controller v2.3
 * Instant 0ms load, non-blocking UI, resilient tab detection across windows
 */

let _detectedTab = null;

async function getProfile() {
  try {
    const { userProfile, cachedProfile } = await chrome.storage.local.get(['userProfile', 'cachedProfile']);
    if (userProfile?.full_name && userProfile.email !== 'kartik.dev@example.com') return userProfile;
    if (cachedProfile?.full_name && cachedProfile.email !== 'kartik.dev@example.com') return cachedProfile;
  } catch {}
  return null;
}

async function getState() {
  try {
    const { apState } = await chrome.storage.local.get('apState');
    return apState || { running: false, phase: 'idle' };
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
  const isCaptcha = state.phase === 'paused_captcha';
  const isManualReview = state.phase === 'paused_manual';

  const captchaAlert = document.getElementById('captchaAlert');
  if (captchaAlert) {
    captchaAlert.style.display = isCaptcha ? 'block' : 'none';
  }

  if (state.running) {
    if (statusEl) {
      statusEl.textContent = state.statusMsg || 'Auto-Pilot is actively running...';
      statusEl.style.color = '#10b981';
    }
    if (startBtn) startBtn.style.display = 'none';
    if (stopBtn)  stopBtn.style.display  = '';
  } else if (isCaptcha) {
    if (statusEl) {
      statusEl.textContent = state.statusMsg || '⚠️ Action Required: CAPTCHA detected';
      statusEl.style.color = '#f59e0b';
    }
    if (startBtn) {
      startBtn.style.display = '';
      startBtn.disabled = false;
      startBtn.textContent = '↻ Retry Current Application';
      startBtn.className = 'btn btn-warning mb8';
    }
    if (stopBtn) stopBtn.style.display = 'none';
  } else if (isManualReview) {
    if (statusEl) { statusEl.textContent = state.statusMsg; statusEl.style.color = '#f59e0b'; }
    if (startBtn) {
      startBtn.style.display = '';
      startBtn.disabled = false;
      startBtn.textContent = '↻ Retry Current Application';
      startBtn.className = 'btn btn-warning mb8';
    }
    if (stopBtn) stopBtn.style.display = 'none';
  } else {
    if (statusEl) {
      statusEl.textContent = state.statusMsg || 'Idle — open a job search page and start.';
      statusEl.style.color = '';
    }
    if (startBtn) {
      startBtn.style.display = '';
      startBtn.disabled = false;
      startBtn.textContent = '🚀 Start Auto-Pilot on This Page';
      startBtn.className = 'btn btn-green mb8';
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

/**
 * Resilient tab detection:
 * Popups in Chrome can return empty arrays for currentWindow: true because the popup
 * window has focus. We query lastFocusedWindow first, then currentWindow, then any active tab.
 */
async function getTargetTab() {
  if (_detectedTab?.id && _detectedTab?.url) {
    try {
      const t = await chrome.tabs.get(_detectedTab.id);
      if (t && t.url) return t;
    } catch {}
  }

  // 1. lastFocusedWindow (most accurate when popup steals focus)
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tabs && tabs.length > 0 && tabs[0]?.id) {
      _detectedTab = tabs[0];
      return tabs[0];
    }
  } catch {}

  // 2. currentWindow
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tabs && tabs.length > 0 && tabs[0]?.id) {
      _detectedTab = tabs[0];
      return tabs[0];
    }
  } catch {}

  // 3. Any active tab across all windows (prefer http/https)
  try {
    const tabs = await chrome.tabs.query({ active: true });
    const webTab = tabs?.find(t => t.url && (t.url.startsWith('http://') || t.url.startsWith('https://')));
    if (webTab) {
      _detectedTab = webTab;
      return webTab;
    }
    if (tabs && tabs[0]?.id) {
      _detectedTab = tabs[0];
      return tabs[0];
    }
  } catch {}

  return null;
}

async function detectActiveTab() {
  try {
    const tab = await getTargetTab();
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
  const avatarEl = document.getElementById('profileAvatar');
  if (nameEl)  nameEl.textContent  = profile?.full_name || 'Profile not configured';
  if (emailEl) emailEl.textContent = profile?.email || 'Add verified details in the dashboard';
  if (avatarEl) avatarEl.textContent = profile?.full_name?.trim()?.[0]?.toUpperCase() || '?';

  // 3. Load state immediately
  const state = await getState();
  renderState(state);

  // 4. Ping API non-blocking in background
  checkApiHealth();
}

// ── Buttons ───────────────────────────────────────────────────────────────────

document.getElementById('btnStart')?.addEventListener('click', async () => {
  const btn = document.getElementById('btnStart');
  const stopBtn = document.getElementById('btnStop');
  const statusEl = document.getElementById('apStatus');

  const currentState = await getState();
  if (currentState.phase === 'paused_captcha' || currentState.phase === 'paused_manual') {
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Submitting...';
    }
    if (statusEl) {
      statusEl.textContent = '🔄 Submitting application and resuming Auto-Pilot...';
      statusEl.style.color = '#38bdf8';
    }
    chrome.runtime.sendMessage({ type: 'RESUME_AUTOPILOT' }).catch(() => {});
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Starting...';
  }
  if (statusEl) {
    statusEl.textContent = '🚀 Locating active job page...';
    statusEl.style.color = '#38bdf8';
  }

  const tab = await getTargetTab();
  if (!tab || !tab.id) {
    if (statusEl) {
      statusEl.textContent = '⚠️ Could not detect job tab. Click your job search page and reopen extension.';
      statusEl.style.color = '#f59e0b';
    }
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🚀 Start Auto-Pilot on This Page';
    }
    return;
  }

  const url = (tab.url || '').toLowerCase();
  const jobSites = ['indeed.', 'linkedin.com', 'naukri.com', 'internshala.com', 'greenhouse.io', 'lever.co'];
  const isJob = jobSites.some(s => url.includes(s));

  if (!isJob) {
    if (statusEl) {
      statusEl.textContent = '⚠️ Open an Indeed or LinkedIn jobs page first!';
      statusEl.style.color = '#f59e0b';
    }
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🚀 Start Auto-Pilot on This Page';
    }
    return;
  }

  let platform = 'indeed';
  if (url.includes('linkedin.com'))      platform = 'linkedin';
  else if (url.includes('naukri.com'))   platform = 'naukri';
  else if (url.includes('internshala.')) platform = 'internshala';

  if (statusEl) {
    statusEl.textContent = `🚀 Launching Auto-Pilot on ${platform}...`;
    statusEl.style.color = '#38bdf8';
  }

  // Fire-and-forget: do NOT await this message.
  // Awaiting causes a hang because background.js calls setState() which
  // broadcasts AP_STATE back to this popup, creating a circular port wait.
  // Instead, the setInterval polling and onMessage listener handle UI updates.
  chrome.runtime.sendMessage({ type: 'START_AUTOPILOT', tabId: tab.id, platform })
    .catch(() => {}); // ignore any port errors

  // Update UI immediately — the polling loop will sync real state from storage
  if (btn) {
    btn.disabled = false;
    btn.textContent = '🚀 Start Auto-Pilot on This Page';
    btn.style.display = 'none';
  }
  if (stopBtn) stopBtn.style.display = '';
  if (statusEl) {
    statusEl.textContent = '🔍 Auto-Pilot launched — scanning job cards...';
    statusEl.style.color = '#10b981';
  }
});

document.getElementById('btnStop')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_AUTOPILOT' }).catch(() => {});
  // Optimistically update UI; polling loop will sync real state
  const statusEl = document.getElementById('apStatus');
  const startBtn = document.getElementById('btnStart');
  const stopBtn  = document.getElementById('btnStop');
  if (statusEl) { statusEl.textContent = '🛑 Stopping...'; statusEl.style.color = '#f59e0b'; }
  if (startBtn) { startBtn.style.display = ''; startBtn.disabled = false; startBtn.textContent = '🚀 Start Auto-Pilot on This Page'; }
  if (stopBtn)  stopBtn.style.display = 'none';
});

document.getElementById('btnDashboard')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
  window.close();
});

document.getElementById('btnAutofill')?.addEventListener('click', async () => {
  const tab = await getTargetTab();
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

// Real-time state push listener
chrome.runtime.onMessage.addListener(msg => {
  if (msg?.type === 'AP_STATE' && msg.state) {
    renderState(msg.state);
  }
});

// Periodic fallback refresh while popup is open
setInterval(async () => {
  const state = await getState();
  renderState(state);
}, 1500);

// Initialize
init();
