;(async () => {
// Only the local Job Agent web app may embed the interactive inbox.
if (window.parent !== window && (
  location.ancestorOrigins.length !== 1 ||
  !['http://localhost:3000', 'http://127.0.0.1:3000'].includes(location.ancestorOrigins[0])
)) {
  document.body.replaceChildren();
  throw new Error('Unsupported inbox host');
}
if (window.parent !== window) document.body.classList.add('embedded-inbox');

/**
 * Job Agent — Auto-Pilot Dashboard Controller
 * 100% CSP Compliant — No inline event handlers
 */

const requestedAccount = new URLSearchParams(location.search).get('account');
const key = 'activeChromeAccount';
const initial = await chrome.storage.local.get(key);
const dashboardAccountId = initial[key]?.id || 'local';
if (requestedAccount && requestedAccount !== dashboardAccountId) {
  const message = document.createElement('p');
  message.textContent = 'Chrome is using a different Job Agent account. Use the account switch in Applications to open this inbox.';
  document.body.replaceChildren(message);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[key]?.newValue?.id === requestedAccount) location.reload();
  });
  return;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[key]?.newValue?.id && changes[key].newValue.id !== dashboardAccountId) location.reload();
});
function sendDashboardMessage(message) {
  return chrome.runtime.sendMessage({ ...message, dashboardAccountId });
}
async function writeDashboardStorage(update) {
  return navigator.locks.request('job-agent-account-operation', async () => {
    const current = await chrome.storage.local.get(key);
    if ((current[key]?.id || 'local') !== dashboardAccountId) return;
    return chrome.storage.local.set(update);
  });
}

let currentTab = 'pending';
const linkedPendingId = new URLSearchParams(location.search).get('pending');
let openedLinkedPending = false;
let appliedSnapshot, skippedSnapshot;
const pendingQuestionRefreshes = new Set();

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
  if (appliedSnapshot !== JSON.stringify(applied)) {
    appliedSnapshot = JSON.stringify(applied);
    renderApplied(applied);
  }
  renderPending(pending);
  if (skippedSnapshot !== JSON.stringify(skipped)) {
    skippedSnapshot = JSON.stringify(skipped);
    renderSkipped(skipped);
  }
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

  list.innerHTML = jobs.map(formatInternshalaJob).map(j => `
    <div class="job-card">
      <div class="job-icon">✅</div>
      <div class="job-info">
        <div class="job-title">${esc(j.title || 'Unknown Job')}</div>
        <div class="job-sub">
          ${esc(j.company || 'Direct')} • Applied ${j.appliedAt ? new Date(j.appliedAt).toLocaleTimeString() : 'just now'}
        </div>
      </div>
      ${j.url ? `<a href="${esc(j.url)}" target="_blank" class="btn btn-ghost" style="font-size:14px; padding:5px 12px;">View ↗</a>` : ''}
    </div>
  `).join('');
}

// ── Pending List (with Q&A form) ──────────────────────────────────────────────

const retrySetting = document.getElementById('autoRetryPending');
chrome.storage.local.get('autoRetryPending').then(value => { retrySetting.checked = !!value.autoRetryPending; });
retrySetting.addEventListener('change', () => writeDashboardStorage({ autoRetryPending: retrySetting.checked }));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.autoRetryPending) retrySetting.checked = !!changes.autoRetryPending.newValue;
});
const pendingRows = new Map();
let pendingProfileAnswers = new Map();
const profileAnswerKey = label => label.trim().toLowerCase().replace(/[?*\s]+$/, '').replace(/\s+/g, ' ');

function fillPendingFromProfile(root) {
  for (const button of root.querySelectorAll('.btn-store-answer')) {
    const answer = pendingProfileAnswers.get(profileAnswerKey(button.dataset.label));
    if (answer === undefined) continue;
    const group = button.closest('.q-group');
    const field = group.querySelector('.q-input');
    if (field) {
      if (field.value || Array.isArray(answer)) continue;
      if (field.tagName === 'SELECT' && !Array.from(field.options).some(option => option.value === answer)) continue;
      field.value = answer;
    } else {
      const choices = Array.from(group.querySelectorAll('.q-choice-input'));
      const values = Array.isArray(answer) ? answer : [answer];
      if (!choices.length || choices.some(choice => choice.checked) ||
          !values.every(value => choices.some(choice => choice.value === value))) continue;
      choices.forEach(choice => { choice.checked = values.includes(choice.value); });
    }
    group.querySelector('[role="status"]').textContent = 'Filled from candidate profile.';
  }
}

function updatePendingProfileAnswers(entries) {
  pendingProfileAnswers = new Map(entries.map(entry => [profileAnswerKey(entry.label), entry.answer]));
  fillPendingFromProfile(document.getElementById('pendingList'));
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.profileAnswerBank) {
    updatePendingProfileAnswers(changes.profileAnswerBank.newValue || []);
  }
});
let nextRowId = 0;

const pendingAge = document.getElementById('pendingAge');
const pendingAgeMode = document.getElementById('pendingAgeMode');
const bulkPendingButton = document.getElementById('clearFilteredPending');
const bulkPendingStatus = document.getElementById('pendingBulkStatus');
let matchingPendingIds = [];
let clearingPending = false;

function matchesPendingAge(addedAt, age, mode, now = new Date()) {
  if (age === '') return true;
  const timestamp = Date.parse(addedAt);
  if (!Number.isFinite(timestamp) || timestamp > now.getTime()) return false;
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - Number(age));
  const nextDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return timestamp < nextDay.getTime() && (mode === 'older' || timestamp >= day.getTime());
}

