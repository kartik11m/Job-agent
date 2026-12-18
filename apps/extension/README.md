# Job Agent Browser Companion Extension

A **Manifest V3** Chrome extension that connects your browser directly to the local Job Agent API, giving you instant ATS match scoring, one-click form autofill, and LinkedIn-safe application assistance — all from verified profile data only.

---

## Supported Platforms

| Platform | Job Detection | Form Autofill | Match Score |
|---|---|---|---|
| Greenhouse and MyGreenhouse search | 🧪 (board, direct job page, `/jobs/{company}/{id}` results, and MyGreenhouse detail overlays) | 🧪 (verified profile fields; required file uploads or unanswered custom questions go to Pending) | ✅ |
| Lever.co | ✅ | ✅ | ✅ |
| LinkedIn Jobs | ✅ (read-only) | ⚠️ Manual-only badge | ✅ |
| Workday | ✅ | ✅ | ✅ |
| Wellfound | ✅ (current search results) | ✅ (Wellfound applications) | ⚠️ |

> **LinkedIn Policy**: The extension will never autofill LinkedIn forms. It shows a "Manual Only" badge in accordance with LinkedIn's Terms of Service.

---

## Installation (Developer Mode)

1. Make sure the **Job Agent API** is running locally:
   ```bash
   docker compose up -d
   # API available at http://localhost:8000
   ```

2. Open Chrome and navigate to `chrome://extensions`

3. Enable **Developer mode** (toggle in the top-right corner)

4. Click **"Load unpacked"**

5. Select the `apps/extension/` folder from this repository

6. The 🔵 Job Agent icon will appear in your Chrome toolbar

---

## Features

### 🟢 API Status Indicator
- Real-time health check to `http://localhost:8000/health`
- Green dot = connected; Red dot = offline
- Background service worker refreshes connection every 5 minutes

### 🪄 One-Click Autofill
- Reads your verified profile from the Job Agent API
- Fills only confirmed fields: name, email, phone, LinkedIn, GitHub, work authorization
- **Never injects hallucinated or unverified data**
- Each autofill event is logged for the Audit Trail

### ⚡ Heuristic ATS Match Score
- Extracts job requirements from the current page (title, description, required keywords)
- Compares against your profile skills using keyword intersection
- Displays a 0–100% match score with a colour-coded bar
- No AI call needed — runs entirely in the browser

### 📋 Quick-Copy Profile Snippets
- LinkedIn URL
- GitHub URL
- Availability / work authorization
- One click → clipboard

### 🔗 Dashboard Link
- Opens the full Job Agent dashboard at `http://localhost:3000`

---

## Architecture

```
apps/extension/
├── manifest.json      — MV3 manifest (permissions, host_permissions, background)
├── background.js      — Service worker: profile cache, alarm-based refresh, message bus
├── content.js         — Content script: job extraction + form autofill per platform
├── popup.html         — Extension popup UI (dark glass design)
└── popup.js           — Popup logic: health check, profile display, autofill dispatch
```

### Message Flow

```
popup.js  ──GET_PROFILE──►  background.js  ──fetch──►  API /api/v1/profile
          ◄──profile data──                ◄───────────

popup.js  ──AUTOFILL──►  content.js (via chrome.scripting.executeScript)
content.js fills form fields using verified profile data
```

---

## Security & Compliance

| Policy | Enforcement |
|---|---|
| **Zero hallucination** | Only verified DB profile fields are injected into forms |
| **LinkedIn manual-only** | Extension shows a warning badge; autofill is blocked on linkedin.com |
| **No CAPTCHA bypass** | Extension never attempts to solve or interact with CAPTCHA widgets |
| **Local-only API** | Extension only communicates with `localhost:8000` — no external data egress |
| **Host permissions** | Scoped to: greenhouse.io, lever.co, linkedin.com, myworkdayjobs.com, localhost |

---

## Development

The extension requires no build step — it's vanilla JS with the Chrome Extensions API.

To reload after editing:
1. Go to `chrome://extensions`
2. Click the 🔄 reload button on the Job Agent Companion card
3. Refresh any open job listing tab

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Red API status dot | Start the API: `docker compose up api` |
| Autofill fills nothing | Complete your profile (≥80%) in the dashboard first |
| Extension not appearing | Ensure you loaded `apps/extension/` (not a parent folder) |
| Score always 0% | Job page may not have detectable requirements in the DOM |
