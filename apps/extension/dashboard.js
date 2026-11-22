/**
 * Job Agent — Auto-Pilot Dashboard Controller
 * Reads live state from background service worker + chrome.storage.local
 */

let currentTab = 'applied';

// ─── State rendering ──────────────────────────────────────────────────────────

function renderState(state) {
  if (!state) return;

  const applied  = state.appliedJobs  || [];
  const pending  = state.pendingJobs  || [];
  const skipped  = state.skippedJobs  || [];
  const queue    = state.jobQueue     || [];
  const idx      = state.currentJobIndex || 0;
  const total    = queue.length;
  const done     = Math.min(idx, total);
  const pct      = total > 0 ? Math.round((done / total) * 100) : (applied.length + skipped.length > 0 ? 100 : 0);

  // Status text
  document.getElementById('globalStatus').textContent = state.statusMsg || (state.running ? 'Running...' : 'Idle');

  // Running banner
  const banner = document.getElementById('runningBanner');
  const startBtn = document.getElementById('btnStartAP');
  const stopBtn  = document.getElementById('btnStopAP');
  if (state.running) {
    banner.classList.remove('hidden');
    document.getElementById('bannerText').textContent = state.statusMsg || 'Auto-Pilot is running...';
    startBtn.classList.add('hidden');
    stopBtn.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
    startBtn.classList.remove('hidden');
    stopBtn.classList.add('hidden');
  }

  // Stats
  document.getElementById('statTotal').textContent   = applied.length + pending.length + skipped.length;
  document.getElementById('statApplied').textContent  = applied.length;
  document.getElementById('statPending').textContent  = pending.length;
  document.getElementById('statSkipped').textContent  = skipped.length;

  // Progress
  document.getElementById('progressFill').style.width = pct + '%';
  document.getElementById('progressPct').textContent   = pct + '%';
  document.getElementById('progressCurrent').textContent =
    state.running ? `Processing job ${done}/${total}` :
    (state.phase === 'idle' || !state.phase) ? 'Ready — click Start Auto-Pilot on a jobs search page' :
    state.statusMsg || 'Idle';
  if (state.startedAt) {
    document.getElementById('progressStarted').textContent =
      'Started ' + new Date(state.startedAt).toLocaleTimeString();
  }

  // Tab badges
  document.getElementById('tab-badge-applied').textContent = applied.length;
  document.getElementById('tab-badge-pending').textContent  = pending.length;
  document.getElementById('tab-badge-skipped').textContent  = skipped.length;

  // Render lists
  renderApplied(applied);
  renderPending(pending);
  renderSkipped(skipped);
}

// ── Applied list ──────────────────────────────────────────────────────────────

function renderApplied(jobs) {
  const list  = document.getElementById('appliedList');
  const empty = document.getElementById('appliedEmpty');

  if (!jobs.length) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  list.innerHTML = jobs.map(j => `
    <div class="job-card">
      <div class="job-icon">✅</div>
      <div class="job-info">
        <div class="job-title">${esc(j.title || 'Unknown Job')}</div>
        <div class="job-sub">${esc(j.company || '')}${j.appliedAt ? ' • Applied at ' + new Date(j.appliedAt).toLocaleTimeString() : ''}</div>
      </div>
      ${j.url ? `<a href="${esc(j.url)}" target="_blank" class="btn btn-ghost" style="font-size:11px;padding:5px 10px;">View ↗</a>` : ''}
    </div>
  `).join('');
}

// ── Pending list (with inline Q&A forms) ─────────────────────────────────────

function renderPending(jobs) {
  const list  = document.getElementById('pendingList');
  const empty = document.getElementById('pendingEmpty');

  if (!jobs.length) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  list.innerHTML = jobs.map((j, ji) => `
    <div class="job-card" id="pending-card-${ji}" style="flex-direction:column;align-items:stretch;">
      <div style="display:flex;align-items:flex-start;gap:14px;">
        <div class="job-icon">⏸️</div>
        <div class="job-info">
          <div class="job-title">${esc(j.title || 'Unknown Job')}</div>
          <div class="job-sub">${esc(j.company || '')}${j.addedAt ? ' • Paused at ' + new Date(j.addedAt).toLocaleTimeString() : ''}</div>
          <div class="job-reason">🤖 Needs ${j.questions?.length || 1} answer(s) before applying</div>
        </div>
        ${j.url ? `<a href="${esc(j.url)}" target="_blank" class="btn btn-ghost" style="font-size:11px;padding:5px 10px;flex-shrink:0;">View Job ↗</a>` : ''}
      </div>
      <div class="pending-questions">
        <div style="font-size:13px;font-weight:700;margin-bottom:12px;color:var(--warning);">📝 Answer these to continue applying:</div>
        ${(j.questions || []).map((q, qi) => `
          <div class="q-group">
            <div class="q-label">${esc(q.label)}</div>
            ${q.type === 'select' || q.options?.length > 0
              ? `<select class="q-input" data-ji="${ji}" data-qi="${qi}">
                   <option value="">— Select —</option>
                   ${(q.options || []).map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}
                 </select>`
              : `<input class="q-input" type="text" placeholder="Your answer..." data-ji="${ji}" data-qi="${qi}" />`
            }
          </div>
        `).join('')}
        <div style="display:flex;gap:10px;margin-top:8px;">
          <button class="save-btn" onclick="saveAnswers(${ji}, '${esc(j.id)}')">💾 Save & Queue for Retry →</button>
          <button class="btn btn-ghost" style="font-size:11px;padding:5px 12px;" onclick="skipPending('${esc(j.id)}')">Skip this job</button>
        </div>
        <div id="pending-saved-${ji}" style="color:var(--success);font-size:12px;margin-top:6px;display:none;">✓ Saved! This job will be retried next time Auto-Pilot runs.</div>
      </div>
    </div>
  `).join('');
}

