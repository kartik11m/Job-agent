"use client";

import { useEffect, useState } from "react";
import { api, JobSourceItem } from "@/lib/api";

interface JobSourcesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSourcesUpdated: () => void;
}

export function JobSourcesModal({ isOpen, onClose, onSourcesUpdated }: JobSourcesModalProps) {
  const [sources, setSources] = useState<JobSourceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [adding, setAdding] = useState<boolean>(false);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [message, setMessage] = useState<string | null>(null);

  // New source form state
  const [newName, setNewName] = useState<string>("");
  const [newType, setNewType] = useState<string>("ats_greenhouse");
  const [boardTokens, setBoardTokens] = useState<string>("");

  const loadSources = async () => {
    try {
      setLoading(true);
      const res = await api.listJobSources();
      setSources(res);
    } catch (err: any) {
      console.error("Failed to load job sources:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadSources();
      setMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleToggle = async (id: string) => {
    try {
      const updated = await api.toggleJobSource(id);
      setSources((prev) => prev.map((s) => (s.id === id ? updated : s)));
      onSourcesUpdated();
    } catch (err: any) {
      alert("Failed to toggle source: " + err.message);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Are you sure you want to delete the job source "${name}"?`)) return;
    try {
      await api.deleteJobSource(id);
      setSources((prev) => prev.filter((s) => s.id !== id));
      onSourcesUpdated();
    } catch (err: any) {
      alert("Failed to delete source: " + err.message);
    }
  };

  const employerBoards = ["ats_greenhouse", "ats_workable", "ats_lever", "ats_lever_eu", "ats_ashby", "ats_smartrecruiters"].includes(newType);
  const needsBoardToken = employerBoards && !["ats_greenhouse", "ats_workable"].includes(newType);

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    try {
      setAdding(true);
      const capabilities: Record<string, any> = {};

      if (employerBoards) {
        const tokens = boardTokens
          .split(",")
          .map((t) => needsBoardToken ? t.trim() : t.trim().toLowerCase())
          .filter(Boolean);
        if (tokens.length > 0 || newType === "ats_greenhouse") {
          capabilities.board_tokens = tokens.length > 0 ? tokens : [newName.trim().toLowerCase()];
        }
      }

      await api.createJobSource({
        name: newName.trim(),
        source_type: newType,
        capabilities,
        is_enabled: true,
      });

      setNewName("");
      setBoardTokens("");
      setMessage("✓ Job source added successfully!");
      setTimeout(() => setMessage(null), 3000);
      await loadSources();
      onSourcesUpdated();
    } catch (err: any) {
      alert("Failed to add source: " + err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleSyncAll = async () => {
    try {
      setSyncing(true);
      const res = await api.triggerIngestion();
      setMessage(res.message);
      await loadSources();
      onSourcesUpdated();
    } catch (err: any) {
      alert("Sync failed: " + err.message);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: "16px",
      }}
    >
      <div
        className="glass-card"
        style={{
          width: "100%",
          maxWidth: "760px",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          padding: 0,
          overflow: "hidden",
          border: "1px solid var(--card-border)",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "20px 24px",
            borderBottom: "1px solid var(--card-border)",
            background: "rgba(255, 255, 255, 0.02)",
          }}
        >
          <div>
            <h2 style={{ fontSize: "1.3rem", fontWeight: 700, margin: 0, color: "var(--foreground)" }}>
              ⚙️ Job Discovery Sources
            </h2>
            <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: "0.85rem" }}>
              Configure company ATS boards and aggregators to automatically index target jobs.
            </p>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--muted)",
              fontSize: "1.5rem",
              cursor: "pointer",
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div style={{ padding: "20px 24px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 20 }}>
          {message && (
            <div
              style={{
                background: "rgba(34, 197, 94, 0.15)",
                border: "1px solid rgba(34, 197, 94, 0.3)",
                color: "var(--success)",
                padding: "10px 14px",
                borderRadius: "8px",
                fontSize: "0.88rem",
              }}
            >
              {message}
            </div>
          )}

          {/* Source List */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ fontSize: "1rem", color: "var(--foreground)", margin: 0 }}>
                Active Job Sources ({sources.length})
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleSyncAll}
                disabled={syncing}
                style={{ fontSize: "0.8rem", padding: "4px 12px" }}
              >
                {syncing ? "⚡ Syncing..." : "🔄 Sync Active Sources"}
              </button>
            </div>

            {loading ? (
              <div style={{ textAlign: "center", padding: "24px 0", color: "var(--muted)", fontSize: "0.9rem" }}>
                Loading sources...
              </div>
            ) : sources.length === 0 ? (
              <div style={{ textAlign: "center", padding: "24px", color: "var(--muted)", background: "rgba(0,0,0,0.2)", borderRadius: 8 }}>
                No job sources configured yet. Add one below to start indexing.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {sources.map((src) => {
                  const tokens: string[] =
                    src.capabilities?.board_tokens ||
                    (src.capabilities?.token ? [src.capabilities.token] : []);

                  return (
                    <div
                      key={src.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "12px 16px",
                        background: "rgba(13, 19, 34, 0.7)",
                        border: `1px solid ${src.is_enabled ? "var(--card-border)" : "rgba(255,255,255,0.05)"}`,
                        borderRadius: "8px",
                        opacity: src.is_enabled ? 1 : 0.6,
                      }}
                    >
                      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontWeight: 600, color: "var(--foreground)", fontSize: "0.95rem" }}>
                            {src.name}
                          </span>
                          <span
                            style={{
                              fontSize: "0.72rem",
                              background: src.is_enabled ? "rgba(34, 197, 94, 0.15)" : "rgba(148, 163, 184, 0.15)",
                              color: src.is_enabled ? "var(--success)" : "var(--muted)",
                              padding: "2px 6px",
                              borderRadius: "4px",
                              fontWeight: 600,
                            }}
                          >
                            {src.is_enabled ? "Active" : "Disabled"}
                          </span>
                          <span
                            style={{
                              fontSize: "0.72rem",
                              background: "rgba(99, 102, 241, 0.15)",
                              color: "var(--accent)",
                              padding: "2px 6px",
                              borderRadius: "4px",
                            }}
                          >
                            {src.source_type}
                          </span>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                            📊 {src.job_count ?? 0} jobs indexed
                          </span>
                          {tokens.length > 0 && (
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
                              <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>• Tokens:</span>
                              {tokens.map((token, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    fontSize: "0.72rem",
                                    background: "rgba(56, 189, 248, 0.1)",
                                    color: "var(--primary)",
                                    padding: "1px 6px",
                                    borderRadius: "3px",
                                  }}
                                >
                                  {token}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <button
                          type="button"
                          onClick={() => handleToggle(src.id)}
                          style={{
                            background: src.is_enabled ? "rgba(239, 68, 68, 0.12)" : "rgba(34, 197, 94, 0.12)",
                            border: `1px solid ${src.is_enabled ? "rgba(239, 68, 68, 0.3)" : "rgba(34, 197, 94, 0.3)"}`,
                            color: src.is_enabled ? "var(--danger)" : "var(--success)",
                            borderRadius: "6px",
                            padding: "4px 10px",
                            fontSize: "0.78rem",
                            cursor: "pointer",
                            fontWeight: 600,
                          }}
                        >
                          {src.is_enabled ? "Disable" : "Enable"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(src.id, src.name)}
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "var(--muted)",
                            fontSize: "0.85rem",
                            cursor: "pointer",
                            padding: "4px 8px",
                          }}
                          title="Delete source"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add New Source Section */}
          <div
            style={{
              padding: "16px",
              background: "rgba(255, 255, 255, 0.02)",
              border: "1px solid var(--card-border)",
              borderRadius: "8px",
            }}
          >
            <h3 style={{ fontSize: "0.95rem", color: "var(--foreground)", marginBottom: 12 }}>
              ➕ Register New Job Source
            </h3>
            <form onSubmit={handleAddSource} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="form-group">
                  <label style={{ fontSize: "0.8rem" }}>Source Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Stripe Careers, AI Labs"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label style={{ fontSize: "0.8rem" }}>Source Type</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value)}
                  >
                    <option value="ats_lever">Lever employer boards</option>
                    <option value="ats_lever_eu">Lever EU employer boards</option>
                    <option value="ats_ashby">Ashby employer boards</option>
                    <option value="ats_smartrecruiters">SmartRecruiters employer boards</option>
                    <option value="ats_greenhouse">Greenhouse Public ATS</option>
                    <option value="ats_workable">Workable Public Jobs</option>
                    <option value="feed_remoteok">Remote OK</option>
                    <option value="feed_remotive">Remotive</option>
                    <option value="feed_weworkremotely">We Work Remotely</option>
                    <option value="aggregator_arbeitnow">Arbeitnow Open Feed</option>
                  </select>
                </div>
              </div>

              {employerBoards && (
                <div className="form-group">
                  <label style={{ fontSize: "0.8rem" }}>
                    Company Board Slugs / Tokens (comma separated)
                  </label>
                  <input
                    type="text"
                    required={needsBoardToken}
                    placeholder={needsBoardToken ? "Company board names, separated by commas" : newType === "ats_workable" ? "e.g. gsstech-group, prox-works" : "e.g. vercel, scale, stripe, datadog, figma"}
                    value={boardTokens}
                    onChange={(e) => setBoardTokens(e.target.value)}
                  />
                  <small style={{ color: "var(--muted)", fontSize: "0.72rem", marginTop: 4 }}>
                    {needsBoardToken ? "Use the employer board name from the platform’s public careers page." : newType === "ats_workable"
                      ? "Use the company slug from apply.workable.com. Leave blank to use the two example boards."
                      : "Corresponds to boards.greenhouse.io/[token]. Leave blank to use source name as slug."}
                  </small>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={adding || !newName.trim()}
                  style={{ fontSize: "0.85rem", padding: "8px 16px" }}
                >
                  {adding ? "Adding Source..." : "+ Add Job Source"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