function filterPending() {
  const query = document.getElementById('pendingFilter').value.trim().toLowerCase();
  const age = pendingAge.value;
  const mode = pendingAgeMode.value;
  const now = new Date();
  matchingPendingIds = [];
  for (const [id, { row, search, addedAt }] of pendingRows) {
    row.hidden = !search.includes(query) || !matchesPendingAge(addedAt, age, mode, now);
    if (!row.hidden) matchingPendingIds.push(id);
  }
  const count = matchingPendingIds.length;
  pendingAgeMode.disabled = age === '';
  bulkPendingButton.disabled = age === '' || !count || clearingPending;
  bulkPendingButton.textContent = age !== '' && count ? `Move ${count} to Skipped` : 'Move matches to Skipped';
  document.getElementById('filterStatus').textContent = query || age !== ''
    ? count ? `${count} matching application${count === 1 ? '' : 's'}` : 'No applications match these filters.'
    : '';
}
for (const control of [document.getElementById('pendingFilter'), pendingAge, pendingAgeMode]) {
  control.addEventListener('input', filterPending);
}

bulkPendingButton.addEventListener('click', async () => {
  if (clearingPending || pendingAge.value === '' || !matchingPendingIds.length) return;
  const ids = [...matchingPendingIds];
  const dateLabel = pendingAge.selectedOptions[0].textContent;
  const rule = pendingAgeMode.value === 'older' ? `${dateLabel} or older` : `${dateLabel} only`;
  if (!window.confirm(`Move ${ids.length} matching Pending application(s) to Skipped (${rule})?`)) return;
  clearingPending = true;
  bulkPendingStatus.textContent = '';
  filterPending();
  try {
    const result = await sendDashboardMessage({type: 'BULK_SKIP_PENDING', ids});
    if (!result?.ok) throw new Error(result?.error || 'Could not move the applications.');
    bulkPendingStatus.textContent = `Moved ${result.count} application(s) to Skipped.`;
    await loadState();
  } catch (error) {
    bulkPendingStatus.textContent = error.message;
  } finally {
    clearingPending = false;
    filterPending();
  }
});

