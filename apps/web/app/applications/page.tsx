"use client";

import { useEffect, useState, useCallback, useId } from "react";
import {
  api,
  ApplicationItem,
  ApplicationStats,
  ActionRequiredItem,
  InterviewEventItem,
} from "@/lib/api";

function statusBadge(status: string) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    prepared: { label: "Prepared", color: "#38bdf8", bg: "rgba(56, 189, 248, 0.12)" },
    pending_approval: { label: "Pending Approval", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.12)" },
    submitting: { label: "Submitting…", color: "#a855f7", bg: "rgba(168, 85, 247, 0.12)" },
    submitted: { label: "Submitted ✓", color: "#22c55e", bg: "rgba(34, 197, 94, 0.12)" },
    interviewing: { label: "Interviewing 🎯", color: "#a855f7", bg: "rgba(168, 85, 247, 0.15)" },
    offered: { label: "Offered 🎉", color: "#eab308", bg: "rgba(234, 179, 8, 0.15)" },
    rejected: { label: "Rejected", color: "#ef4444", bg: "rgba(239, 68, 68, 0.12)" },
    failed: { label: "Failed ✕", color: "#ef4444", bg: "rgba(239, 68, 68, 0.12)" },
    cancelled: { label: "Cancelled", color: "#94a3b8", bg: "rgba(148, 163, 184, 0.12)" },
    manual_required: { label: "Manual Action", color: "#ec4899", bg: "rgba(236, 72, 153, 0.12)" },
  };
  const s = map[status] ?? { label: status, color: "#94a3b8", bg: "rgba(148, 163, 184, 0.12)" };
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
  const [stats, setStats] = useState<ApplicationStats | null>(null);
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [actionItems, setActionItems] = useState<ActionRequiredItem[]>([]);
  const [activeTab, setActiveTab] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [statsData, appData, actionsData] = await Promise.all([
        api.getApplicationStats(),
        api.listApplications({ status: activeTab === "all" ? undefined : activeTab }),
        api.listActionRequired("pending"),
      ]);
      setStats(statsData);
      setApplications(appData.items);
      setActionItems(actionsData);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load applications");
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
    { id: "manual_required", label: "Action Req", count: stats?.manual_required },
  ];

  // Group applications for Kanban view
  const kanbanStages = [
    {
      id: "prep",
      title: "Prepared & Pending",
      color: "#38bdf8",
      items: applications.filter((a) => ["prepared", "pending_approval"].includes(a.status)),
    },
    {
      id: "sub",
      title: "Submitted",
      color: "#22c55e",
      items: applications.filter((a) => ["submitted", "submitting"].includes(a.status)),
    },
    {
      id: "interview",
      title: "Interviewing",
      color: "#a855f7",
      items: applications.filter((a) => a.status === "interviewing"),
    },
    {
      id: "offer",
      title: "Offers & Decisions",
      color: "#eab308",
      items: applications.filter((a) => ["offered", "rejected"].includes(a.status)),
    },
    {
      id: "manual",
      title: "Manual Action Required",
      color: "#ec4899",
      items: applications.filter((a) => a.status === "manual_required"),
    },
  ];

  return (
    <main className="page-container">
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "2rem", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: "1.8rem", fontWeight: 800, margin: 0, color: "var(--foreground)" }}>
            Application Pipeline &amp; Timeline
          </h1>
          <p style={{ color: "var(--muted)", marginTop: 4, fontSize: "0.92rem" }}>
            Automated submissions, AI answer review, interview schedules, and pipeline tracking.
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
            <div style={{ fontWeight: 700, color: "#f59e0b", fontSize: "0.95rem" }}>
              ⚠️ {actionItems.length} Action{actionItems.length > 1 ? "s" : ""} Required
            </div>
            <div style={{ color: "var(--muted)", fontSize: "0.82rem", marginTop: 2 }}>
              Manual action or captcha check needed before submission can proceed.
            </div>
          </div>
        </div>
      )}

      {/* Tab Filter (List View Only) */}
      {viewMode === "list" && (
        <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.5rem", overflowX: "auto", paddingBottom: 4 }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "6px 14px",
                borderRadius: 999,
                fontSize: "0.82rem",
                fontWeight: 600,
                border: "1px solid var(--card-border)",
                cursor: "pointer",
                background: activeTab === tab.id ? "var(--primary)" : "rgba(13, 19, 34, 0.6)",
                color: activeTab === tab.id ? "#090d16" : "var(--muted)",
                whiteSpace: "nowrap",
                transition: "all 0.15s ease",
              }}
            >
              {tab.label} {tab.count !== undefined ? `(${tab.count})` : ""}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div style={{ padding: "1rem", background: "rgba(239,68,68,0.1)", border: "1px solid #ef4444", borderRadius: 8, color: "#ef4444", marginBottom: "1rem" }}>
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
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, alignItems: "start" }}>
          {kanbanStages.map((stage) => (
            <div
              key={stage.id}
              className="glass-card"
              style={{
                padding: "16px 14px",
                background: "rgba(13, 19, 34, 0.7)",
                borderRadius: 12,
                minHeight: 280,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, borderBottom: "1px solid rgba(255,255,255,0.06)", paddingBottom: 8 }}>
                <span style={{ fontWeight: 700, fontSize: "0.88rem", color: stage.color }}>
                  {stage.title}
                </span>
                <span style={{ fontSize: "0.72rem", background: "rgba(255,255,255,0.06)", padding: "2px 7px", borderRadius: 999, fontWeight: 700 }}>
                  {stage.items.length}
                </span>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {stage.items.length === 0 ? (
                  <div style={{ fontSize: "0.78rem", color: "rgba(255,255,255,0.25)", textAlign: "center", padding: "24px 0" }}>
                    No applications
                  </div>
                ) : (
                  stage.items.map((app) => (
                    <div
                      key={app.id}
                      style={{
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.08)",
                        borderRadius: 8,
                        padding: 12,
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                        <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--foreground)", fontFamily: "monospace" }}>
                          #{app.id.slice(0, 8)}
                        </span>
                        {statusBadge(app.status)}
                      </div>

                      {app.match_score !== undefined && (
                        <div style={{ fontSize: "0.75rem", color: "var(--primary)", fontWeight: 600 }}>
                          Match Score: {app.match_score}%
                        </div>
                      )}

                      {/* Scheduled Interviews count */}
                      {app.interviews && app.interviews.length > 0 && (
                        <div style={{ fontSize: "0.72rem", color: "#a855f7", background: "rgba(168, 85, 247, 0.12)", padding: "2px 6px", borderRadius: 4 }}>
                          🎯 {app.interviews.length} round{app.interviews.length > 1 ? "s" : ""} scheduled
                        </div>
                      )}

                      {/* Quick stage transition buttons */}
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                        {app.status !== "interviewing" && app.status !== "offered" && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: "0.7rem", padding: "3px 8px" }}
                            onClick={() => handleStatusTransition(app.id, "interviewing")}
                          >
                            🎯 Interview
                          </button>
                        )}
                        {app.status !== "offered" && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: "0.7rem", padding: "3px 8px", color: "var(--success)" }}
                            onClick={() => handleStatusTransition(app.id, "offered")}
                          >
                            🎉 Offer
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ fontSize: "0.7rem", padding: "3px 8px" }}
                          onClick={() => setSchedulingAppId(app.id)}
                        >
                          + Log Round
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ─── LIST VIEW ────────────────────────────────────────────────────── */}
      {!loading && viewMode === "list" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {applications.length === 0 ? (
            <div className="glass-card" style={{ textAlign: "center", padding: "3rem", color: "var(--muted)" }}>
              No applications in this category. Apply or auto-prepare applications from the AI Matches page.
            </div>
          ) : (
            applications.map((app) => (
              <div
                key={app.id}
                className="glass-card"
                style={{ padding: "1.25rem", borderRadius: 12 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--foreground)", fontFamily: "monospace" }}>
                        Application #{app.id.slice(0, 8)}
                      </span>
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

                  {/* Actions */}
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                    <button
                      className="btn-secondary"
                      style={{ fontSize: "0.78rem", padding: "5px 12px" }}
                      onClick={() => setSchedulingAppId(app.id)}
                    >
                      🎙️ Log Interview
                    </button>

                    {app.status === "prepared" && (
                      <button
                        className="btn-primary"
                        style={{ fontSize: "0.78rem", padding: "5px 12px" }}
                        onClick={() => handleApproveApp(app.id)}
                      >
                        Approve &amp; Submit
                      </button>
                    )}

                    {app.status !== "interviewing" && app.status !== "offered" && app.status !== "cancelled" && (
                      <button
                        className="btn-secondary"
                        style={{ fontSize: "0.78rem", padding: "5px 12px" }}
                        onClick={() => handleStatusTransition(app.id, "interviewing")}
                      >
                        🎯 Move to Interview
                      </button>
                    )}

                    {app.status !== "offered" && (
                      <button
                        className="btn-secondary"
                        style={{ fontSize: "0.78rem", padding: "5px 12px", color: "var(--success)" }}
                        onClick={() => handleStatusTransition(app.id, "offered")}
                      >
                        🎉 Move to Offered
                      </button>
                    )}

                    {app.status !== "submitted" && app.status !== "cancelled" && (
                      <button
                        className="btn-secondary"
                        style={{ fontSize: "0.78rem", padding: "5px 12px", color: "#ef4444" }}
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
                    <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#a855f7", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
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
                              <div style={{ fontSize: "0.78rem", color: "#cbd5e1", marginTop: 4 }}>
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
                                className="btn-primary"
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
                        className="btn-secondary"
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
                              <span style={{ fontSize: "0.7rem", color: ans.approved ? "#22c55e" : "#f59e0b" }}>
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
    </main>
  );
}
