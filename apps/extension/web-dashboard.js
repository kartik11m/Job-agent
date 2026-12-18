// Announce the inbox URL only to the top-level Job Agent dashboard.
if (window.top === window && ['http://localhost:3000', 'http://127.0.0.1:3000'].includes(location.origin)) {
  const announce = () => window.postMessage({
    type: 'job-agent-inbox-ready', accountScoped: true,
    url: chrome.runtime.getURL('dashboard.html'),
  }, location.origin);
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.type === 'job-agent-inbox-request') announce();
    if (/^\/applications\/?$/.test(location.pathname) && event.data?.type === 'job-agent-chrome-account') {
      const { requestId, action, token, accountId, profile } = event.data;
      const reply = result => window.postMessage({ type: 'job-agent-chrome-account-result', requestId, ...result }, location.origin);
      chrome.runtime.sendMessage({ type: action === 'activate' ? 'ACTIVATE_CHROME_ACCOUNT' : 'CHROME_ACCOUNT_STATUS',
        token, accountId, profile }).then(reply, () => reply({ ok: false }));
    }
    if (/^\/analytics\/?$/.test(location.pathname) && event.data?.type === 'job-agent-request-pending-chart') {
      const { requestId } = event.data;
      const reply = result => window.postMessage({
        type: 'job-agent-pending-chart', requestId, ...result,
      }, location.origin);
      chrome.runtime.sendMessage({ type: 'EXPORT_CHROME_PENDING_CHART', accountId: event.data.accountId }).then(
        reply, () => reply({ ok: false }),
      );
    }
    if (/^\/applications\/?$/.test(location.pathname) && event.data?.type === 'job-agent-chrome-auto-sync') {
      const { action, requestId, token } = event.data;
      if (!['enable', 'disable', 'status'].includes(action)) return;
      const reply = result => window.postMessage({ type: 'job-agent-chrome-auto-sync-result', requestId, ...result }, location.origin);
      chrome.runtime.sendMessage({ type: 'CHROME_AUTO_SYNC_CONTROL', action, token, accountId: event.data.accountId }).then(reply, () => reply({ ok: false }));
    }
    if (/^\/applications\/?$/.test(location.pathname) && event.data?.type === 'job-agent-request-chrome-applied') {
      const { requestId } = event.data;
      const reply = result => window.postMessage({ type: 'job-agent-chrome-applied', requestId, ...result }, location.origin);
      chrome.runtime.sendMessage({ type: 'EXPORT_CHROME_APPLIED', accountId: event.data.accountId }).then(reply, () => reply({ ok: false }));
    }
    if (/^\/jobs\/?$/.test(location.pathname) && event.data?.type === 'job-agent-ranked-control') {
      const { action, requestId } = event.data;
      if (!['status', 'pause', 'resume'].includes(action)) return;
      chrome.runtime.sendMessage({ type: 'RANKED_QUEUE_CONTROL', action, accountId: event.data.accountId }).then(
        result => window.postMessage({ type: 'job-agent-ranked-status', requestId, ...result }, location.origin),
        () => window.postMessage({ type: 'job-agent-ranked-status', requestId, ok: false, error: 'Reload Job Agent in Chrome and refresh this page.' }, location.origin),
      );
    }
    if (/^\/jobs\/?$/.test(location.pathname) && event.data?.type === 'job-agent-start-ranked-jobs') {
      const { requestId, jobs } = event.data;
      chrome.runtime.sendMessage({ type: 'START_RANKED_GREENHOUSE', jobs, accountId: event.data.accountId }).then(
        result => window.postMessage({ type: 'job-agent-ranked-jobs-result', requestId, ...result }, location.origin),
        () => window.postMessage({ type: 'job-agent-ranked-jobs-result', requestId, ok: false, error: 'Reload Job Agent in Chrome Extensions and refresh this page.' }, location.origin),
      );
    }
  });
  announce();
}

// A fresh, unguessable token is supplied by JARVIS for each queue session.
const jarvisSession = location.origin === 'http://localhost:3000' &&
  location.pathname === '/applications' && window.top === window &&
  /^#jarvis=(\d{1,5}):([A-Za-z0-9_-]{43})$/.exec(location.hash);
if (jarvisSession) {
  history.replaceState(null, '', location.pathname + location.search);
  const endpoint = `http://127.0.0.1:${jarvisSession[1]}/${jarvisSession[2]}`;
  const send = message => chrome.runtime.sendMessage(message);
  async function pollJarvis() {
    try {
      const response = await fetch(endpoint, {cache: 'no-store'});
      if (!response.ok) return;
      const command = await response.json();
      if (command) {
        let result;
        try {
          result = await send({...command, type: 'JARVIS_QUEUE'});
          if (result?.ok && command.action === 'draft') {
            const {question, jobId, jobTitle, company, platform} = result;
            const draft = await send({type: 'SUGGEST_PENDING_ANSWER', question: question.label,
              questionKey: question.answerKey || question.label, options: question.options, jobId, jobTitle, company, platform});
            result = {ok: true, answer: draft?.ok && !/^\[/.test(draft.answer || '') ? draft.answer : null};
          }
          if (result?.ok && command.action === 'submit') {
            result = await send({type: 'SAVE_ANSWERS', jobId: result.jobId, tabId: result.tabId,
              platform: result.platform, answers: command.answers, reuseAnswers: false, voiceReview: true});
          }
        } catch {
          result = {ok: false};
        }
        await fetch(endpoint, {method: 'POST', body: JSON.stringify({...result, request: command.request})});
      }
      setTimeout(pollJarvis, 500);
    } catch {
      // The voice session closed.
    }
  }
  pollJarvis();
}