function formatInternshalaJob(job) {
  let url;
  try { url = new URL(job.url); } catch { return job; }
  if (!/(^|\.)internshala\.com$/i.test(url.hostname)) return job;
  if (!/^\/internship\/detail\//i.test(url.pathname)) return job;

  const company = (job.company || '').trim().replace(/\s*Actively hiring$/i, '');
  if (job.title?.trim() && !/^Internship\s+\d+$/i.test(job.title.trim())) return { ...job, company };

  const role = url.pathname.match(/^\/internship\/detail\/(.+?)-internship(?:-in-[^/]+)?-at-[^/]+\d{7,}\/?$/i)?.[1]
    ?.replace(/^(?:work-from-home|part-time|full-time)(?:-(?:work-from-home|part-time|full-time))*-/i, '');
  const title = role?.split('-').filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  return { ...job, company, title: title || 'Internshala listing' };
}

function renderPending(jobs) {
  jobs = jobs.map(formatInternshalaJob);
  const list = document.getElementById('pendingList');
  const ids = new Set(jobs.map(j => j.id));
  for (const [id, entry] of pendingRows) {
    if (!ids.has(id)) {
      const hadFocus = entry.row.contains(document.activeElement);
      entry.row.remove();
      pendingRows.delete(id);
      if (hadFocus) document.getElementById('pendingFilter').focus();
    }
  }
  document.getElementById('pendingEmpty').classList.toggle('hidden', jobs.length > 0);
  for (const j of jobs) {
    const previous = pendingRows.get(j.id);
    if (previous?.row.open && currentTab === 'pending') refreshPendingQuestionsFromOpenTabs([j]);
    const signature = JSON.stringify(j);
    if (previous?.signature === signature || previous?.row.contains(document.activeElement)) continue;
    const ji = previous?.index ?? nextRowId++;
    const questions = preparePendingQuestions(j.questions || []);
    const row = document.createElement('details');
    row.className = 'application';
    row.open = previous?.row.open ?? false;
    row.innerHTML = `
      <summary><span class="identity"><strong>${esc(j.title || 'Untitled application')}</strong><span>${esc(j.company || 'Company unspecified')}</span></span>
      <span class="question-count">${questions.length ? `${questions.length} question${questions.length === 1 ? '' : 's'}` : 'Review form'}</span></summary>
      <div class="answer-sheet">
      ${j.url ? `<a href="${esc(j.url)}" target="_blank" rel="noopener">Open job listing ↗</a>` : ''}
      ${detectPlatformFromUrl(j.url) === 'greenhouse' && questions.some(q =>
        ['combobox', 'select', 'textarea', 'text'].includes(q.type) && !q.options?.length)
        ? `<div style="margin-top:12px;">
            <button type="button" class="btn btn-ghost btn-load-choices" data-jobid="${esc(j.id)}">Load Greenhouse choices</button>
            <span class="q-suggestion-note" role="status"></span>
          </div>` : ''}

      ${j.status === 'discovered' ? `<div class="pending-questions">
        <div class="job-sub">Open the LinkedIn application form to capture its questions. This listing has only been saved for review.</div>
        <button type="button" class="btn btn-ghost btn-skip-pending" data-jobid="${esc(j.id)}">Skip this job</button>
      </div>` : j.platform === 'workable' ? `<div class="pending-questions">
        <div class="job-sub">Open the Workable job to complete these required fields.</div>
        <ul>${questions.map(q => `<li>${esc(q.label)}</li>`).join('')}</ul>
        <button class="btn btn-ghost btn-skip-pending" data-jobid="${esc(j.id)}">Skip this job</button>
      </div>` : `<div class="pending-questions">
        <div style="font-size:13px; font-weight:700; margin-bottom:12px; color:var(--warning);">
          Application questions
        </div>
        ${questions.length ? questions.map((q, qi) => `
          <div class="q-group">
            <label class="q-label" id="label-${ji}-${qi}" for="answer-${ji}-${qi}">${esc(formatQuestionLabel(q.label, qi))}</label>
            ${q.type === 'file'
              ? '<div class="job-sub">Attach your resume in the application tab.</div>'
              : q.type === 'checkbox_group'
              ? `<div class="q-choice-list" role="group" aria-labelledby="label-${ji}-${qi}">
                   ${(q.options || []).map(o => `<label class="q-choice"><input type="checkbox" class="q-choice-input" data-ji="${ji}" data-qi="${qi}" data-label="${esc(q.answerKey || q.label)}" value="${esc(o)}"><span>${esc(o)}</span></label>`).join('')}
                 </div>`
              : q.options?.length > 0
              ? `<select id="answer-${ji}-${qi}" name="answer-${ji}-${qi}" class="q-input" data-ji="${ji}" data-qi="${qi}" data-label="${esc(q.label)}">
                   <option value="">— Select an answer —</option>
                   ${(q.options || []).map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}
                 </select>`
              : q.type === 'combobox' || q.type === 'select'
              ? '<div class="job-sub">Open the matching application to load its choices, or select the answer on Greenhouse.</div>'
              : `<textarea id="answer-${ji}-${qi}" name="answer-${ji}-${qi}" class="q-input" rows="2" placeholder="Your answer…" data-ji="${ji}" data-qi="${qi}" data-label="${esc(q.label)}"></textarea>`
            }
            ${q.type === 'file' || ((q.type === 'combobox' || q.type === 'select') && !q.options?.length) ||
              /\b(?:privacy policy|gdpr|consent|i (?:have read|agree|acknowledge))\b/i.test(q.label) ? '' : `
            <div style="display:flex; align-items:center; gap:10px; margin-top:7px;">
              <button type="button" class="btn btn-ghost btn-suggest-answer" data-ji="${ji}" data-qi="${qi}" data-label="${esc(q.label)}" data-answerkey="${esc(q.answerKey || q.label)}" data-jobid="${esc(j.id)}" data-title="${esc(j.title || '')}" data-company="${esc(j.company || '')}" data-platform="${detectPlatformFromUrl(j.url || '')}" style="font-size:14px; padding:5px 10px;">Suggest answer</button>
              ${!q.answerKey || q.answerKey === q.label ? `<button type="button" class="btn btn-ghost btn-store-answer" data-jobid="${esc(j.id)}" data-label="${esc(q.label)}">Save to profile</button>` : ''}
              ${!q.options?.length && q.type !== 'checkbox_group' ? `
                <button type="button" class="btn btn-ghost btn-jarvis-copy" data-jobid="${esc(j.id)}">Copy question for JARVIS</button>
                <button type="button" class="btn btn-ghost btn-jarvis-paste" data-jobid="${esc(j.id)}">Paste JARVIS draft</button>` : ''}
              <span id="pending-suggestion-${ji}-${qi}" class="q-suggestion-note" role="status" style="font-size:14px; color:var(--muted);"></span>
            </div>
            `}
          </div>
        `).join('') : '<div class="job-sub">The matching open form appears complete. Retry to continue submission.</div>'}
        ${questions.length ? `<label class="q-choice">
          <input type="checkbox" class="q-reuse-answers" data-ji="${ji}" checked>
          Reuse approved answers for matching questions
        </label>` : ''}
        <div style="display:flex; gap:10px; margin-top:10px;">
          <button class="btn btn-warning btn-save-pending" data-ji="${ji}" data-jobid="${esc(j.id)}">
            ${['lever', 'ashby', 'instahyre'].includes(detectPlatformFromUrl(j.url)) ? 'Save &amp; Review Application →' : 'Approve &amp; Apply →'}
          </button>
          <button class="btn btn-ghost btn-skip-pending" data-jobid="${esc(j.id)}" style="font-size:14px; padding:6px 12px;">
            Skip this job
          </button>
        </div>
        <div role="status" id="pending-saved-${ji}" style="color:var(--success); font-size:12px; margin-top:8px; display:none;">
          ✓ Answers saved! Retrying application...
        </div>
      </div>`}
      </div>`;
    if (!questions.length) {
      const retry = row.querySelector('.btn-save-pending');
      if (retry) retry.textContent = 'Retry application';
    }
    if (previous) {
      const oldFields = [...previous.row.querySelectorAll('.q-input, input[type=checkbox]')];
      for (const field of row.querySelectorAll('.q-input, input[type=checkbox]')) {
        const old = oldFields.find(other => other.className === field.className &&
          other.dataset.label === field.dataset.label &&
          (field.type !== 'checkbox' || other.value === field.value));
        if (old && field.type === 'checkbox') field.checked = old.checked;
        else if (old && old.value) field.value = old.value;
      }
      previous.row.replaceWith(row);
    } else list.append(row);
    fillPendingFromProfile(row);
    pendingRows.set(j.id, { row, index: ji, signature, addedAt: j.addedAt, search: `${j.title || ''} ${j.company || ''}`.toLowerCase() });
  }
  filterPending();
  openLinkedPending();
}

function openLinkedPending() {
  if (!linkedPendingId) return;
  const matches = [...pendingRows].filter(([id]) => String(id) === linkedPendingId);
  const status = document.getElementById('pendingLinkStatus');
  if (matches.length !== 1) {
    status.hidden = false;
    status.textContent = 'This application is no longer available in Chrome Pending. You can still browse the inbox below.';
    return;
  }
  status.hidden = true;
  if (openedLinkedPending || currentTab !== 'pending') return;
  openedLinkedPending = true;
  const { row } = matches[0][1];
  if (row.hidden) {
    pendingAge.value = '';
    document.getElementById('pendingFilter').value = '';
    filterPending();
  }
  row.open = true;
  const summary = row.querySelector('summary');
  requestAnimationFrame(() => {
    if (!row.isConnected) return;
    row.scrollIntoView({ block: 'nearest' });
    summary?.focus({ preventScroll: true });
  });
}

document.getElementById('pendingList').addEventListener('toggle', event => {
  if (!event.target.open) return;
  for (const [id, { row }] of pendingRows) {
    if (row === event.target) refreshPendingQuestionsFromOpenTabs([{ id, url: row.querySelector('a')?.href }]);
  }
}, true);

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

  list.innerHTML = jobs.map(formatInternshalaJob).map(j => `
    <div class="job-card">
      <div class="job-icon" style="opacity:0.4;">⏭️</div>
      <div class="job-info">
        <div class="job-title" style="opacity:0.8;">${esc(j.title || 'Unknown Job')}</div>
        <div class="job-sub">${esc(j.company || '')}</div>
        <div class="job-reason">Reason: ${esc(j.reason || 'Skipped')}</div>
      </div>
      ${j.url ? `<a href="${esc(j.url)}" target="_blank" class="btn btn-ghost" style="font-size:14px; padding:5px 10px;">View ↗</a>` : ''}
    </div>
  `).join('');
}

