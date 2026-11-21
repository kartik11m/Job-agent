"use client";

import { useEffect, useState } from "react";
import { api, AnalyticsFunnelResponse, AnalyticsROIResponse } from "@/lib/api";

export default function AnalyticsPage() {
  const [funnelData, setFunnelData] = useState<AnalyticsFunnelResponse | null>(null);
  const [roiData, setRoiData] = useState<AnalyticsROIResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      api.getFunnelAnalytics(),
      api.getSourcesROI(),
    ])
      .then(([funnel, roi]) => {
        setFunnelData(funnel);
        setRoiData(roi);
      })
      .catch((e) => setError(e.message || "Failed to load analytics"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <main className="page-container" style={{ textAlign: "center", padding: "4rem 1rem", color: "var(--muted)" }}>
        Loading conversion metrics, source yield &amp; response rates…
      </main>
    );
  }

  if (error || !funnelData) {
    return (
      <main className="page-container">
        <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid #ef4444", borderRadius: 8, padding: "1rem", color: "#ef4444" }}>
          ⚠️ {error || "Failed to load analytics data"}
        </div>
      </main>
    );
  }

  const stages = [
    { label: "1. Jobs Discovered", count: funnelData.total_jobs_discovered, color: "#38bdf8", pct: "100%" },
    {
      label: "2. Profile Matched",
      count: funnelData.matched_jobs,
      color: "#818cf8",
      pct: funnelData.total_jobs_discovered ? `${Math.round((funnelData.matched_jobs / funnelData.total_jobs_discovered) * 100)}%` : "0%",
    },
    {
      label: "3. Prepared & Tracked",
      count: funnelData.prepared_applications + funnelData.submitted_applications,
      color: "#f59e0b",
      pct: funnelData.matched_jobs ? `${Math.round(((funnelData.prepared_applications + funnelData.submitted_applications) / Math.max(1, funnelData.matched_jobs)) * 100)}%` : "0%",
    },
    {
      label: "4. Submitted",
      count: funnelData.submitted_applications,
      color: "#22c55e",
      pct: funnelData.prepared_applications + funnelData.submitted_applications > 0 ? `${Math.round((funnelData.submitted_applications / (funnelData.prepared_applications + funnelData.submitted_applications)) * 100)}%` : "0%",
    },
  ];

  const maxSkillCount = funnelData.top_demanded_skills.length > 0
    ? Math.max(...funnelData.top_demanded_skills.map((s) => s.count))
    : 1;

  const metrics = roiData?.success_metrics;

  return (
    <main className="page-container">
      {/* Header */}
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "1.8rem", fontWeight: 800, margin: 0, color: "var(--foreground)" }}>
          Application Analytics &amp; Sources ROI
        </h1>
        <p style={{ color: "var(--muted)", marginTop: 4, fontSize: "0.92rem" }}>
          End-to-end conversion funnels, job board yield ROI, and recruiter response rates.
        </p>
      </div>

      {/* KPI Row: Success & Response Rates (Phase 23) */}
      {metrics && (
        <section style={{ marginBottom: "2.5rem" }}>
          <h2 style={{ fontSize: "1.15rem", fontWeight: 700, marginBottom: "1rem" }}>
            Application Outcome &amp; Success Rates
          </h2>
          <div className="stats-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1rem" }}>
            <div className="glass-card" style={{ padding: "1.2rem" }}>
              <div style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 600 }}>Total Submissions</div>
              <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#38bdf8", marginTop: 4 }}>
                {metrics.total_submitted}
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: 4 }}>
                Active in pipeline: <strong style={{ color: "var(--foreground)" }}>{metrics.active_in_pipeline}</strong>
              </div>
            </div>

            <div className="glass-card" style={{ padding: "1.2rem" }}>
              <div style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 600 }}>Recruiter Response Rate</div>
              <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#22c55e", marginTop: 4 }}>
                {metrics.response_rate_pct}%
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: 4 }}>
                {metrics.total_responses} responses received
              </div>
            </div>

            <div className="glass-card" style={{ padding: "1.2rem" }}>
              <div style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 600 }}>Interview Rate</div>
              <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#a855f7", marginTop: 4 }}>
                {metrics.interview_rate_pct}%
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: 4 }}>
                {metrics.interviews_scheduled} interviews reached
              </div>
            </div>

            <div className="glass-card" style={{ padding: "1.2rem" }}>
              <div style={{ fontSize: "0.75rem", color: "var(--muted)", fontWeight: 600 }}>Offer Conversion</div>
              <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "#eab308", marginTop: 4 }}>
                {metrics.offer_rate_pct}%
              </div>
              <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: 4 }}>
                {metrics.offers_received} confirmed offers
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Sourcing Focus Recommendation (Phase 23) */}
      {roiData?.recommended_focus && (
        <div
          style={{
            marginBottom: "2.5rem",
            padding: "16px 20px",
            background: "linear-gradient(90deg, rgba(56, 189, 248, 0.08) 0%, rgba(99, 102, 241, 0.08) 100%)",
            border: "1px solid rgba(56, 189, 248, 0.25)",
            borderRadius: "12px",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span style={{ fontSize: "1.5rem" }}>💡</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--primary)" }}>
              Sourcing Optimization Recommendation
            </div>
            <div style={{ fontSize: "0.82rem", color: "#cbd5e1", marginTop: 2 }}>
              {roiData.recommended_focus}
            </div>
          </div>
        </div>
      )}

      {/* Funnel Stage Cards */}
      <section style={{ marginBottom: "2.5rem" }}>
        <h2 style={{ fontSize: "1.15rem", fontWeight: 700, marginBottom: "1rem" }}>Conversion Funnel</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
          {stages.map((st) => (
            <div
              key={st.label}
              className="glass-card"
              style={{
                padding: "1.25rem",
                position: "relative",
              }}
            >
              <div style={{ fontSize: "0.78rem", color: "var(--muted)", fontWeight: 600 }}>{st.label}</div>
              <div style={{ fontSize: "2rem", fontWeight: 800, color: st.color, marginTop: 4 }}>
                {st.count}
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--muted)", marginTop: 4 }}>
                Conversion: <strong style={{ color: "var(--foreground)" }}>{st.pct}</strong>
              </div>
              <div style={{ height: 4, background: "rgba(255,255,255,0.06)", borderRadius: 2, marginTop: 10, overflow: "hidden" }}>
                <div style={{ height: "100%", width: st.pct, background: st.color }} />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Sourcing ROI & Board Yield Comparison (Phase 23) */}
      {roiData && roiData.sources.length > 0 && (
        <section style={{ marginBottom: "2.5rem" }}>
          <h2 style={{ fontSize: "1.15rem", fontWeight: 700, marginBottom: "1rem" }}>
            Job Board Yield &amp; Ingestion ROI
          </h2>
          <div className="table-responsive">
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--card-border)", textAlign: "left", color: "var(--muted)" }}>
                  <th style={{ padding: "10px 12px" }}>Source Board</th>
                  <th style={{ padding: "10px 12px" }}>Adapter</th>
                  <th style={{ padding: "10px 12px" }}>Discovered</th>
                  <th style={{ padding: "10px 12px" }}>Qualified Matches</th>
                  <th style={{ padding: "10px 12px" }}>Yield Rate</th>
                  <th style={{ padding: "10px 12px" }}>Submissions</th>
                  <th style={{ padding: "10px 12px" }}>Interview Conv.</th>
                  <th style={{ padding: "10px 12px" }}>Performance</th>
                </tr>
              </thead>
              <tbody>
                {roiData.sources.map((src) => {
                  const ratingColors: Record<string, { bg: string; text: string }> = {
                    "High Yield": { bg: "rgba(34, 197, 94, 0.15)", text: "var(--success)" },
                    "Solid Performer": { bg: "rgba(56, 189, 248, 0.15)", text: "var(--primary)" },
                    "Untapped": { bg: "rgba(148, 163, 184, 0.15)", text: "var(--muted)" },
                  };
                  const color = ratingColors[src.performance_rating] || ratingColors["Untapped"];

                  return (
                    <tr
                      key={src.source_id}
                      style={{
                        borderBottom: "1px solid rgba(255,255,255,0.04)",
                        background: "rgba(13, 19, 34, 0.4)",
                      }}
                    >
                      <td style={{ padding: "12px", fontWeight: 600, color: "var(--foreground)" }}>
                        {src.source_name}
                      </td>
                      <td style={{ padding: "12px" }}>
                        <span style={{ fontSize: "0.75rem", background: "rgba(99, 102, 241, 0.12)", color: "#a5b4fc", padding: "2px 8px", borderRadius: 4, fontFamily: "monospace" }}>
                          {src.adapter_type}
                        </span>
                      </td>
                      <td style={{ padding: "12px", color: "var(--foreground)", fontWeight: 600 }}>
                        {src.jobs_discovered}
                      </td>
                      <td style={{ padding: "12px", color: "var(--primary)" }}>
                        {src.matches_found}
                      </td>
                      <td style={{ padding: "12px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ minWidth: 40, fontWeight: 600 }}>{src.yield_rate_pct}%</span>
                          <div style={{ width: 60, height: 4, background: "rgba(255,255,255,0.06)", borderRadius: 2, overflow: "hidden" }}>
                            <div style={{ height: "100%", width: `${Math.min(100, src.yield_rate_pct)}%`, background: "var(--primary)" }} />
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: "12px" }}>{src.applications_submitted}</td>
                      <td style={{ padding: "12px", fontWeight: 600, color: src.interview_rate_pct > 0 ? "var(--success)" : "var(--muted)" }}>
                        {src.interview_rate_pct}%
                      </td>
                      <td style={{ padding: "12px" }}>
                        <span
                          style={{
                            fontSize: "0.72rem",
                            background: color.bg,
                            color: color.text,
                            padding: "3px 8px",
                            borderRadius: 4,
                            fontWeight: 700,
                          }}
                        >
                          {src.performance_rating}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Grid: Demanded Skills + Work Mode Breakdown */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.5rem" }}>
        {/* Top Demanded Skills */}
        <section className="glass-card" style={{ padding: "1.25rem" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, margin: "0 0 1rem" }}>Top In-Demand Skills</h2>
          {funnelData.top_demanded_skills.length === 0 ? (
            <p style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
              Ingest more jobs to analyze required market skills.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
              {funnelData.top_demanded_skills.map((s) => {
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
        <section className="glass-card" style={{ padding: "1.25rem" }}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, margin: "0 0 1rem" }}>Work Mode Distribution</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {Object.entries(funnelData.work_mode_breakdown).map(([mode, count]) => {
              const total = funnelData.total_jobs_discovered || 1;
              const pct = Math.round((count / total) * 100);
              return (
                <div key={mode} style={{ background: "rgba(255,255,255,0.03)", padding: "10px 14px", borderRadius: 8, border: "1px solid var(--card-border)" }}>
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
