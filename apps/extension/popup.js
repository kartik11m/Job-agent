function pausedJobMatchesTab(state, tab) {
  try {
    const host = url => new URL(url).hostname.replace(/^www\./, '');
    return host(state.currentJob.url) === host(tab.url);
  } catch {
    return false;
  }
}

/**
 * Job Agent Companion — Popup Controller v2.3
 * Instant 0ms load, non-blocking UI, resilient tab detection across windows
 */

let _detectedTab = null;

function isCutshortTab(tab) {
  try {
    const url = new URL(tab?.url);
    return url.protocol === 'https:' && /^(?:www\.)?cutshort\.io$/.test(url.hostname);
  } catch {
    return false;
  }
}

function isWorkableTab(tab) {
  try {
    const url = new URL(tab?.url);
    return url.protocol === 'https:' && ['apply.workable.com', 'jobs.workable.com'].includes(url.hostname);
  }
  catch { return false; }
}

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
    const { apState, activeChromeAccount } = await chrome.storage.local.get(['apState', 'activeChromeAccount']);
    const label = document.getElementById('chromeAccountLabel');
    if (label) label.textContent = activeChromeAccount?.label || 'Local Chrome history';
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
  const isCutshort = isCutshortTab(_detectedTab);
  const isWorkable = isWorkableTab(_detectedTab);
  const isWorkableApplication = isWorkable && /^https:\/\/apply\.workable\.com\/(?:[^/]+\/)?j\/[a-z0-9]+\/apply\/?(?:[?#]|$)/i.test(_detectedTab.url);
  const isCaptcha = state.phase === 'paused_captcha';
  const isManualReview = state.phase === 'paused_manual';
  const otherSite = (isCaptcha || isManualReview) && !pausedJobMatchesTab(state, _detectedTab);

  const captchaAlert = document.getElementById('captchaAlert');
  if (captchaAlert) {
    captchaAlert.style.display = isCaptcha && !otherSite && !isCutshort && !isWorkable ? 'block' : 'none';
  }

  const autofillBtn = document.getElementById('btnAutofill');
  if (autofillBtn) autofillBtn.disabled = isCutshort || (isWorkable && !isWorkableApplication);
  const skipWorkable = document.getElementById('btnSkipWorkable');
  const workableLinksSection = document.getElementById('workableLinksSection');
  if (workableLinksSection) workableLinksSection.hidden = !isWorkable || state.running;
  if (skipWorkable) skipWorkable.hidden = !isWorkable || !state.running ||
    state.platform !== 'workable' || state.phase !== 'workable_review';
  if (isCutshort || isWorkable) {
    if (statusEl) {
      statusEl.textContent = isWorkable ? (state.platform === 'workable' && state.statusMsg ? state.statusMsg :
        isWorkableApplication ? 'Click Autofill to fill your profile fields.' :
        'Start from your loaded search results, or paste specific application links.') :
        'Live Auto-Pilot is unavailable on Cutshort. Use Apply now on the site.';
      statusEl.style.color = '';
    }
    if (startBtn) {
      startBtn.style.display = isWorkable && state.running ? 'none' : '';
      startBtn.disabled = isCutshort;
      startBtn.textContent = isWorkable ? 'Start Workable review queue' : 'Auto-Pilot unavailable';
      startBtn.className = isWorkable ? 'btn btn-green mb8' : 'btn btn-secondary mb8';
    }
    if (stopBtn) stopBtn.style.display = isWorkable && state.running ? '' : 'none';
  } else if (state.running) {
    if (statusEl) {
      statusEl.textContent = state.statusMsg || 'Auto-Pilot is actively running...';
      statusEl.style.color = '#10b981';
    }
    if (startBtn) startBtn.style.display = 'none';
    if (stopBtn)  stopBtn.style.display  = '';
  } else if (isCaptcha && !otherSite) {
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
  } else if (isManualReview && !otherSite) {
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
      statusEl.textContent = otherSite ? 'Another site has a paused application. Start here or review it in Dashboard.' :
        state.statusMsg || 'Idle — open a job search page and start.';
      statusEl.style.color = '';
    }
    if (startBtn) {
      startBtn.style.display = '';
      startBtn.disabled = false;
      startBtn.textContent = 'Start Auto-Pilot';
      startBtn.className = 'btn btn-green mb8';
    }
    if (stopBtn) stopBtn.style.display = 'none';
  }

  const platformLabel = document.getElementById('activePlatform')?.textContent;
  const unsupported = ['Web Page', 'Chrome Settings', 'Chrome Tab', 'Active Tab'].includes(platformLabel);
  if (unsupported) {
    if (autofillBtn) autofillBtn.disabled = true;
    if (!state.running) {
      startBtn.disabled = true;
      startBtn.textContent = 'Open a supported job page';
      startBtn.className = 'btn btn-secondary mb8';
      statusEl.textContent = 'Open a job listing to start Auto-Pilot, or review your pending applications in the inbox.';
      statusEl.style.color = '';
    }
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
    _detectedTab = tab;
    const platEl = document.getElementById('activePlatform');
    if (!platEl) return tab;

    if (!tab || !tab.url) {
      platEl.textContent = 'Chrome Tab';
      return tab;
    }

    const url = tab.url.toLowerCase();
    let plat = 'Web Page';
    if (isWorkableTab(tab))               plat = 'Workable';
    else if (isCutshortTab(tab))          plat = 'Cutshort';
    else if (url.includes('indeed.'))      plat = 'Indeed Jobs';
    else if (url.includes('linkedin.com')) plat = 'LinkedIn Jobs';
    else if (url.includes('naukri.com'))   plat = 'Naukri Jobs';
    else if (url.includes('internshala.')) plat = 'Internshala';
    else if (url.includes('wellfound.com')) plat = 'Wellfound';
    else if (url.includes('greenhouse.io')) plat = 'Greenhouse ATS';
    else if (url.includes('lever.co'))     plat = 'Lever ATS';
    else if (url.includes('jobs.ashbyhq.com')) plat = 'Ashby ATS';
    else if (url.includes('instahyre.com/')) plat = 'Instahyre';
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
  const activeTab = await getTargetTab();
  if (isCutshortTab(activeTab)) return;
  if (isWorkableTab(activeTab)) {
    const status = document.getElementById('apStatus');
    if (status) status.textContent = 'Preparing the Workable review queue…';
    const workableLinks = document.getElementById('workableLinks')?.value || '';
    chrome.runtime.sendMessage({ type: 'START_AUTOPILOT', platform: 'workable', tabId: activeTab.id, workableLinks }).catch(() => {});
    return;
  }
  const btn = document.getElementById('btnStart');
  const stopBtn = document.getElementById('btnStop');
  const statusEl = document.getElementById('apStatus');

  const currentState = await getState();
  if (['paused_captcha', 'paused_manual'].includes(currentState.phase) && pausedJobMatchesTab(currentState, activeTab)) {
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Retrying…';
    }
    if (statusEl) {
      statusEl.textContent = 'Reopening or checking the current application…';
      statusEl.style.color = '#38bdf8';
    }
    try {
      await chrome.runtime.sendMessage({ type: 'RESUME_AUTOPILOT', tabId: activeTab.id });
    } catch {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Retry Current Application';
      }
      if (statusEl) statusEl.textContent = 'Could not reach Job Agent. Reopen the extension and retry.';
    }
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
      btn.textContent = 'Start Auto-Pilot';
    }
    return;
  }

  const url = (tab.url || '').toLowerCase();
  const jobSites = ['indeed.', 'linkedin.com', 'naukri.com', 'internshala.com', 'greenhouse.io', 'lever.co', 'wellfound.com', 'jobs.ashbyhq.com', 'instahyre.com/'];
  const isJob = jobSites.some(s => url.includes(s));

  if (!isJob) {
    if (statusEl) {
      statusEl.textContent = '⚠️ Open a supported job board or search page first!';
      statusEl.style.color = '#f59e0b';
    }
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Start Auto-Pilot';
    }
    return;
  }

  let platform = 'indeed';
  if (url.includes('linkedin.com'))      platform = 'linkedin';
  else if (url.includes('naukri.com'))   platform = 'naukri';
  else if (url.includes('internshala.')) platform = 'internshala';
  else if (url.includes('wellfound.com')) platform = 'wellfound';
  else if (url.includes('greenhouse.io')) platform = 'greenhouse';
  else if (url.includes('lever.co')) platform = 'lever';
  else if (url.includes('jobs.ashbyhq.com')) platform = 'ashby';
  else if (url.includes('instahyre.com/')) platform = 'instahyre';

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
    btn.textContent = 'Start Auto-Pilot';
    btn.style.display = 'none';
  }
  if (stopBtn) stopBtn.style.display = '';
  if (statusEl) {
    statusEl.textContent = '🔍 Auto-Pilot launched — scanning job cards...';
    statusEl.style.color = '#10b981';
  }
});