// ── Profile Editor ────────────────────────────────────────────────────────────

async function loadProfileEditor() {
  const resp = await sendDashboardMessage({ type: 'GET_PROFILE' });
  const p = resp?.profile || {};
  const { profileAnswerBank = [] } = await chrome.storage.local.get('profileAnswerBank');
  updatePendingProfileAnswers(profileAnswerBank);
  const bank = document.getElementById('savedProfileAnswers');
  bank.innerHTML = profileAnswerBank.length ? profileAnswerBank.map(({ label, answer }) =>
    `<dt>${esc(label)}</dt><dd>${esc(Array.isArray(answer) ? answer.join(', ') : answer)}</dd>`
  ).join('') : '<dd>Use Save to profile beside a Pending answer to keep it here.</dd>';

  document.getElementById('profFullName').value = p.full_name || '';
  document.getElementById('profEmail').value    = p.email || '';
  document.getElementById('profPhone').value    = p.phone || '';
  document.getElementById('profLocation').value = p.current_location || '';
  document.getElementById('profExpYears').value = p.years_of_experience ?? '';
  document.getElementById('profNotice').value   = p.notice_period_days ?? '';
  document.getElementById('profLinkedIn').value = p.linkedin_url || '';
  document.getElementById('profGitHub').value   = p.github_url || '';
  document.getElementById('profPortfolio').value= p.portfolio_url || '';
  document.getElementById('profAnswerContext').value = p.answer_context || '';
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
    answer_context: document.getElementById('profAnswerContext').value.trim(),
  };

  await sendDashboardMessage({ type: 'SAVE_PROFILE', profile });

  const notice = document.getElementById('profSaveNotice') || document.getElementById('saveNotice');
  if (notice) {
    notice.style.display = 'inline';
    setTimeout(() => { if (notice) notice.style.display = 'none'; }, 3000);
  }
});

// ── Event Delegation for Pending Job Actions (No inline onclick) ──────────────

