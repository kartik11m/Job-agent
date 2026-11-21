/**
 * Job Agent Companion — Background Service Worker (Manifest V3)
 *
 * Responsibilities:
 *  1. On install/startup: load profile from API → cache in chrome.storage.local
 *  2. Periodic refresh every 5 minutes while browser is open
 *  3. Respond to messages from popup.js and content.js requesting cached profile
 *  4. Track last-seen tab URLs to know which platform the user is on
 */

const API_BASE = 'http://localhost:8000/api/v1';
const PROFILE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function fetchProfile() {
  try {
    const res = await fetch(`${API_BASE}/profile`, {
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data;
  } catch {
    return null;
  }
}

async function fetchApiHealth() {
  try {
    const res = await fetch(`${API_BASE.replace('/api/v1', '')}/health`, {
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function refreshCache() {
  const profile = await fetchProfile();
  const healthy = await fetchApiHealth();
  const now = Date.now();

  await chrome.storage.local.set({
    cachedProfile: profile,
    cacheTimestamp: now,
    apiHealthy: healthy,
  });

  // Notify any open popup that the cache is fresh
  try {
    chrome.runtime.sendMessage({
      type: 'CACHE_REFRESHED',
      payload: { profile, healthy, timestamp: now },
    });
  } catch {
    // No popup open — ignore
  }

  return { profile, healthy };
}

// ─── Alarm-based periodic refresh ────────────────────────────────────────────

chrome.alarms.create('profileRefresh', { periodInMinutes: 5 });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'profileRefresh') {
    refreshCache();
  }
});

// ─── On install / startup ────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(async () => {
  console.log('[JobAgent] Extension installed — priming cache');
  await refreshCache();
});

chrome.runtime.onStartup.addListener(async () => {
  console.log('[JobAgent] Browser started — priming cache');
  await refreshCache();
});

// ─── Message handler ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const { type } = message;

  if (type === 'GET_PROFILE') {
    chrome.storage.local.get(['cachedProfile', 'cacheTimestamp', 'apiHealthy']).then(
      ({ cachedProfile, cacheTimestamp, apiHealthy }) => {
        const age = Date.now() - (cacheTimestamp || 0);
        const stale = age > PROFILE_TTL_MS;

        if (stale || !cachedProfile) {
          // Refresh and return fresh data
          refreshCache().then(({ profile, healthy }) => {
            sendResponse({ profile, healthy });
          });
        } else {
          sendResponse({ profile: cachedProfile, healthy: apiHealthy });
        }
      }
    );
    return true; // Keep channel open for async sendResponse
  }

  if (type === 'FORCE_REFRESH') {
    refreshCache().then(({ profile, healthy }) => {
      sendResponse({ profile, healthy });
    });
    return true;
  }

  if (type === 'LOG_AUTOFILL') {
    // Record autofill event for the audit trail — fire and forget
    const { platform, fieldCount } = message.payload || {};
    console.log(`[JobAgent] Autofill dispatched on ${platform}: ${fieldCount} fields`);
    sendResponse({ ok: true });
    return false;
  }

  if (type === 'PING') {
    sendResponse({ pong: true, ts: Date.now() });
    return false;
  }
});

// ─── Tab tracking (know which platform the user is viewing) ──────────────────

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    const url = tab.url;
    let platform = null;

    if (url.includes('greenhouse.io')) platform = 'greenhouse';
    else if (url.includes('lever.co')) platform = 'lever';
    else if (url.includes('linkedin.com')) platform = 'linkedin';
    else if (url.includes('myworkdayjobs.com')) platform = 'workday';

    if (platform) {
      chrome.storage.local.set({ activePlatform: platform, activeTabId: tabId });
    }
  }
});