document.getElementById('btnSkipWorkable')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'SKIP_WORKABLE_REVIEW' }).catch(() => {});
});

document.getElementById('btnStop')?.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_AUTOPILOT' }).catch(() => {});
  // Optimistically update UI; polling loop will sync real state
  const statusEl = document.getElementById('apStatus');
  const startBtn = document.getElementById('btnStart');
  const stopBtn  = document.getElementById('btnStop');
  if (statusEl) { statusEl.textContent = '🛑 Stopping...'; statusEl.style.color = '#f59e0b'; }
  if (startBtn) { startBtn.style.display = ''; startBtn.disabled = false; startBtn.textContent = 'Start Auto-Pilot'; }
  if (stopBtn)  stopBtn.style.display = 'none';
});

function selectedContactEmail(text) {
  const addresses = new Set((text.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi) || [])
    .map(email => email.toLowerCase())
    .filter(email => email.length <= 254));
  return addresses.size === 1 ? [...addresses][0] : null;
}

document.getElementById('btnCaptureContact')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const status = document.getElementById('captureContactStatus');
  button.disabled = true;
  status.hidden = false;
  status.textContent = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const source = new URL(tab?.url || 'about:blank');
    if (!tab?.id || !['https:', 'http:'].includes(source.protocol) || source.username || source.password) {
      status.textContent = 'Open the recruiting page and highlight one email address first.';
      return;
    }
    const [selection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({text: window.getSelection()?.toString().slice(0, 3000) || '', url: location.href}),
    });
    if (selection?.result?.url !== source.href) {
      status.textContent = 'The page changed. Highlight the address and try again.';
      return;
    }
    const email = selectedContactEmail(selection.result.text);
    if (!email) {
      status.textContent = 'Highlight exactly one published work email on the page, then try again.';
      return;
    }
    source.search = '';
    source.hash = '';
    const destination = new URL('http://localhost:3000/outreach');
    destination.hash = new URLSearchParams({ capture: 'contact', email, source: source.href }).toString();
    await chrome.tabs.create({ url: destination.href });
  } catch {
    status.textContent = 'Could not read the selected text. Open the recruiting page and try again.';
  } finally {
    button.disabled = false;
  }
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
    if (btn) btn.textContent = result?.fieldsFilled > 0 ? `✓ ${result.fieldsFilled} fields` :
      isWorkableTab(tab) ? result?.error || 'No blank profile fields found' : 'Autofill';
  } catch {
    if (btn) btn.textContent = 'Autofill';
  }
  setTimeout(() => { if (btn) btn.textContent = 'Autofill'; }, 2500);
});