document.addEventListener('click', async (e) => {
  const jarvis = e.target.closest('.btn-jarvis-copy, .btn-jarvis-paste');
  if (jarvis) {
    const group = jarvis.closest('.q-group');
    const field = group.querySelector('textarea.q-input');
    const status = group.querySelector('.q-suggestion-note');
    if (!field || !status) return;
    const job = jarvis.dataset.jobid;
    const question = field.dataset.label;
    try {
      if (jarvis.matches('.btn-jarvis-copy')) {
        const packet = JSON.stringify({ type: 'job-agent-question', job, question });
        try {
          await navigator.clipboard.writeText(packet);
        } catch {
          window.prompt('Copy this text, then ask JARVIS to read the application question.', packet);
        }
        status.textContent = 'Say “Jarvis, read the application question.”';
      } else {
        let copied;
        try {
          copied = await navigator.clipboard.readText();
        } catch {
          copied = window.prompt('Paste the draft copied by JARVIS.');
        }
        const draft = JSON.parse(copied || 'null');
        if (draft?.type !== 'job-agent-draft' || draft.job !== job || draft.question !== question ||
            typeof draft.answer !== 'string' || !draft.answer.trim() || draft.answer.length > 4000) {
          throw new Error('The clipboard does not contain a draft for this question.');
        }
        const current = [...document.querySelectorAll('.btn-jarvis-paste')].find(button =>
          button.dataset.jobid === job && button.closest('.q-group')?.querySelector('textarea.q-input')?.dataset.label === question);
        const target = current?.closest('.q-group');
        const targetField = target?.querySelector('textarea.q-input');
        if (!targetField) throw new Error('This question is no longer open.');
        if (targetField.value.trim() && targetField.value !== draft.answer &&
            !window.confirm('Replace the current draft for this question?')) return;
        targetField.value = draft.answer;
        targetField.dispatchEvent(new Event('input', { bubbles: true }));
        target.querySelector('.q-suggestion-note').textContent = 'Draft filled. Review it before applying.';
      }
    } catch (error) {
      status.textContent = error.message;
    }
    return;
  }

  const store = e.target.closest('.btn-store-answer');
  if (store) {
    const group = store.closest('.q-group');
    const field = group.querySelector('.q-input');
    const answer = field ? field.value.trim() : [...group.querySelectorAll('.q-choice-input:checked')].map(input => input.value);
    const status = group.querySelector('[role="status"]');
    if (!answer.length) {
      status.textContent = 'Answer this question before saving.';
      (field || group.querySelector('.q-choice-input'))?.focus();
      return;
    }
    store.disabled = true;
    try {
      const result = await sendDashboardMessage({ type: 'SAVE_PROFILE_ANSWER', jobId: store.dataset.jobid, label: store.dataset.label, answer });
      if (!result?.ok) throw new Error(result?.error || 'Could not save the answer.');
      status.textContent = 'Saved to candidate profile.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      store.disabled = false;
    }
    return;
  }
  const loadChoices = e.target.closest('.btn-load-choices');
  if (loadChoices) {
    const status = loadChoices.nextElementSibling;
    loadChoices.disabled = true;
    status.textContent = 'Opening the application and reading its options…';
    try {
      await loadGreenhouseChoices(loadChoices.dataset.jobid);
      status.textContent = 'Choices loaded.';
      await loadState();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      loadChoices.disabled = false;
    }
    return;
  }

  // Draft a question answer from a learned answer or the candidate profile and
  // resume. The suggestion stays editable and never submits by itself.
  const suggestBtn = e.target.closest('.btn-suggest-answer');
  if (suggestBtn) {
    const { ji, qi, label, answerkey, jobid, title, company, platform } = suggestBtn.dataset;
    const fields = [...document.querySelectorAll(`[data-ji="${ji}"][data-qi="${qi}"]`)];
    const select = fields.find(field => field.tagName === 'SELECT');
    const options = select
      ? [...select.options].map(option => option.value).filter(Boolean)
      : fields.filter(field => field.type === 'checkbox').map(field => field.value);
    const status = document.getElementById(`pending-suggestion-${ji}-${qi}`);
    const staleError = fields.find(field => field.matches('input, textarea') &&
      /^\[(?:ollama unavailable|gemini error|no gemini_api_key|mock answer)/i.test(field.value || ''));
    if (staleError) {
      staleError.value = '';
      staleError.dispatchEvent(new Event('input', { bubbles: true }));
    }
    suggestBtn.disabled = true;
    suggestBtn.textContent = 'Generating…';
    if (status) status.textContent = 'Preparing a draft for you to review…';
    try {
      const { apState } = await chrome.storage.local.get('apState');
      const jobContext = (apState?.pendingJobs || []).find(job => job.id === jobid)?.jobContext || '';
      const result = await sendDashboardMessage({
        type: 'SUGGEST_PENDING_ANSWER', question: label, questionKey: answerkey, options, platform,
        jobId: jobid, jobTitle: title, company,
        jobContext,
      });
      if (!result?.ok) throw new Error(result?.error || 'Could not generate a suggestion.');
      const answer = String(result.answer ?? '').trim();
      let optionNeedsReview = false;
      if (select) {
        const normalizeChoice = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const match = [...select.options].find(option =>
          option.value && normalizeChoice(option.value) === normalizeChoice(answer)
        );
        if (match) {
          select.value = match.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        } else optionNeedsReview = true;
      } else if (fields.some(field => field.type === 'checkbox')) {
        const normalizeChoice = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const normalizedAnswers = answer.toLowerCase().split(/[,;\n]/).map(normalizeChoice);
        const matched = fields.filter(field => normalizedAnswers.includes(normalizeChoice(field.value)));
        matched.forEach(field => { field.checked = true; });
        optionNeedsReview = !matched.length;
      } else {
        const field = fields.find(item => item.matches('input, textarea'));
        if (field) {
          field.value = answer;
          field.dispatchEvent(new Event('input', { bubbles: true }));
          field.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      if (status) status.textContent = optionNeedsReview
        ? `${result.source}: ${answer} (review and select an available option)`
        : `Draft from ${result.source}; review before saving.`;
    } catch (error) {
      if (status) status.textContent = error.message || 'Suggestion failed.';
    } finally {
      suggestBtn.disabled = false;
      suggestBtn.textContent = 'Suggest answer';
    }
    return;
  }

  // Save & Apply Now clicked
  const saveBtn = e.target.closest('.btn-save-pending');
  if (saveBtn) {
    const ji = saveBtn.dataset.ji;
    const jobId = saveBtn.dataset.jobid;

    const pendingFields = [...document.querySelectorAll(`[data-ji="${ji}"]`)];
    const failedDraft = pendingFields.find(input => input.matches('.q-input') &&
      /\[(?:ollama unavailable|gemini error|no gemini_api_key|mock answer)/i.test(input.value || ''));
    if (failedDraft) {
      const status = document.getElementById(`pending-suggestion-${ji}-${failedDraft.dataset.qi}`);
      failedDraft.focus();
      if (status) status.textContent = 'This is an AI service error, not an answer. Clear it or try Suggest answer again before saving.';
      return;
    }

    const answers = {};
    pendingFields.forEach(input => {
      const label = input.dataset.label;
      if (!label) return;
      if (input.type === 'checkbox') {
        if (input.checked) (answers[label] ||= []).push(input.value);
      } else if (input.value) {
        answers[label] = input.value;
      }
    });

    saveBtn.disabled = true;
    saveBtn.textContent = '⏳ Retrying...';

    // Retry in this pending job's tab when it is still open; don't pick an
    // unrelated first Indeed/Internshala tab from the browser's tab list.
    const { apState } = await chrome.storage.local.get('apState');
    const retryJob = (apState?.pendingJobs || []).find(job => job.id === jobId);
    const tabs = await chrome.tabs.query({});
    const jobTab = retryJob?.url
      ? tabs.find(tab => samePageUrl(tab.url, retryJob.url))
      : null;
    const targetTabId = jobTab?.id || apState?.tabId;

    const notice = document.getElementById(`pending-saved-${ji}`);
    try {
      const result = await sendDashboardMessage({
        type: 'SAVE_ANSWERS',
        jobId,
        answers,
        reuseAnswers: pendingFields.some(field => field.matches('.q-reuse-answers') && field.checked),
        platform: detectPlatformFromUrl(retryJob?.url),
        tabId: targetTabId,
      });
      if (!result?.ok) throw new Error(result?.error || 'Could not save these answers.');
      if (notice) notice.textContent = 'Answers approved. Reopening the application…';
    } catch (error) {
      if (notice) notice.textContent = error.message;
      saveBtn.disabled = false;
      saveBtn.textContent = 'Approve & Apply →';
    }
    if (notice) notice.style.display = 'block';
    setTimeout(loadState, 1000);
    return;
  }

  // Skip pending job clicked
  const skipBtn = e.target.closest('.btn-skip-pending');
  if (skipBtn) {
    if (!window.confirm('Move this application from Pending to Skipped?')) return;
    const jobId = skipBtn.dataset.jobid;
    const { apState } = await chrome.storage.local.get('apState');
    if (!apState) return;

    const job = (apState.pendingJobs || []).find(j => j.id === jobId);
    const pending = (apState.pendingJobs || []).filter(j => j.id !== jobId);
    const skipped = [...(apState.skippedJobs || []), { ...job, reason: 'Skipped from dashboard' }];

    await writeDashboardStorage({ apState: { ...apState, pendingJobs: pending, skippedJobs: skipped } });
    loadState();
  }
});

// Refresh pending data after editing is finished, rather than while a select
// menu is open. The delay lets the browser finish committing the chosen option
// and lets a Save button click proceed before cards are refreshed.
let pendingRefreshTimer;
document.getElementById('pendingList').addEventListener('focusout', () => {
  clearTimeout(pendingRefreshTimer);
  pendingRefreshTimer = setTimeout(loadState, 700);
});

const formAnswerSearch = document.getElementById('formAnswerSearch');
const formAnswerList = document.getElementById('formAnswerList');
const formAnswerStatus = document.getElementById('formAnswerStatus');
const formAnswerEditor = document.getElementById('formAnswerEditor');
const formAnswerValue = document.getElementById('formAnswerValue');
const formAnswerLabel = document.getElementById('formAnswerLabel');
const formAnswerQuestion = document.getElementById('formAnswerQuestion');
const formAnswerNewQuestion = document.getElementById('formAnswerNewQuestion');
const formAnswerSubmit = formAnswerEditor.querySelector('button[type="submit"]');
const formAnswerSuggest = document.getElementById('formAnswerSuggest');
const formAnswerDraftLength = document.getElementById('formAnswerDraftLength');
const formAnswerDraftStatus = document.getElementById('formAnswerDraftStatus');
const formAnswerDraft = document.getElementById('formAnswerDraft');
const formAnswerDraftText = document.getElementById('formAnswerDraftText');
let formAnswerDraftRevision = 0;
let editingFormAnswer = null;
let formAnswerEntries = [];
let savingFormAnswer = false;

function renderFormAnswers() {
  const filter = formAnswerSearch.value.trim().toLowerCase();
  const matches = formAnswerEntries.filter(({ label, answer }) =>
    label.toLowerCase().includes(filter) || answer.toLowerCase().includes(filter));
  formAnswerList.replaceChildren();
  if (!matches.length) {
    const empty = document.createElement('li');
    empty.textContent = filter ? 'No answers match your search.' : 'Add an answer here or save one during Fill this form.';
    formAnswerList.append(empty);
    return;
  }

  for (const entry of matches) {
    const row = document.createElement('li');
    const question = document.createElement('strong');
    question.textContent = entry.label;
    const answer = document.createElement('p');
    answer.textContent = entry.answer;
    const actions = document.createElement('div');
    actions.className = 'form-answer-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn btn-ghost';
    edit.textContent = 'Edit';
    edit.setAttribute('aria-label', `Edit answer to ${entry.label}`);
    edit.addEventListener('click', () => {
      openFormAnswerEditor(entry);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-ghost';
    remove.textContent = 'Delete';
    remove.setAttribute('aria-label', `Delete answer to ${entry.label}`);
    remove.addEventListener('click', () => {
      if (!savingFormAnswer && window.confirm(`Delete the saved answer to “${entry.label}”?`)) {
        mutateFormAnswer(entry, 'DELETE_FORM_REVIEW_ANSWER');
      }
    });
    actions.append(edit, remove);
    row.append(question, answer, actions);
    formAnswerList.append(row);
  }
}

async function loadFormAnswers() {
  const data = await chrome.storage.local.get([key, 'formReviewAnswerBank']);
  if ((data[key]?.id || 'local') !== dashboardAccountId) return;
  formAnswerEntries = (data.formReviewAnswerBank || []).filter(entry =>
    typeof entry?.label === 'string' && typeof entry?.answer === 'string');
  renderFormAnswers();
}

function openFormAnswerEditor(entry = null) {
  if (savingFormAnswer) return;
  clearFormAnswerDraft();
  editingFormAnswer = entry;
  formAnswerNewQuestion.hidden = !!entry;
  formAnswerLabel.disabled = !!entry;
  formAnswerLabel.value = '';
  formAnswerQuestion.hidden = !entry;
  formAnswerQuestion.textContent = entry?.label || '';
  formAnswerValue.value = entry?.answer || '';
  formAnswerSubmit.textContent = entry ? 'Save changes' : 'Save answer';
  formAnswerEditor.hidden = false;
  formAnswerStatus.textContent = '';
  (entry ? formAnswerValue : formAnswerLabel).focus();
}

function closeFormAnswerEditor() {
  clearFormAnswerDraft();
  editingFormAnswer = null;
  formAnswerEditor.hidden = true;
  formAnswerValue.value = '';
  formAnswerSearch.focus();
}

async function mutateFormAnswer(entry, type, answer) {
  if (savingFormAnswer) return;
  savingFormAnswer = true;
  formAnswerStatus.textContent = '';
  const submit = formAnswerEditor.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const result = await sendDashboardMessage({ type, label: entry.label, previousAnswer: entry.answer, answer });
    if (!result?.ok) throw new Error(result?.error || 'Could not update this answer.');
    if (type === 'ADD_FORM_REVIEW_ANSWER') {
      formAnswerSearch.value = '';
    }
    if (editingFormAnswer === entry || type === 'ADD_FORM_REVIEW_ANSWER') closeFormAnswerEditor();
    await loadFormAnswers();
    const messages = {
      ADD_FORM_REVIEW_ANSWER: 'Answer added.',
      EDIT_FORM_REVIEW_ANSWER: 'Answer updated.',
      DELETE_FORM_REVIEW_ANSWER: 'Answer deleted.',
    };
    formAnswerStatus.textContent = messages[type];
  } catch (error) {
    await loadFormAnswers();
    formAnswerStatus.textContent = error.message;
  } finally {
    savingFormAnswer = false;
    submit.disabled = false;
  }
}

function clearFormAnswerDraft() {
  formAnswerDraftRevision++;
  formAnswerDraft.hidden = true;
  formAnswerDraftText.textContent = '';
  formAnswerDraftStatus.textContent = '';
  formAnswerSuggest.disabled = false;
}

async function suggestFormAnswer() {
  if (savingFormAnswer || formAnswerSuggest.disabled || formAnswerEditor.hidden) return;
  const question = (editingFormAnswer?.label || formAnswerLabel.value).trim();
  if (!question) {
    formAnswerDraftStatus.textContent = 'Enter a question first.';
    formAnswerLabel.focus();
    return;
  }
  clearFormAnswerDraft();
  const revision = formAnswerDraftRevision;
  formAnswerSuggest.disabled = true;
  formAnswerDraftStatus.textContent = 'Drafting from your candidate profile…';
  try {
    const response = await sendDashboardMessage({
      type: 'SUGGEST_PENDING_ANSWER', draftForOpenForm: true, platform: 'open_form', question,
      maxLength: formAnswerValue.maxLength, draftLength: formAnswerDraftLength.value,
    });
    if (revision !== formAnswerDraftRevision) return;
    const answer = typeof response?.answer === 'string' ? response.answer.trim() : '';
    if (!response?.ok) {
      formAnswerDraftStatus.textContent = typeof response?.error === 'string'
        ? response.error.slice(0, 300) : 'Could not generate a draft. Try again.';
    } else if (!answer || /needs[ _]review|\bplease confirm\b|\b(?:insufficient|not enough) (?:information|context)\b|\[[^\]]+\]/i.test(answer)) {
      formAnswerDraftStatus.textContent = 'Add relevant details to your profile or enter your answer directly.';
    } else if (answer.length > formAnswerValue.maxLength) {
      formAnswerDraftStatus.textContent = 'The draft exceeds the answer limit. Try again or enter a shorter answer.';
    } else {
      formAnswerDraftText.textContent = answer;
      formAnswerDraft.hidden = false;
      formAnswerDraftStatus.textContent = '';
    }
  } catch {
    if (revision === formAnswerDraftRevision) formAnswerDraftStatus.textContent = 'Could not reach the answer service. Try again.';
  } finally {
    if (revision === formAnswerDraftRevision) formAnswerSuggest.disabled = false;
  }
}

formAnswerLabel.addEventListener('input', clearFormAnswerDraft);
formAnswerSuggest.addEventListener('click', suggestFormAnswer);
formAnswerDraftLength.addEventListener('change', clearFormAnswerDraft);
document.getElementById('formAnswerUseDraft').addEventListener('click', () => {
  if (savingFormAnswer || formAnswerDraft.hidden) return;
  formAnswerValue.value = formAnswerDraftText.textContent;
  clearFormAnswerDraft();
  formAnswerDraftStatus.textContent = 'Review the draft before saving.';
  formAnswerValue.focus();
});

document.getElementById('formAnswerAdd').addEventListener('click', () => openFormAnswerEditor());
formAnswerSearch.addEventListener('input', renderFormAnswers);
formAnswerEditor.addEventListener('submit', event => {
  event.preventDefault();
  if (formAnswerEditor.hidden) return;
  if (editingFormAnswer) mutateFormAnswer(editingFormAnswer, 'EDIT_FORM_REVIEW_ANSWER', formAnswerValue.value);
  else mutateFormAnswer({ label: formAnswerLabel.value }, 'ADD_FORM_REVIEW_ANSWER', formAnswerValue.value);
});
document.getElementById('formAnswerCancel').addEventListener('click', () => {
  if (!savingFormAnswer) closeFormAnswerEditor();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.formReviewAnswerBank && currentTab === 'form-answers') loadFormAnswers();
});

// ── Tab Navigation ────────────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab;
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.tab').forEach(tab => tab.setAttribute('aria-pressed', String(tab === btn)));

    ['applied', 'pending', 'skipped', 'profile', 'form-answers'].forEach(t => {
      const el = document.getElementById(`tab-${t}`);
      if (el) el.classList.toggle('hidden', t !== currentTab);
    });

    if (currentTab === 'profile') loadProfileEditor();
    if (currentTab === 'form-answers') loadFormAnswers();
  });
});

