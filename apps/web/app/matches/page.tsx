"use client";

import { useState, useEffect, useRef } from "react";
import { api, BatchMatchResponse, MatchResult } from "@/lib/api";

// ─── Score colour helpers ─────────────────────────────────────────────────────
function scoreColor(score: number): string {
  if (score >= 75) return "#236344"; // green-500
  if (score >= 60) return "#835300"; // amber-500
  return "#a3343a"; // red-500
}

function eligibilityBadge(status: string) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    eligible: { label: "Eligible ✓", color: "#236344", bg: "rgba(34,197,94,0.12)" },
    review: { label: "Review ⚠", color: "#835300", bg: "rgba(245,158,11,0.12)" },
    ineligible: { label: "Ineligible ✗", color: "#a3343a", bg: "rgba(239,68,68,0.12)" },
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

function MatchScore({ score }: { score: number }) {
  return <div className="match-score" aria-label={`Fit score ${score} out of 100`}>
    <strong style={{ color: scoreColor(score) }}>{score}</strong>
    <span>Fit score</span>
  </div>;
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
      <div style={{ height: 4, background: "#dce6ef", borderRadius: 4, overflow: "hidden" }}>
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
          background: "var(--card)",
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
            color: "var(--foreground)",
            fontSize: "0.875rem",
            resize: "vertical",
            boxSizing: "border-box",
          }}
        />
        {error && <p style={{ color: "#a3343a", fontSize: "0.8rem", marginTop: "0.5rem" }}>{error}</p>}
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
          <button className="btn btn-primary" onClick={ask} disabled={loading || !question.trim()} style={{ flex: 1 }}>
            {loading ? "Generating…" : "Generate Answer"}
          </button>
          <button className="btn btn-secondary" onClick={onClose}>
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
          background: "var(--card)",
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
          Target role: <strong style={{ color: "var(--foreground)" }}>{jobTitle}</strong> at <strong style={{ color: "var(--primary)" }}>{companyName}</strong>
        </p>

        {loading && <div style={{ textAlign: "center", padding: "2rem", color: "var(--muted)" }}>Analyzing requirements & tailoring questions…</div>}
        {error && <div style={{ color: "#a3343a", fontSize: "0.85rem" }}>{error}</div>}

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
                    background: "#f2f6fa",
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
                        <div key={i} style={{ fontSize: "0.75rem", color: "var(--foreground)", marginTop: 2 }}>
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
  const [tracking, setTracking] = useState(false);
  const [tracked, setTracked] = useState(false);
  const [trackError, setTrackError] = useState("");

  async function trackApplication() {
    setTracking(true);
    setTrackError("");
    try {
      await api.prepareApplication(match.job_id);
      setTracked(true);
    } catch (error) {
      setTrackError(error instanceof Error ? error.message : "Could not track this job. Try again.");
    } finally {
      setTracking(false);
    }
  }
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
      <article className="match-card">
        {/* Header row */}
        <div style={{ display: "flex", gap: "1rem", alignItems: "flex-start" }}>
          <MatchScore score={match.overall_score} />

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem", marginBottom: 4 }}>
              <h3>{match.job_title}</h3>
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
                <span key={s} style={{ fontSize: "0.7rem", background: "rgba(34,197,94,0.15)", color: "#236344", border: "1px solid rgba(34,197,94,0.3)", padding: "1px 7px", borderRadius: "999px" }}>
                  ✓ {s}
                </span>
              ))}
              {match.missing_skills.slice(0, 4).map((s) => (
                <span key={s} style={{ fontSize: "0.7rem", background: "rgba(239,68,68,0.12)", color: "#a3343a", border: "1px solid rgba(239,68,68,0.25)", padding: "1px 7px", borderRadius: "999px" }}>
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
            background: "#f2f6fa",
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
          <div style={{ marginTop: "0.75rem", fontSize: "0.78rem", color: "#a3343a" }}>
            {match.ineligibility_reasons.map((r) => (
              <div key={r}>⚠ {r}</div>
            ))}
          </div>
        )}

        <div className="match-card-actions">
          <a
            href={match.canonical_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
            style={{ textDecoration: "none" }}
          >
            Open listing ↗
          </a>
          {tracked ? <a href="/applications#tracker">Tracked · Open applications</a> :
            <button className="btn btn-secondary" disabled={tracking} onClick={trackApplication}>
              {tracking ? "Tracking…" : "Track application"}
            </button>}
          <button
            className="btn btn-secondary"
            style={{ fontSize: "0.8rem", padding: "6px 14px" }}
            onClick={() => setShowAnswerModal(true)}
          >
            🤖 Answer Question
          </button>
          <button
            className="btn btn-secondary"
            style={{ fontSize: "0.8rem", padding: "6px 14px", color: "var(--primary)" }}
            onClick={() => setShowInterviewModal(true)}
          >
            🎯 Interview Prep
          </button>
          <button
            className="btn btn-secondary"
            style={{ fontSize: "0.8rem", padding: "6px 14px" }}
            aria-expanded={expanded}
            onClick={() => setExpanded((p) => !p)}
          >
            {expanded ? "Hide Breakdown" : "Score Breakdown"}
          </button>
        </div>
        {trackError && <p role="alert" className="match-error">{trackError}</p>}
      </article>
    </>
  );
}