const formAssistFrame = document.getElementById('formAssistFrame');
let formAssistChoices = [];
let formAssistTabId;

function frameTarget(tabId, frame) {
  return frame.documentId ? { tabId, documentIds: [frame.documentId] } : { tabId, frameIds: [frame.frameId] };
}

async function findFormFrames(tabId) {
  const frames = await chrome.webNavigation.getAllFrames({ tabId });
  const choices = await Promise.all((frames || []).filter(frame =>
    (frame.documentLifecycle || 'active') === 'active' && !frame.errorOccurred &&
      (/^https?:/i.test(frame.url) || /^about:(?:blank|srcdoc)$/.test(frame.url))
  ).map(async (frame) => {
    try {
      const [probe] = await chrome.scripting.executeScript({
        target: frameTarget(tabId, frame),
        func: () => {
          const selector = 'input:not([type="hidden"]):not([type="search"]):not([type="submit"]):not([type="button"]):not([type="reset"]), select, textarea, [role="combobox"], [aria-haspopup="listbox"]';
          return [...document.querySelectorAll(selector)].some(field =>
            field.getClientRects().length && !field.matches(':disabled, [readonly]') &&
            !field.closest('[role="search"], [inert], [aria-hidden="true"]') && getComputedStyle(field).visibility === 'visible');
        },
      });
      return probe?.result ? frame : null;
    } catch {
      if (!frame.frameId || !/^https?:/i.test(frame.url)) return null;
      const url = new URL(frame.url);
      return { ...frame, permission: `${url.protocol}//${url.hostname}/*` };
    }
  }));
  return choices.filter(Boolean);
}

