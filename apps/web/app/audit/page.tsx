"use client";

import { useEffect, useState } from "react";
import { api, AuditItem, AuditSummaryResponse } from "@/lib/api";

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(true);
  const [summary, setSummary] = useState<AuditSummaryResponse | null>(null);

  // Filters
  const [actionFilter, setActionFilter] = useState<string>("");
  const [actorFilter, setActorFilter] = useState<string>("");

  // Inspect Modal
  const [selectedLog, setSelectedLog] = useState<AuditItem | null>(null);

  const loadData = async (pageNum = 1) => {
    try {
      setLoading(true);
      const [listRes, summaryRes] = await Promise.all([
        api.listAuditLogs({
          action: actionFilter || undefined,
          actor_type: actorFilter || undefined,
          page: pageNum,
          page_size: 25,
        }),
        api.getAuditSummary(),
      ]);
      setLogs(listRes.items);
      setTotal(listRes.total);
      setSummary(summaryRes);
      setPage(pageNum);
    } catch (err: any) {
      console.error("Failed to load audit logs:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(1);
  }, [actionFilter, actorFilter]);

  const formatTimestamp = (iso: string) => {
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  const getActorBadgeStyle = (actor: string) => {
    switch (actor.toLowerCase()) {
      case "worker":
        return { background: "rgba(99, 102, 241, 0.15)", color: "var(--accent)", border: "1px solid rgba(99, 102, 241, 0.3)" };
      case "system":
        return { background: "rgba(34, 197, 94, 0.15)", color: "var(--success)", border: "1px solid rgba(34, 197, 94, 0.3)" };
      default:
        return { background: "rgba(56, 189, 248, 0.15)", color: "var(--primary)", border: "1px solid rgba(56, 189, 248, 0.3)" };
    }
  };

  return (
    <div className="page-container">
      {/* Page Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: "1.8rem", color: "var(--foreground)", fontWeight: 800 }}>
          🛡️ Compliance Inspector & Audit Trail
        </h1>
        <p style={{ color: "var(--muted)", marginTop: 6, fontSize: "0.95rem" }}>
          Immutable, tamper-evident log of all automated actions, anti-bot escalations, and platform safety guarantees.
        </p>
      </div>

      {/* Compliance Guarantee Badges */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 28 }}>
        <div className="glass-card" style={{ padding: "16px 20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
              Anti-Bot Challenge Policy
            </span>
            <span style={{ fontSize: "0.72rem", background: "rgba(34, 197, 94, 0.15)", color: "var(--success)", padding: "2px 8px", borderRadius: 4, fontWeight: 700 }}>
              PASSTHROUGH ONLY
            </span>
          </div>
          <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--foreground)" }}>
            Zero Bot-Bypass
          </div>
          <p style={{ fontSize: "0.76rem", color: "var(--muted)", marginTop: 4, margin: 0 }}>
            CAPTCHA & Turnstile challenges are immediately escalated to Action Required human review.
          </p>
        </div>

        <div className="glass-card" style={{ padding: "16px 20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
              LinkedIn Automation Guard
            </span>
            <span style={{ fontSize: "0.72rem", background: "rgba(34, 197, 94, 0.15)", color: "var(--success)", padding: "2px 8px", borderRadius: 4, fontWeight: 700 }}>
              ENFORCED
            </span>
          </div>
          <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--foreground)" }}>
            Manual-Only Policy
          </div>
          <p style={{ fontSize: "0.76rem", color: "var(--muted)", marginTop: 4, margin: 0 }}>
            Headless browser submissions on LinkedIn are strictly prohibited; direct links are provided.
          </p>
        </div>

        <div className="glass-card" style={{ padding: "16px 20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
              AI Hallucination Guard
            </span>
            <span style={{ fontSize: "0.72rem", background: "rgba(34, 197, 94, 0.15)", color: "var(--success)", padding: "2px 8px", borderRadius: 4, fontWeight: 700 }}>
              ACTIVE
            </span>
          </div>
          <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--foreground)" }}>
            Verified Profile Grounding
          </div>
          <p style={{ fontSize: "0.76rem", color: "var(--muted)", marginTop: 4, margin: 0 }}>
            Application answers strictly utilize database-confirmed facts from your profile.
          </p>
        </div>

        <div className="glass-card" style={{ padding: "16px 20px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
              24-Hour Activity
            </span>
            <span style={{ fontSize: "0.72rem", background: "rgba(56, 189, 248, 0.15)", color: "var(--primary)", padding: "2px 8px", borderRadius: 4, fontWeight: 700 }}>
              LIVE
            </span>
          </div>
          <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--foreground)" }}>
            {summary?.events_last_24h ?? 0} Events Logged
          </div>
          <p style={{ fontSize: "0.76rem", color: "var(--muted)", marginTop: 4, margin: 0 }}>
            {summary?.total_events ?? 0} total events archived in tamper-evident storage.
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="glass-card" style={{ padding: 16, marginBottom: 20, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 200 }}>
          <label style={{ fontSize: "0.82rem", color: "var(--muted)", flexShrink: 0 }}>Action Filter:</label>
          <input
            type="text"
            placeholder="e.g. application, anti_bot, settings..."
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            style={{ padding: "6px 12px", fontSize: "0.85rem" }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <label style={{ fontSize: "0.82rem", color: "var(--muted)" }}>Actor:</label>
          <select
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            style={{ padding: "6px 12px", fontSize: "0.85rem" }}
          >
            <option value="">All Actors</option>
            <option value="user">User</option>
            <option value="worker">Worker</option>
            <option value="system">System</option>
          </select>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => loadData(1)}
          style={{ fontSize: "0.82rem", padding: "6px 12px" }}
        >
          🔄 Refresh
        </button>
      </div>

      {/* Audit Log Table / Cards */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "60px 0", color: "var(--muted)" }}>
          Loading audit trail records...
        </div>
      ) : logs.length === 0 ? (
        <div className="glass-card" style={{ textAlign: "center", padding: "48px 24px" }}>
          <div style={{ fontSize: "2rem", marginBottom: 8 }}>📜</div>
          <h3 style={{ color: "var(--foreground)", marginBottom: 6 }}>No Audit Events Found</h3>
          <p style={{ color: "var(--muted)", fontSize: "0.88rem" }}>
            Actions taken by the automation worker, matching scheduler, and user will appear here.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {logs.map((log) => {
            const badge = getActorBadgeStyle(log.actor_type);
            return (
              <div
                key={log.id}
                onClick={() => setSelectedLog(log)}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "14px 18px",
                  background: "rgba(13, 19, 34, 0.6)",
                  border: "1px solid var(--card-border)",
                  borderRadius: "8px",
                  cursor: "pointer",
                  transition: "background 0.15s ease",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(17, 24, 39, 0.9)")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "rgba(13, 19, 34, 0.6)")}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 4,
                      textTransform: "uppercase",
                      ...badge,
                    }}
                  >
                    {log.actor_type}
                  </span>
                  <div>
                    <span style={{ fontWeight: 600, color: "var(--foreground)", fontSize: "0.92rem" }}>
                      {log.action}
                    </span>
                    {log.ip_address && (
                      <span style={{ color: "var(--muted)", fontSize: "0.75rem", marginLeft: 8 }}>
                        ({log.ip_address})
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                    {formatTimestamp(log.created_at)}
                  </span>
                  <span style={{ fontSize: "0.8rem", color: "var(--primary)" }}>
                    Details ↗
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Footer */}
      {total > 25 && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 20 }}>
          <span style={{ fontSize: "0.85rem", color: "var(--muted)" }}>
            Showing page {page} of {Math.ceil(total / 25)} ({total} total records)
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="btn btn-secondary"
              disabled={page <= 1}
              onClick={() => loadData(page - 1)}
              style={{ fontSize: "0.8rem", padding: "4px 12px" }}
            >
              Previous
            </button>
            <button
              className="btn btn-secondary"
              disabled={page >= Math.ceil(total / 25)}
              onClick={() => loadData(page + 1)}
              style={{ fontSize: "0.8rem", padding: "4px 12px" }}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Inspect Modal */}
      {selectedLog && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.75)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 16,
          }}
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="glass-card"
            style={{
              width: "100%",
              maxWidth: "600px",
              padding: 24,
              border: "1px solid var(--card-border)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--foreground)", margin: 0 }}>
                  Audit Event Details
                </h3>
                <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                  ID: {selectedLog.id}
                </span>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                style={{ background: "transparent", border: "none", color: "var(--muted)", fontSize: "1.4rem", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>Action:</span>
                <strong style={{ color: "var(--foreground)", fontSize: "0.85rem" }}>{selectedLog.action}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>Actor:</span>
                <span style={{ textTransform: "uppercase", fontSize: "0.82rem", fontWeight: 700, color: "var(--primary)" }}>
                  {selectedLog.actor_type}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>Timestamp:</span>
                <span style={{ fontSize: "0.85rem", color: "var(--foreground)" }}>{formatTimestamp(selectedLog.created_at)}</span>
              </div>
            </div>

            <div>
              <label style={{ fontSize: "0.8rem", color: "var(--muted)", display: "block", marginBottom: 6 }}>
                Payload Details (JSON):
              </label>
              <pre
                style={{
                  background: "rgba(0, 0, 0, 0.4)",
                  padding: 12,
                  borderRadius: 6,
                  fontSize: "0.8rem",
                  color: "#e2e8f0",
                  maxHeight: 220,
                  overflowY: "auto",
                }}
              >
                {JSON.stringify(selectedLog.details, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