// ── Global Header Buttons ─────────────────────────────────────────────────────

document.getElementById('btnStartAP').addEventListener('click', async () => {
  const { apState } = await chrome.storage.local.get('apState');
  if (apState?.phase === 'paused_captcha' || apState?.phase === 'paused_manual') {
    const btn = document.getElementById('btnStartAP');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Submitting...'; }
    await sendDashboardMessage({ type: 'RESUME_AUTOPILOT' });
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

  const res = await sendDashboardMessage({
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
  await sendDashboardMessage({ type: 'STOP_AUTOPILOT' });
  loadState();
});

document.getElementById('btnOpenApp').addEventListener('click', () => {
  window.open('http://localhost:3000', '_blank');
});

// ── State Loader & Live Updates ───────────────────────────────────────────────

async function loadState() {
  try {
    const resp = await sendDashboardMessage({ type: 'GET_STATE' });
    if (resp?.state && resp.account?.id === dashboardAccountId) renderState(resp.state);
  } catch {
    const storage = await chrome.storage.local.get(['apState', key]);
    if ((storage[key]?.id || 'local') === dashboardAccountId && (storage.apState || linkedPendingId)) {
      renderState(storage.apState || {});
    }
  }
}

chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === 'AP_STATE' && msg.accountId === dashboardAccountId) renderState(msg.state);
});

