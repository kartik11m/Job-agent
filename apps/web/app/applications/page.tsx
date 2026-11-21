"use client";

import { useEffect, useState, useCallback } from "react";
import {
  api,
  ApplicationItem,
  ApplicationStats,
  ActionRequiredItem,
} from "@/lib/api";

function statusBadge(status: string) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    prepared: { label: "Prepared", color: "#38bdf8", bg: "rgba(56, 189, 248, 0.12)" },
    pending_approval: { label: "Pending Approval", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.12)" },
    submitting: { label: "Submitting…", color: "#a855f7", bg: "rgba(168, 85, 247, 0.12)" },
    submitted: { label: "Submitted ✓", color: "#22c55e", bg: "rgba(34, 197, 94, 0.12)" },
    failed: { label: "Failed ✗", color: "#ef4444", bg: "rgba(239, 68, 68, 0.12)" },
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [answeringAppId, setAnsweringAppId] = useState<string | null>(null);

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

  const handleApproveAnswer = async (appId: string, answerId: string, customText?: string) => {
    try {
      await api.approveAnswer(appId, answerId, customText);
      loadData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Failed to approve answer");
    }
  };

  const handleResolveAction = async (id: string) => {
    const confirmation = prompt("Enter confirmation details or notes (optional):", "Applied via official link");
    if (confirmation === null) return;
    try {
      await api.resolveActionItem(id, { confirmation_notes: confirmation });
      loadData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Failed to resolve action");
    }
  };

  const handleDismissAction = async (id: string) => {
    try {
      await api.dismissActionItem(id);
      loadData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Failed to dismiss action");
    }
  };

  return (
    <main style={{ maxWidth: 1000, margin: "0 auto", padding: "2rem 1rem" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "1.5rem", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 800, margin: 0 }}>Application Tracker</h1>
          <p style={{ color: "var(--muted)", marginTop: 4, fontSize: "0.9rem" }}>
            Monitor your job applications, review AI-drafted responses, and track automation progress.
          </p>
        </div>
        <a
          href="/api/backend/applications/export"
          download
          className="btn-secondary"
          style={{ textDecoration: "none", fontSize: "0.85rem", padding: "7px 14px", display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          📥 Export CSV
        </a>
      </div>

      {/* Stats Bar */}
      {stats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "0.75rem", marginBottom: "1.5rem" }}>
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "0.75rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--text)" }}>{stats.total}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>Total Tracked</div>
          </div>
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "0.75rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#38bdf8" }}>{stats.prepared}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>Prepared</div>
          </div>
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "0.75rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#f59e0b" }}>{stats.pending_approval}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>Pending Review</div>
          </div>
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "0.75rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#22c55e" }}>{stats.submitted}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>Submitted</div>
          </div>
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, padding: "0.75rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#ec4899" }}>{stats.manual_required}</div>
            <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>Manual Action</div>
          </div>
        </div>
      )}

      {/* Action Required Banner */}
      {actionItems.length > 0 && (
        <section
          style={{
            marginBottom: "2rem",
            background: "rgba(236, 72, 153, 0.08)",
            border: "1px solid rgba(236, 72, 153, 0.3)",
            borderRadius: 12,
            padding: "1.25rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
            <span style={{ fontSize: "1.2rem" }}>🚨</span>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 700, margin: 0, color: "#f43f5e" }}>
              Action Required ({actionItems.length})
            </h2>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {actionItems.map((item) => (
              <div
                key={item.id}
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: "0.85rem 1rem",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{item.title}</div>
                  {item.description && (
                    <div style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 2 }}>
                      {item.description}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button
                    className="btn-primary"
                    style={{ fontSize: "0.78rem", padding: "4px 12px" }}
                    onClick={() => handleResolveAction(item.id)}
                  >
                    ✓ Mark Done
                  </button>
                  <button
                    className="btn-secondary"
                    style={{ fontSize: "0.78rem", padding: "4px 10px" }}
                    onClick={() => handleDismissAction(item.id)}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Status Filter Tabs */}
      <div
        style={{
          display: "flex",
          gap: "0.5rem",
          overflowX: "auto",
          paddingBottom: "0.5rem",
          marginBottom: "1.5rem",
          borderBottom: "1px solid var(--border)",
        }}
      >
        {["all", "prepared", "pending_approval", "manual_required", "submitting", "submitted", "failed"].map((t) => (
          <button
            key={t}
            onClick={() => setActiveTab(t)}
            style={{
              background: activeTab === t ? "var(--primary)" : "transparent",
              color: activeTab === t ? "#fff" : "var(--muted)",
              border: "none",
              borderRadius: 6,
              padding: "6px 14px",
              fontSize: "0.85rem",
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
              textTransform: "capitalize",
            }}
          >
            {t.replace("_", " ")}
          </button>
        ))}
      </div>

      {/* Error display */}
      {error && (
        <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid #ef4444", borderRadius: 8, padding: "0.75rem", color: "#ef4444", marginBottom: "1rem" }}>
          ⚠ {error}
        </div>
      )}

      {/* Applications List */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "3rem", color: "var(--muted)" }}>
          Loading applications…
        </div>
      ) : applications.length === 0 ? (
        <div style={{ textAlign: "center", padding: "3rem", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }}>
          <div style={{ fontSize: "2.5rem", marginBottom: "0.75rem" }}>📄</div>
          <div style={{ fontWeight: 600, marginBottom: "0.5rem" }}>No applications found</div>
          <div style={{ fontSize: "0.85rem", color: "var(--muted)", maxWidth: 400, margin: "0 auto" }}>
            Explore opportunities on the <strong>Find Jobs</strong> or <strong>AI Matches</strong> pages and click &ldquo;Prepare Application&rdquo; to begin tracking!
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {applications.map((app) => (
            <div
              key={app.id}
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "1.25rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "0.5rem" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                    <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>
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

                <div style={{ display: "flex", gap: "0.5rem" }}>
                  {app.status === "prepared" && (
                    <button
                      className="btn-primary"
                      style={{ fontSize: "0.8rem", padding: "5px 12px" }}
                      onClick={() => handleApproveApp(app.id)}
                    >
                      Approve & Submit
                    </button>
                  )}
                  {app.status !== "submitted" && app.status !== "cancelled" && (
                    <button
                      className="btn-secondary"
                      style={{ fontSize: "0.8rem", padding: "5px 12px", color: "#ef4444" }}
                      onClick={() => handleCancelApp(app.id)}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              {/* Failure reason if any */}
              {app.failure_reason && (
                <div style={{ marginTop: "0.75rem", padding: "0.5rem 0.75rem", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", borderRadius: 6, color: "#ef4444", fontSize: "0.8rem" }}>
                  <strong>Failure:</strong> {app.failure_reason}
                </div>
              )}

              {/* Answers preview & review */}
              {app.answers && app.answers.length > 0 && (
                <div style={{ marginTop: "1rem", borderTop: "1px solid var(--border)", paddingTop: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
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
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "0.5rem" }}>
                      {app.answers.map((ans) => (
                        <div
                          key={ans.id}
                          style={{
                            background: "rgba(255,255,255,0.03)",
                            border: "1px solid var(--border)",
                            borderRadius: 8,
                            padding: "0.75rem",
                          }}
                        >
                          <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text)" }}>
                            Q: {ans.question_text}
                          </div>
                          <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginTop: 4, lineHeight: 1.5 }}>
                            {ans.answer_text || <em>No answer generated yet.</em>}
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.5rem" }}>
                            <span style={{ fontSize: "0.7rem", color: ans.approved ? "#22c55e" : "#f59e0b" }}>
                              {ans.approved ? "✓ Approved" : "⚠ Pending Approval"}
                            </span>
                            {!ans.approved && (
                              <button
                                className="btn-primary"
                                style={{ fontSize: "0.75rem", padding: "3px 10px" }}
                                onClick={() => handleApproveAnswer(app.id, ans.id)}
                              >
                                Approve Answer
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