document.getElementById('btnFillCurrentForm')?.addEventListener('click', async () => {
  const button = document.getElementById('btnFillCurrentForm');
  const status = document.getElementById('formAssistStatus');
  const label = document.getElementById('formAssistFrameLabel');
  let frame = formAssistChoices[Number(formAssistFrame.value)];
  button.disabled = true;
  status.hidden = false;
  status.textContent = 'Checking the open form…';
  try {
    // Ask only for the chosen frame's origin, directly on the popup button click.
    if (frame?.permission && !(await chrome.permissions.request({ origins: [frame.permission] }))) {
      status.textContent = 'Access was declined. Fill that embedded form manually or open it in its own tab.';
      return;
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:/i.test(tab.url || '')) {
      status.textContent = 'Open a web form in the active tab first.';
      return;
    }
    const state = await getState();
    if (state.running && state.tabId === tab.id) {
      status.textContent = 'Pause Auto-Pilot on this tab before reviewing its form.';
      return;
    }
    if (!frame || formAssistTabId !== tab.id) {
      formAssistTabId = tab.id;
      formAssistChoices = await findFormFrames(tab.id);
      const [only] = formAssistChoices;
      if (!only) {
        status.textContent = 'No supported form was found. Check that the form is open.';
        return;
      }
      if (formAssistChoices.length > 1 || only.permission) {
        formAssistFrame.replaceChildren(...formAssistChoices.map((choice, index) => {
          const option = document.createElement('option');
          option.value = String(index);
          const site = /^https?:/i.test(choice.url) ? new URL(choice.url).hostname : 'inline';
          option.textContent = choice.frameId ? `Embedded frame ${choice.frameId} · ${site}${choice.permission ? ' (access required)' : ''}` : 'Main page';
          return option;
        }));
        label.hidden = formAssistFrame.hidden = false;
        status.textContent = 'Choose the form location, then click Fill this form.';
        return;
      }
      frame = only;
    }
    delete frame.permission;
    const [injection] = await chrome.scripting.executeScript({
      target: frameTarget(tab.id, frame),
      files: ['form-assist.js'],
    });
    status.textContent = injection?.result || 'See the form review panel on the page.';
  } catch {
    formAssistChoices = [];
    label.hidden = formAssistFrame.hidden = true;
    status.textContent = 'Could not access the form. Retry after it loads or open the embedded form in its own tab.';
  } finally {
    button.disabled = false;
  }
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

document.getElementById('pendingAlert').addEventListener('click', () => {
  document.getElementById('btnDashboard').click();
});
// Initialize
init();
