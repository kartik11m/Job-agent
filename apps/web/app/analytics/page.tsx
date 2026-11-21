"use client";

import { useEffect, useState } from "react";
import { api, AnalyticsFunnelResponse } from "@/lib/api";

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsFunnelResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getFunnelAnalytics()
      .then(setData)
      .catch((e) => setError(e.message || "Failed to load analytics"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <main style={{ maxWidth: 960, margin: "0 auto", padding: "3rem 1rem", textAlign: "center", color: "var(--muted)" }}>
        Loading conversion metrics & skill demand insights…
      </main>
    );
  }

  if (error || !data) {
    return (
      <main style={{ maxWidth: 960, margin: "0 auto", padding: "2rem 1rem" }}>
        <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid #ef4444", borderRadius: 8, padding: "1rem", color: "#ef4444" }}>
          ⚠ {error || "Failed to load analytics data"}
        </div>
      </main>
    );
  }

  const stages = [
    { label: "1. Jobs Discovered", count: data.total_jobs_discovered, color: "#38bdf8", pct: "100%" },
    {
      label: "2. Profile Matched",
      count: data.matched_jobs,
      color: "#818cf8",
      pct: data.total_jobs_discovered ? `${Math.round((data.matched_jobs / data.total_jobs_discovered) * 100)}%` : "0%",
    },
    {
      label: "3. Prepared & Tracked",
      count: data.prepared_applications + data.submitted_applications,
      color: "#f59e0b",
      pct: data.matched_jobs ? `${Math.round(((data.prepared_applications + data.submitted_applications) / Math.max(1, data.matched_jobs)) * 100)}%` : "0%",
    },
    {
      label: "4. Submitted",
      count: data.submitted_applications,
      color: "#22c55e",
      pct: data.prepared_applications + data.submitted_applications > 0 ? `${Math.round((data.submitted_applications / (data.prepared_applications + data.submitted_applications)) * 100)}%` : "0%",
    },
  ];

  const maxSkillCount = data.top_demanded_skills.length > 0 ? Math.max(...data.top_demanded_skills.map((s) => s.count)) : 1;

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: "2rem 1rem" }}>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "1.8rem", fontWeight: 800, margin: 0 }}>Application Analytics & Skill Insights</h1>
        <p style={{ color: "var(--muted)", marginTop: 4, fontSize: "0.92rem" }}>
          Conversion funnel analytics across discovery, semantic matching, and submissions.
        </p>
      </div>

      {/* Funnel Stage Cards */}
      <section style={{ marginBottom: "2.5rem" }}>
        <h2 style={{ fontSize: "1.15rem", fontWeight: 700, marginBottom: "1rem" }}>Conversion Funnel</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "1rem" }}>
          {stages.map((st, idx) => (
            <div
              key={st.label}
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "1.25rem",
                position: "relative",
              }}
            >
              <div style={{ fontSize: "0.78rem", color: "var(--muted)", fontWeight: 600 }}>{st.label}</div>
              <div style={{ fontSize: "2rem", fontWeight: 800, color: st.color, marginTop: 4 }}>
                {st.count}
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--muted)", marginTop: 4 }}>
                Conversion: <strong style={{ color: "var(--text)" }}>{st.pct}</strong>
              </div>
              <div style={{ height: 4, background: "rgba(255,255,255,0.06)", borderRadius: 2, marginTop: 10, overflow: "hidden" }}>
                <div style={{ height: "100%", width: st.pct, background: st.color }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Grid: Demanded Skills + Work Mode Breakdown */}
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: "1.5rem" }}>
        {/* Top Demanded Skills */}
        <section style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: "1.25rem" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, margin: "0 0 1rem" }}>Top In-Demand Skills</h2>
          {data.top_demanded_skills.length === 0 ? (
            <p style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
              Ingest more jobs to analyze required market skills.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
              {data.top_demanded_skills.map((s) => {
                const widthPct = Math.round((s.count / maxSkillCount) * 100);
                return (
                  <div key={s.skill}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginBottom: 3 }}>
                      <span style={{ fontWeight: 600 }}>{s.skill}</span>
                      <span style={{ color: "var(--muted)" }}>{s.count} mentions</span>
                    </div>
                    <div style={{ height: 6, background: "rgba(255,255,255,0.06)", borderRadius: 3, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${widthPct}%`, background: "var(--primary)", borderRadius: 3 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Work Mode Breakdown */}
        <section style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: "1.25rem" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, margin: "0 0 1rem" }}>Work Mode Distribution</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {Object.entries(data.work_mode_breakdown).map(([mode, count]) => {
              const total = data.total_jobs_discovered || 1;
              const pct = Math.round((count / total) * 100);
              return (
                <div key={mode} style={{ background: "rgba(255,255,255,0.03)", padding: "10px 14px", borderRadius: 8, border: "1px solid var(--border)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontWeight: 600, fontSize: "0.9rem" }}>{mode}</span>
                    <span style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--primary)" }}>{count}</span>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--muted)", marginTop: 2 }}>
                    {pct}% of discovered listings
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
