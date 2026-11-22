"use client";

import { useState, useEffect, useCallback } from "react";
import { api, BatchMatchResponse, MatchResult } from "@/lib/api";

// ─── Score colour helpers ─────────────────────────────────────────────────────
function scoreColor(score: number): string {
  if (score >= 75) return "#22c55e"; // green-500
  if (score >= 60) return "#f59e0b"; // amber-500
  return "#ef4444"; // red-500
}

function eligibilityBadge(status: string) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    eligible: { label: "Eligible ✓", color: "#22c55e", bg: "rgba(34,197,94,0.12)" },
    review: { label: "Review ⚠", color: "#f59e0b", bg: "rgba(245,158,11,0.12)" },
    ineligible: { label: "Ineligible ✗", color: "#ef4444", bg: "rgba(239,68,68,0.12)" },
  };
  const s = map[status] ?? map["review"];
  return (
    <span
      style={{
        fontSize: "0.75rem",
        fontWeight: 700,
        color: s.color,
        background: s.bg,
        border: `1px solid ${s.color}40`,
        padding: "2px 10px",
        borderRadius: "999px",
        letterSpacing: "0.03em",
        textTransform: "uppercase",
      }}
    >
      {s.label}
    </span>
  );
}

// ─── Score gauge (circular SVG) ───────────────────────────────────────────────
function ScoreGauge({ score }: { score: number }) {
  const r = 32;
  const circ = 2 * Math.PI * r;
  const fill = (score / 100) * circ;
  const color = scoreColor(score);
  return (
    <div style={{ position: "relative", width: 80, height: 80, flexShrink: 0 }}>
      <svg width={80} height={80} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={40} cy={40} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={8} />
        <circle
          cx={40}
          cy={40}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={8}
          strokeDasharray={`${fill} ${circ}`}
          strokeLinecap="round"
          style={{ transition: "stroke-dasharray 0.6s ease" }}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
        }}
      >
        <span style={{ fontSize: "1.15rem", fontWeight: 800, color }}>{score}</span>
        <span style={{ fontSize: "0.6rem", color: "var(--muted)", marginTop: -2 }}>/ 100</span>
      </div>
    </div>
  );
}

// ─── Score breakdown bar ──────────────────────────────────────────────────────
function ScoreBar({ label, value }: { label: string; value?: number }) {
  if (value == null) return null;
  const color = scoreColor(value);
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.73rem", color: "var(--muted)", marginBottom: 2 }}>
        <span>{label}</span>
        <span style={{ color, fontWeight: 700 }}>{value}</span>
      </div>
      <div style={{ height: 4, background: "rgba(255,255,255,0.07)", borderRadius: 4, overflow: "hidden" }}>
        <div style={{ width: `${value}%`, height: "100%", background: color, transition: "width 0.5s ease", borderRadius: 4 }} />
      </div>
    </div>
  );
}