setInterval(loadState, 2000);

// ── Helpers ───────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function formatQuestionLabel(label, index) {
  const value = String(label || '').trim();
  if (!value || /^(custom_question|question|field)(?:[_-].*)?$/i.test(value)) {
    return `Required application question ${index + 1}`;
  }
  return value;
}

function samePageUrl(left, right) {
  try {
    const a = new URL(left);
    const b = new URL(right);
    if (a.origin === b.origin && (/^jobs\.(?:eu\.)?lever\.co$/i.test(a.hostname) || a.hostname === 'jobs.ashbyhq.com')) {
      const postingPath = url => url.pathname.replace(/\/$/, '').replace(/\/(?:apply|application|thanks)$/, '');
      return postingPath(a) === postingPath(b);
    }
    return a.origin === b.origin && a.pathname.replace(/\/$/, '') === b.pathname.replace(/\/$/, '');
  } catch {
    return false;
  }
}

async function refreshPendingQuestionsFromOpenTabs(jobs) {
  for (const job of jobs) {
    if (!job?.id || !job.url || pendingQuestionRefreshes.has(job.id)) continue;
    pendingQuestionRefreshes.add(job.id);
    try {
      const tabs = await chrome.tabs.query({});
      const tab = tabs.find(candidate => samePageUrl(candidate.url, job.url));
      if (!tab) continue;

      const platform = detectPlatformFromUrl(job.url);
      const modal = await chrome.tabs.sendMessage(tab.id, { action: 'check_modal_open', platform });
      if (!modal?.open) continue;

      const result = await chrome.tabs.sendMessage(tab.id, { action: 'detect_unanswered_required' });
      if (!Array.isArray(result?.questions)) continue;

      const { apState } = await chrome.storage.local.get('apState');
      const pending = apState?.pendingJobs || [];
      const target = pending.find(candidate => candidate.id === job.id);
      if (!target) continue;
      const questions = result.questions.map(question => {
        if (question.options?.length) return question;
        return (target.questions || []).find(previous => previous.label === question.label && previous.options?.length) || question;
      });
      if (JSON.stringify(target.questions || []) === JSON.stringify(questions)) continue;

      await writeDashboardStorage({
        apState: {
          ...apState,
          pendingJobs: pending.map(candidate => candidate.id === job.id
            ? { ...candidate, questions, status: candidate.status === 'discovered' && questions.length ? 'pending' : candidate.status }
            : candidate),
        },
      });
    } catch {
      // The tab may not have the extension content script loaded yet.
    } finally {
      // Keep refreshing while the user fills the still-open form; a one-time
      // attempt can otherwise freeze an incomplete Pending question list.
      setTimeout(() => pendingQuestionRefreshes.delete(job.id), 4000);
    }
  }
}

