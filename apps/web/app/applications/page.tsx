"use client";

import type { ChromeAppliedJob } from "@/lib/api";
import { ExtensionInbox } from "@/components/ExtensionInbox";
import { useEffect, useState, useCallback, useId, useRef } from "react";
import {
  api,
  ApplicationItem,
  ApplicationListResponse,
  ApplicationStats,
  ActionRequiredItem,
  InterviewEventItem,
} from "@/lib/api";

const boardStages = [
  { id: "review", title: "Needs review", statuses: ["manual_required"] },
  { id: "prep", title: "Prepared and pending", statuses: ["prepared", "pending_approval"] },
  { id: "submitted", title: "Submitted", statuses: ["submitted", "submitting"] },
  { id: "interview", title: "Interviewing", statuses: ["interviewing"] },
  { id: "decision", title: "Offers and decisions", statuses: ["offered", "rejected", "failed", "cancelled"] },
];
const boardPageSize = 6;
const trackerStatuses = [
  ["prepared", "Prepared"], ["pending_approval", "Pending approval"], ["manual_required", "Needs review"],
  ["submitted", "Submitted"], ["interviewing", "Interviewing"], ["offered", "Offered"],
  ["rejected", "Rejected"], ["cancelled", "Cancelled"], ["failed", "Failed"],
];

function jobLabel(app: ApplicationItem) {
  const title = app.job_title?.replace(/\s+(?:recruiter recently active|posted \d+ (?:hours?|days?|weeks?|months?) ago).*$/i, "").trim();
  return title || `Application #${app.id.slice(0, 8)}`;
}

function employerLabel(app: ApplicationItem) {
  return app.company_name?.replace(/\s+PROMOTED\b.*$/i, "").trim();
}

function statusBadge(status: string) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    prepared: { label: "Prepared", color: "#245584", bg: "rgba(56, 189, 248, 0.12)" },
    pending_approval: { label: "Pending Approval", color: "#80500b", bg: "rgba(245, 158, 11, 0.12)" },
    submitting: { label: "Submitting…", color: "#653897", bg: "rgba(168, 85, 247, 0.12)" },
    submitted: { label: "Submitted", color: "#236344", bg: "rgba(34, 197, 94, 0.12)" },
    interviewing: { label: "Interviewing", color: "#653897", bg: "rgba(168, 85, 247, 0.15)" },
    offered: { label: "Offered", color: "#785118", bg: "rgba(234, 179, 8, 0.15)" },
    rejected: { label: "Rejected", color: "#a3343a", bg: "rgba(239, 68, 68, 0.12)" },
    failed: { label: "Failed ✕", color: "#a3343a", bg: "rgba(239, 68, 68, 0.12)" },
    cancelled: { label: "Cancelled", color: "#526879", bg: "rgba(148, 163, 184, 0.12)" },
    manual_required: { label: "Needs review", color: "#8f365d", bg: "rgba(236, 72, 153, 0.12)" },
  };
  const s = map[status] ?? { label: status, color: "#526879", bg: "rgba(148, 163, 184, 0.12)" };
  return (
    <span
      style={{
        fontSize: "0.75rem",
        fontWeight: 700,
        color: s.color,
        background: s.bg,
        border: `1px solid ${s.color}40`,
        padding: "3px 10px",
        borderRadius: "999px",
        textTransform: "uppercase",
        letterSpacing: "0.03em",
      }}
    >
      {s.label}
    </span>
  );
}