// ─── Answer modal ─────────────────────────────────────────────────────────────
function AnswerModal({ jobId, onClose }: { jobId: string; onClose: () => void }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState("");
  const [error, setError] = useState("");

  const ask = async () => {
    if (!question.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.generateAnswer(question, jobId);
      setAnswer(res.answer);
      setProvider(res.provider_used);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.65)",
        backdropFilter: "blur(4px)",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          padding: "1.5rem",
          maxWidth: 540,
          width: "100%",
          boxShadow: "0 24px 64px rgba(0,0,0,0.5)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ margin: "0 0 1rem", fontSize: "1.1rem", fontWeight: 700 }}>
          🤖 AI Answer Generator
        </h3>
        <p style={{ fontSize: "0.8rem", color: "var(--muted)", marginBottom: "1rem" }}>
          AI uses <strong>only your verified profile data</strong>. Always review before submitting.
        </p>
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder='e.g. "Why are you a good fit for this role?"'
          rows={3}
          style={{
            width: "100%",
            background: "rgba(255,255,255,0.05)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            padding: "0.65rem",
            color: "var(--text)",
            fontSize: "0.875rem",
            resize: "vertical",
            boxSizing: "border-box",
          }}
        />
        {error && <p style={{ color: "#ef4444", fontSize: "0.8rem", marginTop: "0.5rem" }}>{error}</p>}
        {answer && (
          <div
            style={{
              marginTop: "1rem",
              background: "rgba(56,189,248,0.07)",
              border: "1px solid rgba(56,189,248,0.2)",
              borderRadius: 8,
              padding: "0.75rem",
              fontSize: "0.875rem",
              lineHeight: 1.6,
              whiteSpace: "pre-wrap",
            }}
          >
            {answer}
            <div style={{ marginTop: "0.5rem", fontSize: "0.7rem", color: "var(--muted)" }}>
              via {provider} · ⚠ Requires human review
            </div>
          </div>
        )}
        <div style={{ display: "flex", gap: "0.75rem", marginTop: "1rem" }}>
          <button className="btn-primary" onClick={ask} disabled={loading || !question.trim()} style={{ flex: 1 }}>
            {loading ? "Generating…" : "Generate Answer"}
          </button>
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Interview Prep Studio Modal ──────────────────────────────────────────────
function InterviewPrepModal({
  jobId,
  jobTitle,
  companyName,
  onClose,
}: {
  jobId: string;
  jobTitle: string;
  companyName: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .getInterviewPrep({ job_id: jobId, job_title: jobTitle, company_name: companyName })
      .then(setData)
      .catch((e) => setError(e.message || "Failed to load prep guide"))
      .finally(() => setLoading(false));
  }, [jobId, jobTitle, companyName]);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.75)",
        backdropFilter: "blur(4px)",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          padding: "1.5rem",
          maxWidth: 680,
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          boxShadow: "0 24px 64px rgba(0,0,0,0.5)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
          <h3 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 700 }}>
            🎯 Interview Prep Studio
          </h3>
          <button
            onClick={onClose}
            style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", fontSize: "1.2rem" }}
          >
            ✕
          </button>
        </div>

        <p style={{ fontSize: "0.85rem", color: "var(--muted)", marginBottom: "1rem" }}>
          Target role: <strong style={{ color: "var(--text)" }}>{jobTitle}</strong> at <strong style={{ color: "var(--primary)" }}>{companyName}</strong>
        </p>

        {loading && <div style={{ textAlign: "center", padding: "2rem", color: "var(--muted)" }}>Analyzing requirements & tailoring questions…</div>}
        {error && <div style={{ color: "#ef4444", fontSize: "0.85rem" }}>⚠ {error}</div>}

        {data && (
          <div>
            {/* Key Topics */}
            <div style={{ background: "rgba(56,189,248,0.06)", border: "1px solid rgba(56,189,248,0.2)", borderRadius: 8, padding: "0.75rem", marginBottom: "1rem" }}>
              <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--primary)", marginBottom: 4 }}>
                Key Technical Domains to Review
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: "0.8rem", color: "var(--muted)" }}>
                {data.key_topics_to_review?.map((t: string, idx: number) => (
                  <li key={idx} style={{ marginTop: 2 }}>{t}</li>
                ))}
              </ul>
            </div>

            {/* Questions */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              {data.questions?.map((q: any, idx: number) => (
                <div
                  key={idx}
                  style={{
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: "0.85rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: "0.88rem" }}>
                      Q{idx + 1}: {q.question}
                    </span>
                    <span style={{ fontSize: "0.68rem", textTransform: "uppercase", background: "rgba(255,255,255,0.08)", padding: "2px 6px", borderRadius: 4, color: "var(--muted)" }}>
                      {q.category}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--muted)", marginTop: 4 }}>
                    <em>Why it matters:</em> {q.why_it_matters}
                  </div>
                  {q.suggested_star_talking_points && (
                    <div style={{ marginTop: 6, background: "rgba(0,0,0,0.2)", borderRadius: 6, padding: "6px 10px" }}>
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#38bdf8", marginBottom: 2 }}>
                        STAR Talking Points:
                      </div>
                      {q.suggested_star_talking_points.map((tp: string, i: number) => (
                        <div key={i} style={{ fontSize: "0.75rem", color: "#cbd5e1", marginTop: 2 }}>
                          • {tp}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div style={{ marginTop: "1rem", fontSize: "0.72rem", color: "var(--muted)", textAlign: "center" }}>
              Model: {data.model_used} · Tailored from verified profile experience
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Single match card ────────────────────────────────────────────────────────
function MatchCard({ match }: { match: MatchResult }) {
  const [expanded, setExpanded] = useState(false);
  const [showAnswerModal, setShowAnswerModal] = useState(false);
  const [showInterviewModal, setShowInterviewModal] = useState(false);

  return (
    <>
      {showAnswerModal && (
        <AnswerModal jobId={match.job_id} onClose={() => setShowAnswerModal(false)} />
      )}
      {showInterviewModal && (
        <InterviewPrepModal
          jobId={match.job_id}
          jobTitle={match.job_title}
          companyName={match.company_name}
          onClose={() => setShowInterviewModal(false)}
        />
      )}
      <div
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 14,
          padding: "1.25rem",
          transition: "border-color 0.2s",
        }}
      >
        {/* Header row */}
        <div style={{ display: "flex", gap: "1rem", alignItems: "flex-start" }}>
          <ScoreGauge score={match.overall_score} />

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem", marginBottom: 4 }}>
              <span style={{ fontWeight: 700, fontSize: "1rem" }}>{match.job_title}</span>
              {eligibilityBadge(match.eligibility_status)}
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--muted)", marginBottom: 6 }}>
              {match.company_name}
              {match.location ? ` · ${match.location}` : ""}
              {match.work_mode ? ` · ${match.work_mode}` : ""}
            </div>

            {/* Skill tags */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {match.matched_skills.slice(0, 6).map((s) => (
                <span key={s} style={{ fontSize: "0.7rem", background: "rgba(34,197,94,0.15)", color: "#22c55e", border: "1px solid rgba(34,197,94,0.3)", padding: "1px 7px", borderRadius: "999px" }}>
                  ✓ {s}
                </span>
              ))}
              {match.missing_skills.slice(0, 4).map((s) => (
                <span key={s} style={{ fontSize: "0.7rem", background: "rgba(239,68,68,0.12)", color: "#ef4444", border: "1px solid rgba(239,68,68,0.25)", padding: "1px 7px", borderRadius: "999px" }}>
                  ✗ {s}
                </span>
              ))}
              {match.matched_skills.length + match.missing_skills.length > 10 && (
                <span style={{ fontSize: "0.7rem", color: "var(--muted)", padding: "1px 7px" }}>
                  +{match.matched_skills.length + match.missing_skills.length - 10} more
                </span>
              )}
            </div>
          </div>
        </div>

        {/* AI Explanation */}
        <div
          style={{
            marginTop: "0.85rem",
            fontSize: "0.82rem",
            color: "var(--muted)",
            lineHeight: 1.55,
            background: "rgba(255,255,255,0.03)",
            borderRadius: 8,
            padding: "0.6rem 0.75rem",
            borderLeft: `3px solid ${scoreColor(match.overall_score)}40`,
          }}
        >
          {match.explanation_text}
          {match.model_used && (
            <span style={{ marginLeft: 8, fontSize: "0.7rem", opacity: 0.6 }}>
              via {match.model_used}
            </span>
          )}
        </div>

        {/* Expandable breakdown */}
        {expanded && (
          <div style={{ marginTop: "0.85rem", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 1.5rem" }}>
            <ScoreBar label="Skills" value={match.skills_score} />
            <ScoreBar label="Experience" value={match.experience_score} />
            <ScoreBar label="Education" value={match.education_score} />
            <ScoreBar label="Location" value={match.location_score} />
            <ScoreBar label="Preferences" value={match.preference_score} />
            <ScoreBar label="Compensation" value={match.compensation_score} />
          </div>
        )}

        {/* Ineligibility reasons */}
        {match.ineligibility_reasons.length > 0 && expanded && (
          <div style={{ marginTop: "0.75rem", fontSize: "0.78rem", color: "#ef4444" }}>
            {match.ineligibility_reasons.map((r) => (
              <div key={r}>⚠ {r}</div>
            ))}
          </div>
        )}

        {/* Action row */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.9rem", alignItems: "center" }}>
          <button
            className="btn-primary"
            style={{ fontSize: "0.8rem", padding: "6px 14px" }}
            onClick={async () => {
              try {
                await api.prepareApplication(match.job_id);
                alert("Application prepared! You can review answers and track status in Applications.");
              } catch (e: any) {
                alert(e.message || "Failed to prepare application");
              }
            }}
          >
            📝 Prepare Application
          </button>
          <a
            href={match.canonical_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
            style={{ fontSize: "0.8rem", padding: "6px 14px", textDecoration: "none" }}
          >
            Apply Directly ↗
          </a>
          <button
            className="btn-secondary"
            style={{ fontSize: "0.8rem", padding: "6px 14px" }}
            onClick={() => setShowAnswerModal(true)}
          >
            🤖 Answer Question
          </button>
          <button
            className="btn-secondary"
            style={{ fontSize: "0.8rem", padding: "6px 14px", color: "var(--primary)" }}
            onClick={() => setShowInterviewModal(true)}
          >
            🎯 Interview Prep
          </button>
          <button
            className="btn-secondary"
            style={{ fontSize: "0.8rem", padding: "6px 14px" }}
            onClick={() => setExpanded((p) => !p)}
          >
            {expanded ? "Hide Breakdown" : "Score Breakdown"}
          </button>
        </div>
      </div>
    </>
  );
}

// ─── Summary stats bar ────────────────────────────────────────────────────────
function StatsBar({ data }: { data: BatchMatchResponse }) {
  const avg =
    data.top_matches.length > 0
      ? Math.round(data.top_matches.reduce((a, m) => a + m.overall_score, 0) / data.top_matches.length)
      : 0;
  const ineligible = data.total_jobs_evaluated - data.eligible_jobs;

  const stats = [
    { label: "Jobs Evaluated", value: data.total_jobs_evaluated, color: "var(--primary)" },
    { label: "Eligible", value: data.eligible_jobs, color: "#22c55e" },
    { label: "Need Review", value: data.top_matches.filter(m => m.eligibility_status === "review").length, color: "#f59e0b" },
    { label: "Ineligible", value: ineligible, color: "#ef4444" },
    { label: "Avg Score", value: avg, color: scoreColor(avg) },
    { label: "AI Provider", value: data.provider_used, color: "var(--muted)" },
  ];

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginBottom: "1.5rem" }}>
      {stats.map((s) => (
        <div
          key={s.label}
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            padding: "0.6rem 1rem",
            flex: "1 1 120px",
            textAlign: "center",
          }}
        >
          <div style={{ fontSize: "1.3rem", fontWeight: 800, color: s.color }}>{s.value}</div>
          <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginTop: 2 }}>{s.label}</div>
        </div>
      ))}
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function MatchesPage() {
  const [data, setData] = useState<BatchMatchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(50);
  const [filter, setFilter] = useState<"all" | "eligible" | "review" | "ineligible">("all");
  const [minScore, setMinScore] = useState(0);

  const runMatching = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.runBatchMatch(limit);
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Matching failed");
    } finally {
      setLoading(false);
    }
  }, [limit]);

  const filtered = data?.top_matches.filter((m) => {
    if (filter !== "all" && m.eligibility_status !== filter) return false;
    if (m.overall_score < minScore) return false;
    return true;
  }) ?? [];

  return (
    <main style={{ maxWidth: 900, margin: "0 auto", padding: "2rem 1rem" }}>
      {/* Page header */}
      <div style={{ marginBottom: "1.5rem" }}>
        <h1 style={{ fontSize: "1.75rem", fontWeight: 800, margin: 0 }}>AI Job Matches</h1>
        <p style={{ color: "var(--muted)", marginTop: 4, fontSize: "0.9rem" }}>
          Your profile is compared against discovered jobs using semantic embeddings and skill analysis.
        </p>
      </div>

      {/* Controls */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "0.75rem",
          alignItems: "center",
          marginBottom: "1.5rem",
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 12,
          padding: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <label style={{ fontSize: "0.8rem", color: "var(--muted)" }}>Max jobs:</label>
          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            style={{ background: "rgba(255,255,255,0.07)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 8px", fontSize: "0.85rem" }}
          >
            {[20, 50, 100, 200].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>

        <button
          className="btn-primary"
          onClick={runMatching}
          disabled={loading}
          style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
        >
          {loading ? (
            <>
              <span style={{ display: "inline-block", width: 14, height: 14, border: "2px solid currentColor", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.6s linear infinite" }} />
              Running AI Matching…
            </>
          ) : "▶ Run AI Matching"}
        </button>

        {data && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--muted)" }}>Filter:</label>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value as typeof filter)}
                style={{ background: "rgba(255,255,255,0.07)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 8px", fontSize: "0.85rem" }}
              >
                <option value="all">All</option>
                <option value="eligible">Eligible</option>
                <option value="review">Review</option>
                <option value="ineligible">Ineligible</option>
              </select>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--muted)" }}>Min score:</label>
              <input
                type="number"
                min={0}
                max={100}
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                style={{ width: 56, background: "rgba(255,255,255,0.07)", border: "1px solid var(--border)", color: "var(--text)", borderRadius: 6, padding: "4px 8px", fontSize: "0.85rem" }}
              />
            </div>
          </>
        )}
      </div>

      {/* Error */}
      {error && (
        <div style={{ background: "rgba(239,68,68,0.1)", border: "1px solid #ef4444", borderRadius: 10, padding: "0.75rem 1rem", marginBottom: "1rem", color: "#ef4444", fontSize: "0.85rem" }}>
          ⚠ {error}
        </div>
      )}

      {/* Empty / idle state */}
      {!data && !loading && (
        <div style={{ textAlign: "center", padding: "4rem 1rem", color: "var(--muted)" }}>
          <div style={{ fontSize: "3rem", marginBottom: "1rem" }}>🧠</div>
          <div style={{ fontSize: "1.1rem", fontWeight: 600, marginBottom: "0.5rem" }}>No matches yet</div>
          <div style={{ fontSize: "0.85rem" }}>
            Click <strong>Run AI Matching</strong> to analyse discovered jobs against your profile.
            <br />Make sure you have jobs ingested first (Find Jobs → Ingest).
          </div>
        </div>
      )}

      {/* Results */}
      {data && (
        <>
          <StatsBar data={data} />

          {filtered.length === 0 ? (
            <div style={{ textAlign: "center", padding: "2rem", color: "var(--muted)" }}>
              No matches for the current filter. Try adjusting the filter or minimum score.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {filtered.map((m) => (
                <MatchCard key={m.job_id} match={m} />
              ))}
            </div>
          )}

          <div style={{ marginTop: "1.5rem", fontSize: "0.75rem", color: "var(--muted)", textAlign: "center" }}>
            Showing {filtered.length} of {data.total_jobs_evaluated} evaluated jobs · AI provider: {data.provider_used}
          </div>
        </>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </main>
  );
}