async function loadGreenhouseChoices(jobId) {
  const { apState } = await chrome.storage.local.get('apState');
  const job = apState?.pendingJobs?.find(candidate => candidate.id === jobId);
  if (!job?.url) throw new Error('This pending listing has no saved link.');
  const url = new URL(job.url);
  if (url.protocol !== 'https:' || !/(^|\.)greenhouse\.io$/i.test(url.hostname)) {
    throw new Error('The saved link is outside Greenhouse.');
  }
  if (apState.running) throw new Error('Stop Auto-Pilot before loading choices.');
  pendingQuestionRefreshes.add(jobId);
  try {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find(candidate => samePageUrl(candidate.url, url.href)) ||
      await chrome.tabs.create({ url: url.href, active: false });
    let opened = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        const current = await chrome.tabs.get(tab.id);
        if (samePageUrl(current.url, url.href)) {
          const form = await chrome.tabs.sendMessage(tab.id, { action: 'check_modal_open', platform: 'greenhouse' });
          if (form?.open && String(form.jobId) === String(jobId)) {
            const result = await chrome.tabs.sendMessage(tab.id, { action: 'detect_unanswered_required' });
            const choices = (result?.questions || []).filter(question => question.options?.length);
            if (!choices.length) throw new Error('Greenhouse did not expose any choices. Open the form and select them there.');
            const { apState: latest } = await chrome.storage.local.get('apState');
            if (latest.running) throw new Error('Auto-Pilot started while choices were loading.');
            await writeDashboardStorage({ apState: {
              ...latest,
              pendingJobs: latest.pendingJobs.map(candidate => candidate.id === jobId
                ? { ...candidate, questions: (candidate.questions || []).map(question =>
                  choices.find(choice => choice.label.replace(/\s*\*$/, '').trim() === question.label.replace(/\s*\*$/, '').trim()) || question) }
                : candidate),
            } });
            return;
          }
          if (!form?.open && !opened) {
            const result = await chrome.tabs.sendMessage(tab.id, { action: 'click_apply_btn', platform: 'greenhouse' });
            opened = result?.clicked === true;
          }
        }
      } catch (error) {
        if (!/receiving end does not exist/i.test(error.message)) throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    throw new Error('The matching Greenhouse form did not open. Open it in the job tab, then try again.');
  } finally {
    pendingQuestionRefreshes.delete(jobId);
  }
}

function preparePendingQuestions(questions) {
  const consumed = new Set();
  const prepared = [];

  questions.forEach((question, index) => {
    if (consumed.has(index)) return;
    const options = (question.options || []).map(value => String(value).trim()).filter(Boolean);
    const optionKeys = options.map(value => value.toLowerCase()).sort();
    const isLegacyCheckboxChoice = question.type === 'checkbox' && optionKeys.length > 1 &&
      optionKeys.includes(String(question.label || '').trim().toLowerCase());

    if (!isLegacyCheckboxChoice) {
      prepared.push(question);
      return;
    }

    const matching = [];
    questions.forEach((candidate, candidateIndex) => {
      const candidateKeys = (candidate.options || []).map(value => String(value).trim().toLowerCase()).sort();
      if (!consumed.has(candidateIndex) && candidate.type === 'checkbox' &&
          candidateKeys.length === optionKeys.length && candidateKeys.every((value, i) => value === optionKeys[i]) &&
          optionKeys.includes(String(candidate.label || '').trim().toLowerCase())) {
        matching.push(candidateIndex);
      }
    });

    if (matching.length < 2) {
      prepared.push(question);
      return;
    }

    matching.forEach(matchingIndex => consumed.add(matchingIndex));
    prepared.push({
      ...question,
      label: 'Choose the option(s) that apply',
      answerKey: question.label,
      type: 'checkbox_group',
      options,
    });
  });

  return prepared;
}

function isJobSite(url = '') {
  return url.includes('indeed.') || url.includes('linkedin.com') ||
         url.includes('naukri.com') || url.includes('internshala.com') ||
         url.includes('greenhouse.io') || url.includes('lever.co') || url.includes('wellfound.com') || url.includes('jobs.ashbyhq.com') || url.includes('instahyre.com/');
}

function detectPlatformFromUrl(url = '') {
  if (url.includes('linkedin.com'))    return 'linkedin';
  if (url.includes('naukri.com'))      return 'naukri';
  if (url.includes('indeed.'))         return 'indeed';
  if (url.includes('internshala.com')) return 'internshala';
  if (url.includes('wellfound.com'))   return 'wellfound';
  if (url.includes('greenhouse.io'))   return 'greenhouse';
  if (url.includes('lever.co'))        return 'lever';
  if (url.includes('jobs.ashbyhq.com')) return 'ashby';
  if (url.includes('instahyre.com/'))   return 'instahyre';
  return 'generic';
}

// ── Initialize ────────────────────────────────────────────────────────────────
loadState();
loadProfileEditor();

})().catch(error => console.warn("Could not open Job Agent dashboard", error));
