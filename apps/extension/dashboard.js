/**
 * Job Agent — Auto-Pilot Dashboard Controller
 * 100% CSP Compliant — No inline event handlers
 */

let currentTab = 'applied';

// ─── State rendering ──────────────────────────────────────────────────────────

function renderState(state) {
  if (!state) return;

  const applied = state.appliedJobs  || [];
  const pending = state.pendingJobs  || [];
  const skipped = state.skippedJobs  || [];
  const queue   = state.jobQueue     || [];
  const idx     = state.currentJobIndex || 0;
  const total   = queue.length;
  const done    = Math.min(idx, total);
  const pct     = total > 0 ? Math.round((done / total) * 100) : (applied.length + skipped.length > 0 ? 100 : 0);

  // Status text
  const gs = document.getElementById('globalStatus');
  if (gs) gs.textContent = state.statusMsg || (state.running ? 'Running...' : 'Idle');

  // Running banner & Action buttons
  const banner   = document.getElementById('runningBanner');
  const startBtn = document.getElementById('btnStartAP');
  const stopBtn  = document.getElementById('btnStopAP');
  const bt       = document.getElementById('bannerText');

  const isCaptcha = state.phase === 'paused_captcha';
  const isManualReview = state.phase === 'paused_manual';

  if (state.running) {
    if (banner) banner.classList.remove('hidden');
    if (bt) bt.textContent = state.statusMsg || 'Auto-Pilot is actively running...';
    if (startBtn) startBtn.classList.add('hidden');
    if (stopBtn) stopBtn.classList.remove('hidden');
  } else if (isCaptcha) {
    if (banner) banner.classList.remove('hidden');
    if (bt) bt.textContent = state.statusMsg || '⚠️ Complete the CAPTCHA in Indeed; submission will continue automatically.';
    if (startBtn) {
      startBtn.classList.remove('hidden');
      startBtn.textContent = '▶️ Submit & Resume';
    }
    if (stopBtn) stopBtn.classList.add('hidden');
  } else if (isManualReview) {
    if (banner) banner.classList.remove('hidden');
    if (bt) bt.textContent = state.statusMsg;
    if (startBtn) {
      startBtn.classList.remove('hidden');
      startBtn.textContent = '↻ Retry Current Application';
    }
    if (stopBtn) stopBtn.classList.add('hidden');
  } else {
    if (banner) banner.classList.add('hidden');
    if (startBtn) {
      startBtn.classList.remove('hidden');
      startBtn.textContent = '🚀 Start Auto-Pilot';
    }
    if (stopBtn) stopBtn.classList.add('hidden');
  }

  // Stats
  const sTot = document.getElementById('statTotal');
  const sApp = document.getElementById('statApplied');
  const sPen = document.getElementById('statPending');
  const sSkp = document.getElementById('statSkipped');
  if (sTot) sTot.textContent = applied.length + pending.length + skipped.length;
  if (sApp) sApp.textContent = applied.length;
  if (sPen) sPen.textContent = pending.length;
  if (sSkp) sSkp.textContent = skipped.length;

  // Progress
  const pf = document.getElementById('progressFill');
  const pp = document.getElementById('progressPct');
  const pc = document.getElementById('progressCurrent');
  if (pf) pf.style.width = pct + '%';
  if (pp) pp.textContent = pct + '%';
  if (pc) {
    pc.textContent =
      state.running ? `Processing listing ${done + 1} of ${total}: ${state.currentJob?.title || ''}` :
      (state.phase === 'idle' || !state.phase) ? 'Ready — open Indeed/LinkedIn search results and click Start Auto-Pilot' :
      state.statusMsg || 'Idle';
  }

  if (state.startedAt) {
    document.getElementById('progressStarted').textContent = 'Started: ' + new Date(state.startedAt).toLocaleTimeString();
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

// ── Applied List ──────────────────────────────────────────────────────────────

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
        <div class="job-sub">
          ${esc(j.company || 'Direct')} • Applied ${j.appliedAt ? new Date(j.appliedAt).toLocaleTimeString() : 'just now'}
        </div>
      </div>
      ${j.url ? `<a href="${esc(j.url)}" target="_blank" class="btn btn-ghost" style="font-size:11px; padding:5px 12px;">View ↗</a>` : ''}
    </div>
  `).join('');
}

// ── Pending List (with Q&A form) ──────────────────────────────────────────────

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
    <div class="job-card" id="pending-card-${ji}" style="flex-direction:column; align-items:stretch;">
      <div style="display:flex; align-items:flex-start; gap:14px;">
        <div class="job-icon">⏸️</div>
        <div class="job-info">
          <div class="job-title">${esc(j.title || 'Unknown Job')}</div>
          <div class="job-sub">${esc(j.company || '')} • Paused: needs required answers</div>
          <div class="job-reason">Needs ${j.questions?.length || 1} answer(s) to submit</div>
        </div>
        ${j.url ? `<a href="${esc(j.url)}" target="_blank" class="btn btn-ghost" style="font-size:11px; padding:5px 10px; flex-shrink:0;">View Job ↗</a>` : ''}
      </div>

      <div class="pending-questions">
        <div style="font-size:13px; font-weight:700; margin-bottom:12px; color:var(--warning);">
          📝 Fill in answers to complete this application:
        </div>
        ${(j.questions || []).map((q, qi) => `
          <div class="q-group">
            <div class="q-label">${esc(q.label)}</div>
            ${q.type === 'select' || q.options?.length > 0
              ? `<select class="q-input" data-ji="${ji}" data-label="${esc(q.label)}">
                   <option value="">— Select an answer —</option>
                   ${(q.options || []).map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}
                 </select>`
              : `<input class="q-input" type="text" placeholder="Your answer..." data-ji="${ji}" data-label="${esc(q.label)}" />`
            }
          </div>
        `).join('')}
        <div style="display:flex; gap:10px; margin-top:10px;">
          <button class="btn btn-warning btn-save-pending" data-ji="${ji}" data-jobid="${esc(j.id)}">
            💾 Save & Apply Now →
          </button>
          <button class="btn btn-ghost btn-skip-pending" data-jobid="${esc(j.id)}" style="font-size:11px; padding:6px 12px;">
            Skip this job
          </button>
        </div>
        <div id="pending-saved-${ji}" style="color:var(--success); font-size:12px; margin-top:8px; display:none;">
          ✓ Answers saved! Retrying application...
        </div>
      </div>
    </div>
  `).join('');
}

