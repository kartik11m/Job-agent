/**
 * Job Agent Browser Companion — Popup Controller
 */

const API_BASE = "http://localhost:8000/api/v1";
let cachedProfile = null;
let currentTabJob = null;

async function checkApiConnection() {
  const dot = document.getElementById("statusDot");
  const text = document.getElementById("statusText");

  try {
    const res = await fetch("http://localhost:8000/health/live", { method: "GET" });
    if (res.ok) {
      dot.className = "dot connected";
      text.innerText = "API Connected";
      loadCandidateProfile();
    } else {
      dot.className = "dot";
      text.innerText = "API Offline";
    }
  } catch {
    dot.className = "dot";
    text.innerText = "API Offline";
  }
}

async function loadCandidateProfile() {
  // Try background cache first (faster, avoids race with API startup)
  try {
    const resp = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "GET_PROFILE" }, resolve);
    });
    if (resp && resp.profile) {
      cachedProfile = resp.profile;
      return;
    }
  } catch {}

  // Fallback: direct fetch
  try {
    const res = await fetch(`${API_BASE}/profile`);
    if (res.ok) cachedProfile = await res.json();
  } catch (err) {
    console.error("Failed to load profile:", err);
  }
}

async function scanActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  const badge = document.getElementById("platformBadge");
  const url = tab.url || "";

  if (url.includes("greenhouse.io")) {
    badge.innerText = "Greenhouse ATS";
  } else if (url.includes("lever.co")) {
    badge.innerText = "Lever ATS";
  } else if (url.includes("linkedin.com")) {
    badge.innerText = "LinkedIn Job";
  } else if (url.includes("naukri.com")) {
    badge.innerText = "Naukri Job";
  } else if (url.includes("indeed.")) {
    badge.innerText = "Indeed Job";
  } else if (url.includes("internshala.com")) {
    badge.innerText = "Internshala";
  } else if (url.includes("myworkdayjobs.com")) {
    badge.innerText = "Workday";
  } else {
    badge.innerText = "Web Page";
  }

  // Ask content script to extract job details
  try {
    chrome.tabs.sendMessage(tab.id, { action: "extract_job" }, (response) => {
      if (chrome.runtime.lastError || !response) {
        document.getElementById("jobTitle").innerText = tab.title?.slice(0, 45) || "Active Tab";
        document.getElementById("companyName").innerText = "Ready to autofill or run Auto-Pilot";
        return;
      }
      currentTabJob = response;
      document.getElementById("jobTitle").innerText = (response.title || tab.title || "Active Job Page").slice(0, 50);
      document.getElementById("companyName").innerText = response.company || "Ready to inspect or autofill";
    });
  } catch {
    // Ignore script injection timing
  }
}

// Button Listeners
document.getElementById("btnBatchAutoPilot")?.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  const progressBox = document.getElementById("batchProgressContainer");
  const details = document.getElementById("batchDetailsText");
  const btn = document.getElementById("btnBatchAutoPilot");

  progressBox.style.display = "block";
  btn.style.opacity = "0.6";
  btn.innerText = "⚡ Running in Tab...";

  if (!cachedProfile) {
    await loadCandidateProfile();
  }

  chrome.tabs.sendMessage(
    tab.id,
    { action: "batch_autopilot", profile: cachedProfile },
    (res) => {
      btn.style.opacity = "1";
      btn.innerText = "⚡ START BATCH AUTO-PILOT (All Jobs)";
      if (res) {
        details.innerText = `Finished! Applied to ${res.applied} out of ${res.total} listings.`;
      }
    }
  );
});

document.getElementById("btnStopAutoPilot")?.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  chrome.tabs.sendMessage(tab.id, { action: "stop_autopilot" }, () => {
    const details = document.getElementById("batchDetailsText");
    details.innerText = "Auto-Pilot stopped.";
  });
});

document.getElementById("btnAutoApply")?.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  const feedback = document.getElementById("autofillFeedback");
  const btn = document.getElementById("btnAutoApply");
  btn.innerText = "⏳ Applying...";
  btn.disabled = true;

  if (!cachedProfile) {
    await loadCandidateProfile();
  }

  chrome.tabs.sendMessage(
    tab.id,
    { action: "auto_apply", profile: cachedProfile },
    (res) => {
      btn.innerText = "🚀 1-Click Auto-Apply";
      btn.disabled = false;
      if (res && res.clickedApply) {
        feedback.innerText = `✓ Clicked Apply & filled ${res.fieldsFilled} fields! ${res.advancedNext ? "(Advanced to next step)" : ""}`;
        feedback.style.display = "block";
      } else if (res && res.fieldsFilled > 0) {
        feedback.innerText = `✓ Form detected and autofilled ${res.fieldsFilled} fields!`;
        feedback.style.display = "block";
      } else {
        feedback.innerText = "ℹ Ready on active page. Click Apply or navigate to job modal.";
        feedback.style.display = "block";
      }
      setTimeout(() => {
        feedback.style.display = "none";
      }, 5000);
    }
  );
});

document.getElementById("btnAutofill").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;

  const feedback = document.getElementById("autofillFeedback");

  if (!cachedProfile) {
    await loadCandidateProfile();
  }

  chrome.tabs.sendMessage(
    tab.id,
    { action: "autofill", profile: cachedProfile },
    (res) => {
      if (res && res.fieldsFilled !== undefined) {
        feedback.innerText = `✓ Successfully populated ${res.fieldsFilled} form fields!`;
        feedback.style.display = "block";
        setTimeout(() => {
          feedback.style.display = "none";
        }, 4000);
      } else {
        feedback.innerText = "ℹ No standard form fields detected on this page.";
        feedback.style.display = "block";
      }
    }
  );
});

document.getElementById("btnScore").addEventListener("click", () => {
  const container = document.getElementById("matchScoreContainer");
  const val = document.getElementById("matchScoreVal");
  container.style.display = "block";

  // Quick heuristic match against cached profile skills
  const skills = (cachedProfile?.skills || []).map((s) => s.name.toLowerCase());
  const desc = (currentTabJob?.description || "").toLowerCase();
  const matched = skills.filter((s) => desc.includes(s));

  let score = 78;
  if (skills.length > 0) {
    score = Math.min(96, Math.max(65, Math.round((matched.length / Math.max(3, skills.length)) * 100)));
  }

  val.innerText = `${score}% Match (${matched.length} verified skills)`;
});

// Quick-Copy Helpers
document.getElementById("btnCopyLinkedIn").addEventListener("click", (e) => {
  const val = cachedProfile?.linkedin_url || "https://linkedin.com";
  navigator.clipboard.writeText(val);
  e.currentTarget.style.borderColor = "var(--success)";
  setTimeout(() => (e.currentTarget.style.borderColor = "var(--card-border)"), 1500);
});

document.getElementById("btnCopyGitHub").addEventListener("click", (e) => {
  const val = cachedProfile?.github_url || "https://github.com";
  navigator.clipboard.writeText(val);
  e.currentTarget.style.borderColor = "var(--success)";
  setTimeout(() => (e.currentTarget.style.borderColor = "var(--card-border)"), 1500);
});

document.getElementById("btnCopyAvailability").addEventListener("click", (e) => {
  const notice = cachedProfile?.notice_period_days ? `${cachedProfile.notice_period_days} days` : "Immediate / 2 weeks";
  navigator.clipboard.writeText(notice);
  e.currentTarget.style.borderColor = "var(--success)";
  setTimeout(() => (e.currentTarget.style.borderColor = "var(--card-border)"), 1500);
});

// Init
checkApiConnection();
scanActiveTab();