function StatsBar({ data, filter, onFilter }: {
  data: BatchMatchResponse;
  filter: string;
  onFilter: (filter: string) => void;
}) {
  const statuses = [
    ["all", "All evaluated"],
    ["eligible", "Eligible"],
    ["review", "Needs review"],
    ["ineligible", "Ineligible"],
  ] as const;
  return (
    <div className="match-summary" role="group" aria-label="Filter by eligibility">
      {statuses.map(([status, label]) => (
        <button key={status} type="button" aria-pressed={filter === status} onClick={() => onFilter(status)}>
          <strong>{status === "all" ? data.top_matches.length :
            data.top_matches.filter(match => match.eligibility_status === status).length}</strong>
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

export default function MatchesPage() {
  const [data, setData] = useState<BatchMatchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(20);
  const [filter, setFilter] = useState("all");
  const [minScore, setMinScore] = useState(0);
  const [query, setQuery] = useState("");

  const run = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState("");
  useEffect(() => () => run.current?.abort(), []);

  const runMatching = async () => {
    if (run.current) return;
    const controller = new AbortController();
    run.current = controller;
    setLoading(true);
    setError("");
    setData(null);
    setProgress("Loading recent listings…");
    try {
      const ids = await api.listRecentMatchJobIds(limit,
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]));
      const matches: MatchResult[] = [];
      let completed = 0;
      let failed = 0;
      let next = 0;
      const publish = () => {
        setData({
          total_jobs_evaluated: matches.length,
          eligible_jobs: matches.filter(match => match.eligibility_status === "eligible").length,
          top_matches: [...matches].sort((a, b) => b.overall_score - a.overall_score),
          provider_used: matches[0]?.model_used || "—",
        });
      };
      setProgress(`Processed 0 of ${ids.length} listings`);
      async function evaluate() {
        while (!controller.signal.aborted && next < ids.length) {
          const id = ids[next++];
          try {
            const match = await api.matchSingleJob(id,
              AbortSignal.any([controller.signal, AbortSignal.timeout(130000)]));
            if (controller.signal.aborted) return;
            matches.push(match);
          } catch {
            if (controller.signal.aborted) return;
            failed++;
          }
          completed++;
          publish();
          setProgress(`Processed ${completed} of ${ids.length} listings${failed ? ` · ${failed} failed` : ""}`);
        }
      }
      await Promise.all(Array.from({ length: Math.min(2, ids.length) }, evaluate));
      if (controller.signal.aborted) {
        setProgress(`Stopped after ${completed} of ${ids.length} listings. Completed matches are shown below.`);
      } else if (failed && !matches.length) {
        setError("No listings could be evaluated. Check the AI provider in Settings and retry.");
      } else if (!ids.length) {
        publish();
      }
    } catch (error) {
      if (controller.signal.aborted) setProgress("Matching stopped.");
      else setError(error instanceof Error ? error.message : "Matching failed. Try again.");
    } finally {
      run.current = null;
      setLoading(false);
    }
  };

  const search = query.trim().toLowerCase();
  const filtered = data?.top_matches.filter(match =>
    (filter === "all" || match.eligibility_status === filter) &&
    match.overall_score >= minScore &&
    `${match.job_title} ${match.company_name} ${match.matched_skills.join(" ")}`.toLowerCase().includes(search)
  ) ?? [];

  return (
    <div className="dashboard-surface matches-surface">
    <div className="page-container matches-workspace">
      <header className="matches-header">
        <h1>AI Job Matches</h1>
        <p>Compare recent listings against your profile and primary résumé.</p>
      </header>

      <div className="matches-layout">
      <aside className="matches-sidebar">
      <section className="glass-card match-run" aria-label="Matching controls">
        <div>
          <h2>Matching setup</h2>
          {progress && <p role="status">{progress}</p>}
        </div>
        <form className="match-controls" onSubmit={event => { event.preventDefault(); void runMatching(); }}>
          <label>Listings to evaluate
            <select value={limit} disabled={loading} onChange={event => setLimit(Number(event.target.value))}>
              {[20, 50, 100, 200].map(count => <option key={count}>{count}</option>)}
            </select>
          </label>
          <button className="btn btn-primary" disabled={loading}>{loading ? "Evaluating…" : "Run AI Matching"}</button>
          {loading && <button type="button" className="btn btn-secondary" onClick={() => run.current?.abort()}>Stop</button>}
        </form>
      </section>
      <nav className="matches-resources" aria-label="Related pages">
        <a href="/resumes">Manage résumés</a>
        <a href="/jobs">Browse jobs</a>
      </nav>
      </aside>
      <div className="matches-content">
      {error && <p role="alert" className="match-error">{error}</p>}
      {loading && !data && <section className="glass-card match-empty">
        <h2>Finding matches</h2>
        <p>Results will appear here as listings finish.</p>
      </section>}

      {!data && !loading && !error && (
        <section className="glass-card match-empty">
          <h2>Your shortlist</h2>
          <p>Run matching to see which jobs fit your skills and which requirements need a closer look.</p>
        </section>
      )}

      {data && (
        <section aria-labelledby="match-results-heading">
          <div className="match-results-heading">
            <h2 id="match-results-heading">Match results</h2>
            <span>{data.provider_used}</span>
          </div>
          <StatsBar data={data} filter={filter} onFilter={setFilter} />
          <div className="match-controls match-filters">
            <label>Search matches<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Role, company, or skill" /></label>
            <label>Minimum score
              <select value={minScore} onChange={event => setMinScore(Number(event.target.value))}>
                <option value={0}>Any score</option>
                {[60, 70, 75, 80, 90].map(score => <option key={score} value={score}>{score}+</option>)}
              </select>
            </label>
            {(query || filter !== "all" || minScore > 0) && (
              <button type="button" className="btn btn-secondary" onClick={() => { setQuery(""); setFilter("all"); setMinScore(0); }}>Clear filters</button>
            )}
          </div>
          <p className="match-result-count" role="status">Showing {filtered.length} of {data.total_jobs_evaluated} evaluated jobs</p>
          {filtered.length ? <div className="match-results">{filtered.map(match => <MatchCard key={match.job_id} match={match} />)}</div>
            : <p>{data.total_jobs_evaluated ? "No matches meet these filters." : "No jobs were evaluated. Refresh listings in Find Jobs and try again."}</p>}
        </section>
      )}
      </div>
      </div>
    </div>
    </div>
  );
}