export default function ApplicationsPage() {
  const [workspace, setWorkspace] = useState<"inbox" | "tracker">("inbox");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [statusError, setStatusError] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [chromeAccount, setChromeAccount] = useState<{ id: string; label: string }>();
  const [activeChromeAccount, setActiveChromeAccount] = useState<{ id: string; label: string }>();
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [chromeAccountMessage, setChromeAccountMessage] = useState("");
  const accountMatches = !!chromeAccount && chromeAccount.id === activeChromeAccount?.id;

  useEffect(() => {
    let active = true;
    function receive(event: MessageEvent) {
      if (event.source === window && event.origin === location.origin &&
          event.data?.type === "job-agent-chrome-account-result" && event.data.ok && event.data.account) {
        setActiveChromeAccount(event.data.account);
      }
    }
    function check() {
      window.postMessage({ type: "job-agent-chrome-account", action: "status" }, location.origin);
    }
    api.getChromeAccount().then(account => { if (active) setChromeAccount(account); })
      .catch(() => { if (active) setChromeAccountMessage("Sign in again to connect your Chrome account."); });
    window.addEventListener("message", receive);
    window.addEventListener("focus", check);
    check();
    return () => {
      active = false;
      window.removeEventListener("message", receive);
      window.removeEventListener("focus", check);
    };
  }, []);

  async function connectChromeAccount() {
    if (!chromeAccount || switchingAccount) return;
    setSwitchingAccount(true);
    setChromeAccountMessage("");
    try {
      const [{ token }, profile] = await Promise.all([
        api.createChromeSyncToken(), api.getProfile().catch(() => undefined),
      ]);
      const requestId = crypto.randomUUID();
      await new Promise<void>((resolve, reject) => {
        function finish() {
          clearTimeout(timer);
          window.removeEventListener("message", receive);
        }
        function receive(event: MessageEvent) {
          if (event.source !== window || event.origin !== location.origin ||
              event.data?.type !== "job-agent-chrome-account-result" || event.data.requestId !== requestId) return;
          finish();
          if (event.data.ok && event.data.account?.id === chromeAccount?.id) resolve();
          else reject(new Error(event.data.error || "Could not connect Chrome. Reload the Job Agent extension and this page."));
        }
        const timer = window.setTimeout(() => {
          finish();
          reject(new Error("Reload Job Agent in Chrome Extensions, refresh this page, and try again."));
        }, 10000);
        window.addEventListener("message", receive);
        window.postMessage({
          type: "job-agent-chrome-account", action: "activate", accountId: chromeAccount?.id,
          requestId, token, profile,
        }, location.origin);
      });
      setChromeAccountMessage("Chrome is using this account.");
    } catch (error) {
      setChromeAccountMessage(error instanceof Error ? error.message : "Could not switch Chrome accounts.");
    } finally {
      setSwitchingAccount(false);
    }
  }

  const [autoSync, setAutoSync] = useState({ enabled: false, reconnect: false, lastSync: null as number | null });
  const [connectingSync, setConnectingSync] = useState(false);
  const lastAutoSync = useRef<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [stats, setStats] = useState<ApplicationStats | null>(null);
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [actionItems, setActionItems] = useState<ActionRequiredItem[]>([]);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [lanePages, setLanePages] = useState<Record<string, number>>({});
  const [laneResults, setLaneResults] = useState<Record<string, ApplicationListResponse>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [answeringAppId, setAnsweringAppId] = useState<string | null>(null);

  // Interview modal states
  const [schedulingAppId, setSchedulingAppId] = useState<string | null>(null);
  const [roundName, setRoundName] = useState("Recruiter Screening");
  const [roundType, setRoundType] = useState("screening");
  const [scheduledAt, setScheduledAt] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [interviewerNames, setInterviewerNames] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [interviewNotes, setInterviewNotes] = useState("");
  const [schedulingLoading, setSchedulingLoading] = useState(false);

  const latestRequest = useRef(0);
  useEffect(() => {
    function readLocation() {
      const url = new URL(window.location.href);
      const pending = url.searchParams.get("pending");
      const id = pending ? null : url.searchParams.get("application");
      setPendingId(pending);
      setFocusedId(id);
      setWorkspace(!pending && (id || url.hash === "#tracker") ? "tracker" : "inbox");
      if (id) setViewMode("list");
    }
    readLocation();
    window.addEventListener("hashchange", readLocation);
    window.addEventListener("popstate", readLocation);
    return () => {
      window.removeEventListener("hashchange", readLocation);
      window.removeEventListener("popstate", readLocation);
    };
  }, []);

  function openWorkspace(tab: "inbox" | "tracker") {
    const url = new URL(window.location.href);
    url.searchParams.delete("application");
    url.searchParams.delete("pending");
    url.hash = tab;
    window.history.replaceState(null, "", url);
    setFocusedId(null);
    setPendingId(null);
    setStatusMessage("");
    setStatusError("");
    setWorkspace(tab);
  }

  const loadData = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    setError("");
    try {
      if (focusedId) {
        const app = await api.getApplication(focusedId);
        if (request === latestRequest.current) setApplications([app]);
        return;
      }
      const rows = viewMode === "list"
        ? api.listApplications({ status: activeTab === "all" ? undefined : activeTab, search, page })
        : Promise.resolve(null);
      const lanes = viewMode === "kanban" ? Promise.all(boardStages
        .filter(stage => activeTab === "all" || stage.statuses.includes(activeTab))
        .map(async stage => [stage.id, await api.listApplications({
          status: activeTab === "all" ? stage.statuses.join(",") : activeTab,
          search, page: lanePages[stage.id] || 1, page_size: boardPageSize,
        })] as const)) : Promise.resolve([]);
      const [statsData, appData, actionsData, laneData] = await Promise.all([
        api.getApplicationStats(), rows, api.listActionRequired("pending"), lanes,
      ]);
      if (request !== latestRequest.current) return;
      setStats(statsData);
      if (appData) {
        setApplications(appData.items);
        setTotal(appData.total);
      }
      setLaneResults(Object.fromEntries(laneData));
      setActionItems(actionsData);
    } catch (e: unknown) {
      if (request === latestRequest.current) setError(e instanceof Error ? e.message : "Failed to load applications");
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [activeTab, page, search, viewMode, lanePages, focusedId]);

  useEffect(() => {
    if (workspace === "tracker") void loadData();
  }, [loadData, workspace]);

  useEffect(() => {
    if (workspace !== "tracker" || !accountMatches || !chromeAccount) return;
    function receive(event: MessageEvent) {
      if (event.source !== window || event.origin !== location.origin ||
          event.data?.type !== "job-agent-chrome-auto-sync-result" || !event.data.ok ||
          event.data.accountId !== chromeAccount?.id) return;
      const { enabled, reconnect, lastSync } = event.data;
      setAutoSync({ enabled, reconnect, lastSync });
      if (lastSync && lastSync !== lastAutoSync.current) {
        lastAutoSync.current = lastSync;
        void loadData();
      }
    }
    const check = () => window.postMessage({ type: "job-agent-chrome-auto-sync", action: "status", accountId: chromeAccount?.id }, location.origin);
    window.addEventListener("message", receive);
    check();
    const interval = window.setInterval(check, 5000);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("message", receive);
    };
  }, [workspace, loadData, accountMatches, chromeAccount]);

  async function changeAutoSync(enable: boolean) {
    if (!accountMatches || !chromeAccount) return;
    setConnectingSync(true);
    setSyncMessage("");
    try {
      const token = enable ? (await api.createChromeSyncToken()).token : undefined;
      const requestId = crypto.randomUUID();
      await new Promise<void>((resolve, reject) => {
        function finish() {
          window.clearTimeout(timer);
          window.removeEventListener("message", receive);
        }
        const timer = window.setTimeout(() => {
          finish();
          reject(new Error("Reload Job Agent in Chrome Extensions, refresh this page, and try again."));
        }, 5000);
        function receive(event: MessageEvent) {
          if (event.source !== window || event.origin !== location.origin ||
              event.data?.type !== "job-agent-chrome-auto-sync-result" || event.data.requestId !== requestId) return;
          finish();
          if (event.data.ok && event.data.accountId === chromeAccount?.id) resolve();
          else reject(new Error("Chrome sync could not be updated. Reload the extension and try again."));
        }
        window.addEventListener("message", receive);
        window.postMessage({ type: "job-agent-chrome-auto-sync", action: enable ? "enable" : "disable", token, accountId: chromeAccount.id, requestId }, location.origin);
      });
      setSyncMessage(enable ? "Automatic sync enabled. Existing Applied jobs will be imported too." : "Automatic sync turned off.");
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "Could not update automatic sync.");
    } finally {
      setConnectingSync(false);
    }
  }

  async function syncChromeApplied() {
    if (!accountMatches || !chromeAccount) return;
    setSyncing(true);
    setSyncMessage("Reading Applied jobs from Chrome…");
    let imported = 0;
    try {
      const requestId = crypto.randomUUID();
      const reply = await new Promise<{ records: ChromeAppliedJob[]; unavailable: number }>((resolve, reject) => {
        const finish = () => {
          window.clearTimeout(timer);
          window.removeEventListener("message", receive);
        };
        const timer = window.setTimeout(() => {
          finish();
          reject(new Error("Reload Job Agent in Chrome Extensions, refresh this page, and try again."));
        }, 5000);
        function receive(event: MessageEvent) {
          if (event.source !== window || event.origin !== location.origin ||
              event.data?.type !== "job-agent-chrome-applied" || event.data.requestId !== requestId) return;
          finish();
          if (event.data.ok && event.data.accountId === chromeAccount?.id && Array.isArray(event.data.records)) resolve(event.data);
          else reject(new Error("Chrome could not read the Applied list. Reload Job Agent and try again."));
        }
        window.addEventListener("message", receive);
        window.postMessage({ type: "job-agent-request-chrome-applied", requestId, accountId: chromeAccount.id }, location.origin);
      });
      let existing = 0;
      let needsReview = 0;
      let unavailable = reply.unavailable || 0;
      for (let index = 0; index < reply.records.length; index += 100) {
        setSyncMessage(`Syncing ${index} of ${reply.records.length} records…`);
        const result = await api.importChromeApplied(reply.records.slice(index, index + 100), chromeAccount.id);
        imported += result.imported;
        existing += result.existing;
        needsReview += result.needs_review;
        unavailable += result.invalid;
      }
      setSyncMessage(`Added ${imported} · Already tracked ${existing}${needsReview ? ` · Needs review ${needsReview}` : ""}${unavailable ? ` · Unavailable ${unavailable}` : ""}`);
      await loadData();
    } catch (error) {
      setSyncMessage(`${imported ? `Added ${imported} before sync stopped. ` : ""}${error instanceof Error ? error.message : "Chrome sync failed. Try again."}`);
      if (imported) await loadData();
    } finally {
      setSyncing(false);
    }
  }

  const handleApproveApp = async (id: string) => {
    try {
      await api.approveApplication(id);
      loadData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Failed to approve application");
    }
  };

  const handleCancelApp = async (id: string) => {
    if (!confirm("Are you sure you want to cancel this application?")) return;
    try {
      await api.cancelApplication(id);
      loadData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Failed to cancel application");
    }
  };

  const handleStatusTransition = async (id: string, newStatus: string) => {
    try {
      await api.updateApplicationStatus(id, newStatus);
      loadData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Failed to update status");
    }
  };

  async function saveFocusedStatus(event: React.FormEvent<HTMLFormElement>, app: ApplicationItem) {
    event.preventDefault();
    const newStatus = new FormData(event.currentTarget).get("status");
    if (statusSaving || typeof newStatus !== "string" || newStatus === app.status) return;
    setStatusSaving(true);
    setStatusMessage("");
    setStatusError("");
    try {
      const updated = await api.updateApplicationStatus(app.id, newStatus);
      setApplications(rows => rows.map(row => row.id === updated.id ? {
        ...row, status: updated.status, submitted_at: updated.submitted_at, updated_at: updated.updated_at,
      } : row));
      setStatusMessage("Status updated.");
    } catch {
      setStatusError("Could not update the status. Try again.");
    } finally {
      setStatusSaving(false);
    }
  }

  const handleScheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulingAppId || !scheduledAt) {
      alert("Please specify date and time for the interview.");
      return;
    }
    try {
      setSchedulingLoading(true);
      await api.scheduleInterview(schedulingAppId, {
        round_name: roundName,
        round_type: roundType,
        scheduled_at: new Date(scheduledAt).toISOString(),
        duration_minutes: durationMinutes,
        interviewer_names: interviewerNames.trim() || null,
        meeting_url: meetingUrl.trim() || null,
        notes: interviewNotes.trim() || null,
        status: "scheduled",
      });
      setSchedulingAppId(null);
      // Reset form
      setRoundName("Recruiter Screening");
      setScheduledAt("");
      setInterviewerNames("");
      setMeetingUrl("");
      setInterviewNotes("");
      loadData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Failed to log interview round");
    } finally {
      setSchedulingLoading(false);
    }
  };

  const tabs = [
    { id: "all", label: "All" },
    { id: "prepared", label: "Prepared", count: stats?.prepared },
    { id: "pending_approval", label: "Pending", count: stats?.pending_approval },
    { id: "submitted", label: "Submitted", count: stats?.submitted },
    { id: "interviewing", label: "Interviewing", count: stats?.interviewing },
    { id: "offered", label: "Offered", count: stats?.offered },
    { id: "manual_required", label: "Needs review", count: stats?.manual_required },
  ];

  const kanbanStages = boardStages.filter(stage => laneResults[stage.id]).map(stage => ({
    ...stage, ...laneResults[stage.id],
  }));

  return (
    <div className="dashboard-surface applications-surface">
    <div className="page-container">
      <header className="applications-header">
        <h1>Applications</h1>
        <p>Review answers, track submissions, and log interviews.</p>
        <nav aria-label="Application workspace" className="applications-switch">
          <button type="button" className={`btn ${workspace === "inbox" ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={workspace === "inbox"} onClick={() => openWorkspace("inbox")}>Chrome inbox</button>
          <button type="button" className={`btn ${workspace === "tracker" ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={workspace === "tracker"} onClick={() => openWorkspace("tracker")}>Web tracker</button>
        </nav>
      </header>
      <div className="glass-card dashboard-section-title" style={{ padding: "1rem", marginBottom: "1rem" }}>
        <div>
          <h2 style={{ fontSize: "1.05rem" }}>Chrome application account</h2>
          <p>{activeChromeAccount ? `Active in Chrome: ${activeChromeAccount.label}` : "Chrome account connection unavailable."}</p>
          {!accountMatches && chromeAccount && <p>Connect {chromeAccount.label} to use its own Applied and Pending lists.</p>}
          <p role="status">{chromeAccountMessage}</p>
        </div>
        {chromeAccount && (!accountMatches || chromeAccount.id !== "local") &&
          <button type="button" className="btn btn-secondary" disabled={switchingAccount} onClick={connectChromeAccount}>
            {switchingAccount ? "Connecting…" : accountMatches ? "Refresh Chrome profile" : "Use this account in Chrome"}
          </button>}
      </div>
      {workspace === "inbox" ? <ExtensionInbox pendingId={pendingId} /> : <section aria-label="Web application tracker">
      {focusedId ? <div className="dashboard-section-title">
        <h2>Tracked application</h2>
        <button type="button" className="btn btn-secondary" onClick={() => openWorkspace("tracker")}>View all applications</button>
      </div> : <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "2rem", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: "1.8rem", fontWeight: 800, margin: 0, color: "var(--foreground)" }}>
            Web tracker
          </h1>
          <p style={{ color: "var(--muted)", marginTop: 4, fontSize: "0.92rem" }}>
            Update stages and log interview rounds for jobs tracked in the web app.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {/* View Mode Toggle */}
          <div style={{ display: "flex", background: "rgba(255,255,255,0.06)", borderRadius: 8, padding: 3, border: "1px solid var(--card-border)" }}>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              style={{
                padding: "6px 12px",
                borderRadius: 6,
                border: "none",
                background: viewMode === "list" ? "rgba(56, 189, 248, 0.2)" : "transparent",
                color: viewMode === "list" ? "var(--primary)" : "var(--muted)",
                fontWeight: 600,
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              📋 List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              style={{
                padding: "6px 12px",
                borderRadius: 6,
                border: "none",
                background: viewMode === "kanban" ? "rgba(56, 189, 248, 0.2)" : "transparent",
                color: viewMode === "kanban" ? "var(--primary)" : "var(--muted)",
                fontWeight: 600,
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              🗂️ Kanban
            </button>
          </div>

          <a
            href={api.exportApplicationsCsvUrl()}
            download
            className="btn btn-secondary"
            style={{ fontSize: "0.82rem", padding: "8px 14px", textDecoration: "none" }}
          >
            📥 Export CSV
          </a>
        </div>
      </div>

      <div className="glass-card dashboard-section-title" style={{ padding: "1rem", marginBottom: "1rem" }}>
        <div>
          <h2 style={{ fontSize: "1.05rem" }}>Chrome application sync</h2>
          <p style={{ color: "var(--muted)" }}>
            {autoSync.reconnect ? "Reconnect automatic sync to keep importing new Applied jobs."
              : autoSync.enabled ? "New Applied jobs sync in the background, even when the tracker is closed."
              : "Enable automatic sync to import existing and future Applied jobs from this Chrome profile."}
          </p>
          {autoSync.lastSync && <p style={{ color: "var(--muted)" }}>Last synced {new Date(autoSync.lastSync).toLocaleString()}</p>}
          <p role="status">{syncMessage}</p>
        </div>
        <div className="applications-switch">
          <button type="button" className="btn btn-primary" disabled={connectingSync || !accountMatches}
            onClick={() => changeAutoSync(!autoSync.enabled || autoSync.reconnect)}>
            {connectingSync ? "Updating…" : autoSync.reconnect ? "Reconnect sync" : autoSync.enabled ? "Turn off automatic sync" : "Enable automatic sync"}
          </button>
          <button type="button" className="btn btn-secondary" disabled={syncing || connectingSync || !accountMatches} onClick={syncChromeApplied}>
            {syncing ? "Syncing…" : "Sync now"}
          </button>
        </div>
      </div>
      <form className="applications-search" onSubmit={event => {
        event.preventDefault();
        setPage(1);
        setLanePages({});
        setSearch(searchInput.trim());
      }}>
        <label htmlFor="application-search">Find a tracked application</label>
        <input id="application-search" value={searchInput} maxLength={160} onChange={event => setSearchInput(event.target.value)} placeholder="Role or company" />
        <button className="btn btn-primary">Search</button>
        {search && <button type="button" className="btn btn-secondary" onClick={() => { setSearch(""); setSearchInput(""); setPage(1); setLanePages({}); }}>Clear</button>}
      </form>
      {viewMode === "list" && !loading && !error && total > 0 && <nav aria-label="Application pages" className="dashboard-section-title applications-pagination">
        <span>Page {page} of {Math.ceil(total / 20)} · {total} applications</span>
        <div className="applications-switch">
          <button className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="btn btn-secondary" disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </nav>}
      {/* Action Required Banner */}
      {actionItems.length > 0 && (
        <div
          style={{
            background: "rgba(245, 158, 11, 0.1)",
            border: "1px solid rgba(245, 158, 11, 0.35)",
            borderRadius: 12,
            padding: "1rem 1.25rem",
            marginBottom: "1.5rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontWeight: 700, color: "#80500b", fontSize: "0.95rem" }}>
              ⚠️ {actionItems.length} Action{actionItems.length > 1 ? "s" : ""} Required
            </div>
            <div style={{ color: "var(--muted)", fontSize: "0.82rem", marginTop: 2 }}>
              Manual action or captcha check needed before submission can proceed.
            </div>
          </div>
        </div>
      )}

      {/* Stage filters */}
      {(
        <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.5rem", overflowX: "auto", paddingBottom: 4 }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              aria-pressed={activeTab === tab.id}
              onClick={() => { setPage(1); setLanePages({}); setActiveTab(tab.id); }}
              style={{
                padding: "6px 14px",
                borderRadius: 999,
                fontSize: "0.82rem",
                fontWeight: 600,
                border: "1px solid var(--card-border)",
                cursor: "pointer",
                background: activeTab === tab.id ? "var(--primary)" : "#f7fafc",
                color: activeTab === tab.id ? "#fff" : "var(--muted)",
                whiteSpace: "nowrap",
                transition: "all 0.15s ease",
              }}
            >
              {tab.label} {tab.count !== undefined ? `(${tab.count})` : ""}
            </button>
          ))}
        </div>
      )}

      </>}
      {error && (
        <div style={{ padding: "1rem", background: "rgba(239,68,68,0.1)", border: "1px solid #ef4444", borderRadius: 8, color: "#a3343a", marginBottom: "1rem" }}>
          ⚠️ {error}
        </div>
      )}

      {loading && (
        <div style={{ textAlign: "center", padding: "3rem", color: "var(--muted)" }}>
          Loading application pipeline…
        </div>
      )}

      {/* ─── KANBAN PIPELINE VIEW ─────────────────────────────────────────── */}
      {!loading && viewMode === "kanban" && (
        <div className="application-board">
          {kanbanStages.map((stage) => (
            <section key={stage.id} className="application-lane" aria-label={stage.title}>
              <header className="application-lane-heading">
                <h3>{stage.title}</h3>
                <span aria-label={`${stage.total} applications`}>{stage.total.toLocaleString()}</span>
              </header>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {stage.items.length === 0 ? (
                  <div className="application-lane-empty">
                    No applications in this stage
                  </div>
                ) : (
                  stage.items.map((app) => (
                    <article key={app.id} className="application-board-card">
                      <header>
                        <h4 title={app.job_title || undefined}>{jobLabel(app)}</h4>
                        {employerLabel(app) && <p title={app.company_name || undefined}>{employerLabel(app)}</p>}
                        {statusBadge(app.status)}
                      </header>
                      {app.match_score != null && (
                        <div style={{ fontSize: "0.75rem", color: "var(--primary)", fontWeight: 600 }}>
                          Match Score: {app.match_score}%
                        </div>
                      )}

                      {/* Scheduled Interviews count */}
                      {app.interviews && app.interviews.length > 0 && (
                        <div style={{ fontSize: "0.72rem", color: "#653897", background: "rgba(168, 85, 247, 0.12)", padding: "2px 6px", borderRadius: 4 }}>
                          🎯 {app.interviews.length} round{app.interviews.length > 1 ? "s" : ""} scheduled
                        </div>
                      )}

                      {/* Quick stage transition buttons */}
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                        {app.job_url && /^https?:\/\//i.test(app.job_url) && (
                          <a className="btn btn-secondary" href={app.job_url} target="_blank" rel="noopener noreferrer">Open listing</a>
                        )}
                        {app.status === "manual_required" && app.notes?.startsWith("Imported from Chrome.") && (
                          <button className="btn btn-secondary" onClick={() => handleStatusTransition(app.id, "submitted")}>Mark submitted</button>
                        )}
                        {app.status !== "interviewing" && app.status !== "offered" && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ fontSize: "0.7rem", padding: "3px 8px" }}
                            onClick={() => handleStatusTransition(app.id, "interviewing")}
                          >
                            🎯 Interview
                          </button>
                        )}
                        {app.status !== "offered" && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ fontSize: "0.7rem", padding: "3px 8px", color: "var(--success)" }}
                            onClick={() => handleStatusTransition(app.id, "offered")}
                          >
                            🎉 Offer
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ fontSize: "0.7rem", padding: "3px 8px" }}
                          onClick={() => setSchedulingAppId(app.id)}
                        >
                          + Log Round
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
              {stage.total > stage.page_size && (
                <nav className="application-lane-pages" aria-label={`${stage.title} pages`}>
                  <button type="button" className="btn btn-secondary" disabled={stage.page <= 1}
                    onClick={() => setLanePages(pages => ({ ...pages, [stage.id]: stage.page - 1 }))}>Previous</button>
                  <span>{stage.page} / {Math.ceil(stage.total / stage.page_size)}</span>
                  <button type="button" className="btn btn-secondary" disabled={stage.page * stage.page_size >= stage.total}
                    onClick={() => setLanePages(pages => ({ ...pages, [stage.id]: stage.page + 1 }))}>Next</button>
                </nav>
              )}
            </section>
          ))}
        </div>
      )}

      {/* ─── LIST VIEW ────────────────────────────────────────────────────── */}
      {!loading && !error && viewMode === "list" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {applications.length === 0 ? (
            <div className="glass-card" style={{ textAlign: "center", padding: "3rem", color: "var(--muted)" }}>
              <p>{search ? "No tracked roles or companies match that search." : "No tracked applications in this stage."}</p>
              <a href="/jobs">Find jobs to track</a>
            </div>
          ) : (
            applications.filter(app => !focusedId || app.id === focusedId).map((app) => (
              <div
                key={app.id}
                className="glass-card"
                style={{ padding: "1.25rem", borderRadius: 12 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--foreground)", overflowWrap: "anywhere" }}>
                        {jobLabel(app)}
                      </span>
                      {employerLabel(app) && <span>{employerLabel(app)}</span>}
                      {app.job_url && /^https?:\/\//i.test(app.job_url) &&
                        <a href={app.job_url} target="_blank" rel="noopener noreferrer">Open listing</a>}
                      {statusBadge(app.status)}
                      <span
                        style={{
                          fontSize: "0.72rem",
                          padding: "2px 8px",
                          borderRadius: 4,
                          background: "rgba(255,255,255,0.06)",
                          color: "var(--muted)",
                        }}
                      >
                        Mode: {app.application_mode}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 4 }}>
                      Created: {new Date(app.created_at).toLocaleDateString()}
                      {app.submitted_at && ` · Submitted: ${new Date(app.submitted_at).toLocaleDateString()}`}
                    </div>
                  </div>

                  {focusedId && <form className="applications-search" onSubmit={event => void saveFocusedStatus(event, app)}>
                    <label htmlFor="focused-application-status">Application status</label>
                    <select key={app.status} id="focused-application-status" name="status" defaultValue={app.status} disabled={statusSaving}>
                      {!trackerStatuses.some(([value]) => value === app.status) && <option value={app.status}>{app.status}</option>}
                      {trackerStatuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    <button className="btn btn-primary" disabled={statusSaving}>{statusSaving ? "Saving…" : "Save status"}</button>
                    <span role="status">{statusMessage}</span>
                    {statusError && <span role="alert">{statusError}</span>}
                  </form>}

                  {/* Actions */}
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: "0.78rem", padding: "5px 12px" }}
                      onClick={() => setSchedulingAppId(app.id)}
                    >
                      🎙️ Log Interview
                    </button>

                    {app.status === "manual_required" && app.notes?.startsWith("Imported from Chrome.") && (
                      <button className="btn btn-secondary" onClick={() => handleStatusTransition(app.id, "submitted")}>
                        Mark as submitted
                      </button>
                    )}

                    {app.status === "prepared" && (
                      <button
                        className="btn btn-primary"
                        style={{ fontSize: "0.78rem", padding: "5px 12px" }}
                        onClick={() => handleApproveApp(app.id)}
                      >
                        Approve &amp; Submit
                      </button>
                    )}

                    {app.status !== "interviewing" && app.status !== "offered" && app.status !== "cancelled" && (
                      <button
                        className="btn btn-secondary"
                        style={{ fontSize: "0.78rem", padding: "5px 12px" }}
                        onClick={() => handleStatusTransition(app.id, "interviewing")}
                      >
                        🎯 Move to Interview
                      </button>
                    )}

                    {app.status !== "offered" && (
                      <button
                        className="btn btn-secondary"
                        style={{ fontSize: "0.78rem", padding: "5px 12px", color: "var(--success)" }}
                        onClick={() => handleStatusTransition(app.id, "offered")}
                      >
                        🎉 Move to Offered
                      </button>
                    )}

                    {app.status !== "submitted" && app.status !== "cancelled" && (
                      <button
                        className="btn btn-secondary"
                        style={{ fontSize: "0.78rem", padding: "5px 12px", color: "#a3343a" }}
                        onClick={() => handleCancelApp(app.id)}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>

                {/* Scheduled Interviews Timeline */}
                {app.interviews && app.interviews.length > 0 && (
                  <div style={{ marginTop: "1rem", paddingTop: "0.75rem", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                    <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#653897", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                      <span>🎯</span> Scheduled Interview Rounds ({app.interviews.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {app.interviews.map((iv) => (
                        <div
                          key={iv.id}
                          style={{
                            background: "rgba(168, 85, 247, 0.08)",
                            border: "1px solid rgba(168, 85, 247, 0.25)",
                            borderRadius: 8,
                            padding: "10px 14px",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            flexWrap: "wrap",
                            gap: 8,
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--foreground)" }}>
                              {iv.round_name}
                              <span style={{ fontSize: "0.72rem", background: "rgba(255,255,255,0.08)", padding: "2px 6px", borderRadius: 4, marginLeft: 8, textTransform: "capitalize", color: "var(--muted)" }}>
                                {iv.round_type}
                              </span>
                            </div>
                            <div style={{ fontSize: "0.78rem", color: "var(--muted)", marginTop: 2 }}>
                              📅 {new Date(iv.scheduled_at).toLocaleString()} · ⏱️ {iv.duration_minutes} min
                              {iv.interviewer_names && ` · 👤 ${iv.interviewer_names}`}
                            </div>
                            {iv.notes && (
                              <div style={{ fontSize: "0.78rem", color: "var(--foreground)", marginTop: 4 }}>
                                📝 {iv.notes}
                              </div>
                            )}
                          </div>

                          <div style={{ display: "flex", gap: 8 }}>
                            {iv.meeting_url && (
                              <a
                                href={iv.meeting_url}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-primary"
                                style={{ fontSize: "0.75rem", padding: "4px 10px", textDecoration: "none" }}
                              >
                                🔗 Join Meeting
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Answers preview & review */}
                {app.answers && app.answers.length > 0 && (
                  <div style={{ marginTop: "1rem", borderTop: "1px solid var(--card-border)", paddingTop: "0.75rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>
                        AI Answers ({app.answers.length})
                      </span>
                      <button
                        className="btn btn-secondary"
                        style={{ fontSize: "0.75rem", padding: "2px 8px" }}
                        onClick={() => setAnsweringAppId(answeringAppId === app.id ? null : app.id)}
                      >
                        {answeringAppId === app.id ? "Hide Answers" : "Review Answers"}
                      </button>
                    </div>

                    {answeringAppId === app.id && (
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "0.75rem" }}>
                        {app.answers.map((ans) => (
                          <div
                            key={ans.id}
                            style={{
                              background: "rgba(255,255,255,0.03)",
                              border: "1px solid var(--card-border)",
                              borderRadius: 8,
                              padding: "0.75rem",
                            }}
                          >
                            <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--foreground)" }}>
                              Q: {ans.question_text}
                            </div>
                            <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 4, lineHeight: 1.5 }}>
                              {ans.answer_text || <em>No answer generated yet.</em>}
                            </div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.5rem" }}>
                              <span style={{ fontSize: "0.7rem", color: ans.approved ? "#236344" : "#f59e0b" }}>
                                {ans.approved ? "✓ Approved" : "⚠️ Pending Approval"}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ─── SCHEDULE INTERVIEW MODAL ─────────────────────────────────────── */}
      {schedulingAppId && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.75)",
            backdropFilter: "blur(6px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
          onClick={() => setSchedulingAppId(null)}
        >
          <div
            className="glass-card"
            style={{
              maxWidth: 520,
              width: "100%",
              padding: 24,
              maxHeight: "90vh",
              overflowY: "auto",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 700, margin: 0, color: "var(--foreground)" }}>
                🎙️ Log / Schedule Interview Round
              </h2>
              <button
                type="button"
                onClick={() => setSchedulingAppId(null)}
                style={{ background: "transparent", border: "none", color: "var(--muted)", fontSize: "1.2rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleScheduleInterview} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="form-group">
                <label>Round Name</label>
                <input
                  type="text"
                  placeholder="e.g. Recruiter Screening, Technical Round 1"
                  value={roundName}
                  onChange={(e) => setRoundName(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="form-group">
                  <label>Round Type</label>
                  <select value={roundType} onChange={(e) => setRoundType(e.target.value)}>
                    <option value="screening">Recruiter Screening</option>
                    <option value="technical">Technical / Coding</option>
                    <option value="system_design">System Architecture</option>
                    <option value="behavioral">Behavioral / Leadership</option>
                    <option value="executive">Executive / Final Round</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Duration (Minutes)</label>
                  <input
                    type="number"
                    min="15"
                    max="180"
                    step="15"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Date &amp; Time (Local)</label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label>Interviewer Names (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Jane Doe (Staff Engineer)"
                  value={interviewerNames}
                  onChange={(e) => setInterviewerNames(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Meeting URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://meet.google.com/... or Zoom link"
                  value={meetingUrl}
                  onChange={(e) => setMeetingUrl(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Preparation Notes &amp; Topics</label>
                <textarea
                  placeholder="Key projects to discuss, STAR method talking points, questions to ask..."
                  value={interviewNotes}
                  onChange={(e) => setInterviewNotes(e.target.value)}
                  rows={3}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSchedulingAppId(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={schedulingLoading}
                >
                  {schedulingLoading ? "Saving…" : "Save Interview Round"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </section>}
    </div>
    </div>
  );
}