function saveAnswers(ji, jobId) {
  const answers = {};
  document.querySelectorAll(`[data-ji="${ji}"]`).forEach(el => {
    const qi = el.dataset.qi;
    // Find label
    const lbl = el.closest('.q-group')?.querySelector('.q-label')?.textContent?.trim();
    if (lbl && el.value) answers[lbl] = el.value;
  });

  chrome.runtime.sendMessage({
    type: 'SAVE_ANSWERS',
    jobId,
    answers,
    tabId: null, // background will find active indeed tab
    platform: null,
  }).then(() => {
    const notice = document.getElementById(`pending-saved-${ji}`);
    if (notice) notice.style.display = 'block';
  });
}

function skipPending(jobId) {
  if (!confirm('Skip this pending job? It will be moved to the skipped list.')) return;
  chrome.storage.local.get('apState').then(({ apState }) => {
    if (!apState) return;
    const job = (apState.pendingJobs || []).find(j => j.id === jobId);
    if (!job) return;
    const pending = (apState.pendingJobs || []).filter(j => j.id !== jobId);
    const skipped = [...(apState.skippedJobs || []), { ...job, reason: 'Skipped by user from dashboard' }];
    chrome.storage.local.set({ apState: { ...apState, pendingJobs: pending, skippedJobs: skipped } }).then(loadState);
  });
}

// ── Skipped list ──────────────────────────────────────────────────────────────

function renderSkipped(jobs) {
  const list  = document.getElementById('skippedList');
  const empty = document.getElementById('skippedEmpty');

  if (!jobs.length) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  list.innerHTML = jobs.map(j => `
    <div class="job-card">
      <div class="job-icon" style="opacity:0.5;">⏭️</div>
      <div class="job-info">
        <div class="job-title" style="opacity:0.75;">${esc(j.title || 'Unknown Job')}</div>
        <div class="job-sub">${esc(j.company || '')}</div>
        <div class="job-reason">Reason: ${esc(j.reason || 'Unknown')}</div>
      </div>
      ${j.url ? `<a href="${esc(j.url)}" target="_blank" class="btn btn-ghost" style="font-size:11px;padding:5px 10px;">View ↗</a>` : ''}
    </div>
  `).join('');
}

// ─── Load state from background ──────────────────────────────────────────────

async function loadState() {
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    if (resp?.state) renderState(resp.state);
  } catch (e) {
    // Fallback: read directly from storage
    const { apState } = await chrome.storage.local.get('apState');
    if (apState) renderState(apState);
  }
}

// Listen for live state updates from background
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'AP_STATE') renderState(msg.state);
});

// ─── Tab switching ────────────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    ['applied', 'pending', 'skipped'].forEach(t => {
      document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== currentTab);
    });
  });
});

// ─── Buttons ──────────────────────────────────────────────────────────────────

document.getElementById('btnStartAP').addEventListener('click', async () => {
  // Find an active Indeed/LinkedIn tab
  const tabs = await chrome.tabs.query({ active: true });
  let jobTab = tabs[0];

  // If current tab isn't a job site, look for one
  if (!jobTab || !isJobSite(jobTab.url)) {
    const jobTabs = await chrome.tabs.query({});
    jobTab = jobTabs.find(t => isJobSite(t.url));
  }

  if (!jobTab) {
    alert('Please open a job search results page first:\n• indeed.com/jobs?q=developer\n• linkedin.com/jobs/search\n• naukri.com/...\n\nThen come back and click Start Auto-Pilot.');
    return;
  }

  const platform = detectPlatformFromUrl(jobTab.url);
  const btn = document.getElementById('btnStartAP');
  btn.disabled = true;
  btn.textContent = '⏳ Starting...';

  const result = await chrome.runtime.sendMessage({
    type: 'START_AUTOPILOT',
    tabId: jobTab.id,
    platform,
  });

  btn.disabled = false;
  btn.textContent = '🚀 Start Auto-Pilot';

  if (result?.error) {
    alert('Error: ' + result.error);
  } else {
    // Switch to that tab so user can see it
    await chrome.tabs.update(jobTab.id, { active: true });
    loadState();
  }
});

document.getElementById('btnStopAP').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'STOP_AUTOPILOT' });
  loadState();
});

document.getElementById('btnRefresh').addEventListener('click', async () => {
  const btn = document.getElementById('btnRefresh');
  btn.disabled = true;
  btn.textContent = '⏳ Refreshing...';
  await chrome.runtime.sendMessage({ type: 'FORCE_REFRESH' });
  btn.disabled = false;
  btn.textContent = '🔄 Refresh Profile';
  loadState();
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function isJobSite(url = '') {
  return url.includes('indeed.') || url.includes('linkedin.com/jobs') ||
         url.includes('naukri.com') || url.includes('internshala.com') ||
         url.includes('greenhouse.io') || url.includes('lever.co');
}

function detectPlatformFromUrl(url = '') {
  if (url.includes('linkedin.com'))   return 'linkedin';
  if (url.includes('naukri.com'))     return 'naukri';
  if (url.includes('indeed.'))        return 'indeed';
  if (url.includes('internshala.com')) return 'internshala';
  if (url.includes('greenhouse.io'))  return 'greenhouse';
  if (url.includes('lever.co'))       return 'lever';
  return 'generic';
}

// ─── Auto-refresh every 3s while running ─────────────────────────────────────

setInterval(async () => {
  const { apState } = await chrome.storage.local.get('apState');
  if (apState) renderState(apState);
}, 3000);

// ─── Init ─────────────────────────────────────────────────────────────────────

loadState();