// ── Skipped List ──────────────────────────────────────────────────────────────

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
      <div class="job-icon" style="opacity:0.4;">⏭️</div>
      <div class="job-info">
        <div class="job-title" style="opacity:0.8;">${esc(j.title || 'Unknown Job')}</div>
        <div class="job-sub">${esc(j.company || '')}</div>
        <div class="job-reason">Reason: ${esc(j.reason || 'Skipped')}</div>
      </div>
      ${j.url ? `<a href="${esc(j.url)}" target="_blank" class="btn btn-ghost" style="font-size:11px; padding:5px 10px;">View ↗</a>` : ''}
    </div>
  `).join('');
}

// ── Profile Editor ────────────────────────────────────────────────────────────

async function loadProfileEditor() {
  const resp = await chrome.runtime.sendMessage({ type: 'GET_PROFILE' });
  const p = resp?.profile || {};

  document.getElementById('profFullName').value = p.full_name || '';
  document.getElementById('profEmail').value    = p.email || '';
  document.getElementById('profPhone').value    = p.phone || '';
  document.getElementById('profLocation').value = p.current_location || '';
  document.getElementById('profExpYears').value = p.years_of_experience ?? '';
  document.getElementById('profNotice').value   = p.notice_period_days ?? '';
  document.getElementById('profLinkedIn').value = p.linkedin_url || '';
  document.getElementById('profGitHub').value   = p.github_url || '';
  document.getElementById('profPortfolio').value= p.portfolio_url || '';
}

document.getElementById('btnSaveProfile').addEventListener('click', async () => {
  const profile = {
    full_name: document.getElementById('profFullName').value.trim(),
    email: document.getElementById('profEmail').value.trim(),
    phone: document.getElementById('profPhone').value.trim(),
    current_location: document.getElementById('profLocation').value.trim(),
    years_of_experience: document.getElementById('profExpYears').value === '' ? null : Number(document.getElementById('profExpYears').value),
    notice_period_days: document.getElementById('profNotice').value === '' ? null : Number(document.getElementById('profNotice').value),
    linkedin_url: document.getElementById('profLinkedIn').value.trim(),
    github_url: document.getElementById('profGitHub').value.trim(),
    portfolio_url: document.getElementById('profPortfolio').value.trim(),
  };

  await chrome.runtime.sendMessage({ type: 'SAVE_PROFILE', profile });

  const notice = document.getElementById('profSaveNotice') || document.getElementById('saveNotice');
  if (notice) {
    notice.style.display = 'inline';
    setTimeout(() => { if (notice) notice.style.display = 'none'; }, 3000);
  }
});

// ── Event Delegation for Pending Job Actions (No inline onclick) ──────────────

document.addEventListener('click', async (e) => {
  // Save & Apply Now clicked
  const saveBtn = e.target.closest('.btn-save-pending');
  if (saveBtn) {
    const ji = saveBtn.dataset.ji;
    const jobId = saveBtn.dataset.jobid;

    const answers = {};
    document.querySelectorAll(`[data-ji="${ji}"]`).forEach(input => {
      const label = input.dataset.label;
      if (label && input.value) answers[label] = input.value;
    });

    saveBtn.disabled = true;
    saveBtn.textContent = '⏳ Retrying...';

    // Find any open indeed/linkedin tab
    const tabs = await chrome.tabs.query({});
    const jobTab = tabs.find(t => isJobSite(t.url));

    await chrome.runtime.sendMessage({
      type: 'SAVE_ANSWERS',
      jobId,
      answers,
      tabId: jobTab?.id,
    });

    const notice = document.getElementById(`pending-saved-${ji}`);
    if (notice) notice.style.display = 'block';
    setTimeout(loadState, 1000);
    return;
  }

  // Skip pending job clicked
  const skipBtn = e.target.closest('.btn-skip-pending');
  if (skipBtn) {
    const jobId = skipBtn.dataset.jobid;
    const { apState } = await chrome.storage.local.get('apState');
    if (!apState) return;

    const job = (apState.pendingJobs || []).find(j => j.id === jobId);
    const pending = (apState.pendingJobs || []).filter(j => j.id !== jobId);
    const skipped = [...(apState.skippedJobs || []), { ...job, reason: 'Skipped from dashboard' }];

    await chrome.storage.local.set({ apState: { ...apState, pendingJobs: pending, skippedJobs: skipped } });
    loadState();
  }
});

// ── Tab Navigation ────────────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');

    ['applied', 'pending', 'skipped', 'profile'].forEach(t => {
      const el = document.getElementById(`tab-${t}`);
      if (el) el.classList.toggle('hidden', t !== currentTab);
    });

    if (currentTab === 'profile') loadProfileEditor();
  });
});

// ── Global Header Buttons ─────────────────────────────────────────────────────

document.getElementById('btnStartAP').addEventListener('click', async () => {
  const { apState } = await chrome.storage.local.get('apState');
  if (apState?.phase === 'paused_captcha' || apState?.phase === 'paused_manual') {
    const btn = document.getElementById('btnStartAP');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Submitting...'; }
    await chrome.runtime.sendMessage({ type: 'RESUME_AUTOPILOT' });
    if (btn) { btn.disabled = false; btn.textContent = '▶️ Submit & Resume'; }
    return;
  }

  const tabs = await chrome.tabs.query({ active: true });
  let jobTab = tabs[0];

  if (!jobTab || !isJobSite(jobTab.url)) {
    const allTabs = await chrome.tabs.query({});
    jobTab = allTabs.find(t => isJobSite(t.url));
  }

  if (!jobTab) {
    alert('Please open an Indeed or LinkedIn job search page first:\n• indeed.com/jobs?q=developer\n• in.indeed.com/jobs?q=developer\n• linkedin.com/jobs/search\n\nThen click Start Auto-Pilot.');
    return;
  }

  const platform = detectPlatformFromUrl(jobTab.url);
  const btn = document.getElementById('btnStartAP');
  btn.disabled = true;
  btn.textContent = '⏳ Starting...';

  const res = await chrome.runtime.sendMessage({
    type: 'START_AUTOPILOT',
    tabId: jobTab.id,
    platform,
  });

  btn.disabled = false;
  btn.textContent = '🚀 Start Auto-Pilot';

  if (res?.error) {
    alert('Error: ' + res.error);
  } else {
    chrome.tabs.update(jobTab.id, { active: true });
    loadState();
  }
});

document.getElementById('btnStopAP').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'STOP_AUTOPILOT' });
  loadState();
});

document.getElementById('btnOpenApp').addEventListener('click', () => {
  window.open('http://localhost:3000', '_blank');
});

// ── State Loader & Live Updates ───────────────────────────────────────────────

async function loadState() {
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    if (resp?.state) renderState(resp.state);
  } catch {
    const { apState } = await chrome.storage.local.get('apState');
    if (apState) renderState(apState);
  }
}

chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === 'AP_STATE') renderState(msg.state);
});

setInterval(loadState, 2000);

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function isJobSite(url = '') {
  return url.includes('indeed.') || url.includes('linkedin.com') ||
         url.includes('naukri.com') || url.includes('internshala.com') ||
         url.includes('greenhouse.io') || url.includes('lever.co');
}

function detectPlatformFromUrl(url = '') {
  if (url.includes('linkedin.com'))    return 'linkedin';
  if (url.includes('naukri.com'))      return 'naukri';
  if (url.includes('indeed.'))         return 'indeed';
  if (url.includes('internshala.com')) return 'internshala';
  return 'generic';
}

// ── Initialize ────────────────────────────────────────────────────────────────
loadState();
loadProfileEditor();
