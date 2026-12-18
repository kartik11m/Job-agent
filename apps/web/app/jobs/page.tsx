"use client";

import { useEffect, useRef, useState } from "react";
import GoogleJobsSearch from "@/components/GoogleJobsSearch";
import { api, JobListing } from "@/lib/api";
import { RecruitingContactFinder } from "@/components/RecruitingContactFinder";
import { JobSourcesModal } from "@/components/JobSourcesModal";

const externalBoards = [
  ["LinkedIn", "https://www.linkedin.com/jobs/"],
  ["Indeed India", "https://in.indeed.com/"],
  ["Naukri", "https://www.naukri.com/"],
  ["Instahyre", "https://www.instahyre.com/"],
  ["Cutshort", "https://cutshort.io/"],
  ["Wellfound", "https://wellfound.com/jobs"],
  ["Internshala", "https://internshala.com/"],
  ["Workable", "https://jobs.workable.com/"],
  ["Glassdoor", "https://www.glassdoor.co.in/"],
  ["Foundit", "https://www.foundit.in/"],
  ["Hirist", "https://www.hirist.tech/"],
  ["YC startup jobs", "https://www.ycombinator.com/jobs"],
  ["We Work Remotely", "https://weworkremotely.com/"],
  ["Remote OK", "https://remoteok.com/"],
  ["Remotive", "https://remotive.com/"],
  ["FlexJobs", "https://www.flexjobs.com/"],
] as const;

const starterSources = [
  { name: "Remote OK", source_type: "feed_remoteok", boards: [] },
  { name: "Remotive", source_type: "feed_remotive", boards: [] },
  { name: "We Work Remotely", source_type: "feed_weworkremotely", boards: [] },
  { name: "Lever technology boards", source_type: "ats_lever", boards: ["cloudinary"] },
  { name: "SmartRecruiters employer boards", source_type: "ats_smartrecruiters", boards: ["BoschGroup", "Visa"] },
];

function descriptionPreview(description: string) {
  const template = document.createElement("template");
  let text = description;
  // Stored feeds may wrap HTML in an extra layer of escaped entities.
  for (let layer = 0; layer < 2; layer++) {
    template.innerHTML = text.replace(/<\/(?:p|div|li|h[1-6])>|<br\s*\/?>/gi, "$& ");
    template.content.querySelectorAll("script, style").forEach(node => node.remove());
    text = template.content.textContent || "";
  }
  return text.replace(/\s+/g, " ").trim();
}

export default function JobsPage() {
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loadError, setLoadError] = useState<string | null>(null);
  const activeFilters = useRef({ title: "", company: "", work_mode: "", country: "", supports_autofill: false, sort: "recent" as "recent" | "resume_fit" });
  const requestId = useRef(0);
  const [loading, setLoading] = useState(true);
  const [addingBoards, setAddingBoards] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [isSourcesModalOpen, setIsSourcesModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filters
  const [titleFilter, setTitleFilter] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [autofillOnly, setAutofillOnly] = useState(false);
  const [sort, setSort] = useState<"recent" | "resume_fit">("recent");
  const [country, setCountry] = useState("");
  const [workModeFilter, setWorkModeFilter] = useState("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  async function addStarterBoards() {
    setAddingBoards(true);
    try {
      const existing = await api.listJobSources();
      const missing = starterSources.filter(source => !existing.some(item => item.name === source.name));
      for (const { name, source_type, boards } of missing) {
        await api.createJobSource({ name, source_type, capabilities: { board_tokens: boards }, is_enabled: true });
      }
      if (missing.length) await handleRunIngestion();
      else showToast("Starter boards are already configured. Use Manage Sources to check which are enabled.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not add starter boards.");
    } finally {
      setAddingBoards(false);
    }
  }

  const loadJobs = async (pageNum = 1) => {
    const id = ++requestId.current;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.listJobs({ ...activeFilters.current, page: pageNum });
      if (id !== requestId.current) return;
      setJobs(res.items);
      setTotal(res.total);
      setPageSize(res.page_size);
      setPage(pageNum);
    } catch (error) {
      if (id === requestId.current) setLoadError(error instanceof Error ? error.message : "Could not load jobs.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    void loadJobs();
  }, []);

  function changeSort(value: "recent" | "resume_fit") {
    setSort(value);
    activeFilters.current = { ...activeFilters.current, sort: value };
    void loadJobs(1);
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    activeFilters.current = { title: titleFilter, company: companyFilter, work_mode: workModeFilter, country: country.trim(), supports_autofill: autofillOnly, sort };
    void loadJobs();
  };

  const [startingRankedQueue, setStartingRankedQueue] = useState(false);
  const [rankedQueueMessage, setRankedQueueMessage] = useState("");

  const [queueState, setQueueState] = useState({ running: false, paused: false, status: "" });
  const [queueControl, setQueueControl] = useState<"pause" | "resume" | null>(null);
  const controlRequest = useRef("");
  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== window || event.origin !== location.origin || event.data?.type !== "job-agent-ranked-status") return;
      if (event.data.ok) {
        if (event.data.status && !event.data.requestId) setRankedQueueMessage(message => message.startsWith("Started ") ? "" : message);
        setQueueState({ running: event.data.running === true, paused: event.data.paused === true,
          status: typeof event.data.status === "string" ? event.data.status : "" });
      }
      if (controlRequest.current && event.data.requestId === controlRequest.current) {
        controlRequest.current = "";
        setQueueControl(null);
        setRankedQueueMessage(event.data.ok ? "" : event.data.error || "Could not update the queue.");
      }
    }
    let active = true;
    let accountId: string | undefined;
    function refresh() {
      if (active && accountId) window.postMessage({ type: "job-agent-ranked-control", action: "status", accountId }, location.origin);
    }
    api.getChromeAccount().then(account => { accountId = account.id; refresh(); }).catch(() => {});
    window.addEventListener("message", receive);
    refresh();
    const interval = window.setInterval(refresh, 2000);
    return () => {
      active = false;
      window.removeEventListener("message", receive);
      window.clearInterval(interval);
    };
  }, []);

  function changeQueue(action: "pause" | "resume") {
    const requestId = crypto.randomUUID();
    controlRequest.current = requestId;
    setQueueControl(action);
    void api.getChromeAccount().then(account => {
      window.postMessage({ type: "job-agent-ranked-control", action, requestId, accountId: account.id }, location.origin);
    }).catch(() => { setQueueControl(null); setRankedQueueMessage("Sign in again, then retry."); });
    window.setTimeout(() => {
      if (controlRequest.current !== requestId) return;
      controlRequest.current = "";
      setQueueControl(null);
      setRankedQueueMessage("The extension has not acknowledged the request. Check its dashboard for the queue status.");
    }, 20000);
  }

  async function startRankedQueue() {
    setStartingRankedQueue(true);
    setRankedQueueMessage("Loading Greenhouse jobs in résumé order…");
    try {
      const account = await api.getChromeAccount();
      const filters = { ...activeFilters.current, supports_autofill: true, sort: "resume_fit" as const, page_size: 100 };
      const first = await api.listJobs({ ...filters, page: 1 });
      if (first.total > 1000) throw new Error("Narrow your search before starting the queue.");
      const results = [...first.items];
      for (let page = 2; page <= Math.ceil(first.total / first.page_size); page++) {
        const next = await api.listJobs({ ...filters, page });
        results.push(...next.items);
      }
      const id = crypto.randomUUID();
      const jobs = results.map(job => ({ url: job.canonical_url, title: job.title, company: job.company_name }));
      const result = await new Promise<{ ok: boolean; count?: number; error?: string }>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          window.removeEventListener("message", receive);
          reject(new Error("Job Agent did not respond. Reload the extension in Chrome and refresh Find Jobs."));
        }, 10000);
        function receive(event: MessageEvent) {
          if (event.source !== window || event.origin !== location.origin ||
              event.data?.type !== "job-agent-ranked-jobs-result" || event.data.requestId !== id) return;
          clearTimeout(timer);
          window.removeEventListener("message", receive);
          resolve(event.data);
        }
        window.addEventListener("message", receive);
        window.postMessage({ type: "job-agent-start-ranked-jobs", requestId: id, jobs, accountId: account.id }, location.origin);
      });
      if (!result.ok) throw new Error(result.error || "Could not start the queue.");
      setQueueState({ running: true, paused: false, status: "" });
      setRankedQueueMessage(`Started ${result.count} Greenhouse jobs. Follow progress in the extension dashboard.`);
    } catch (error) {
      setRankedQueueMessage(error instanceof Error ? error.message : "Could not start the queue.");
    } finally {
      setStartingRankedQueue(false);
    }
  }

  const handleRunIngestion = async () => {
    try {
      setIngesting(true);
      const result = await api.triggerIngestion();
      showToast(result.message);
      await loadJobs(1);
    } catch (err: any) {
      alert("Ingestion failed: " + err.message);
    } finally {
      setIngesting(false);
    }
  };

  const handlePrepareApp = async (jobId: string) => {
    try {
      await api.prepareApplication(jobId);
      showToast("Application prepared! Track it in the Applications tab.");
    } catch (err: any) {
      alert("Failed to prepare application: " + err.message);
    }
  };

  return (
    <>
    <div className="dashboard-surface jobs-surface">
    <div className="page-container">
      {toastMessage && <div className="save-toast">✓ {toastMessage}</div>}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: "1.8rem", color: "var(--foreground)" }}>
            Find Jobs
          </h1>
          <p style={{ color: "var(--muted)", marginTop: 4 }}>
            Search imported employer listings or open more job boards directly.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            className="btn btn-secondary"
            onClick={() => setIsSourcesModalOpen(true)}
          >
            Manage sources
          </button>
          <button
            className="btn btn-primary"
            onClick={handleRunIngestion}
            disabled={ingesting || addingBoards}
          >
            {ingesting ? "Refreshing…" : "Refresh listings"}
          </button>
        </div>
      </div>

      <GoogleJobsSearch />

      {/* Filter Bar */}
      <form onSubmit={handleSearch} className="glass-card jobs-search">
        <div className="jobs-filter-grid">
          <div className="form-group">
            <label htmlFor="job-keyword">Job Title or Keyword</label>
            <input
              type="text" id="job-keyword"
              placeholder="e.g. Python, Full Stack, Engineer"
              value={titleFilter}
              onChange={(e) => setTitleFilter(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="job-company">Company Name</label>
            <input
              type="text" id="job-company"
              placeholder="e.g. Cloudflare, Stripe"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="job-work-mode">Work Mode</label>
            <select id="job-work-mode"
              value={workModeFilter}
              onChange={(e) => setWorkModeFilter(e.target.value)}
            >
              <option value="">All Modes</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="On-site">On-site</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="jobs-country">Country</label>
            <input id="jobs-country" list="job-countries" value={country} maxLength={80}
              onChange={event => setCountry(event.target.value)} placeholder="Any country" />
            <datalist id="job-countries">
              {["India", "United States", "United Kingdom", "Canada", "Germany", "Australia", "Singapore", "United Arab Emirates", "Netherlands"].map(name => <option key={name} value={name} />)}
            </datalist>
          </div>
          <div className="form-group">
            <label htmlFor="jobs-sort">Sort by</label>
            <select id="jobs-sort" value={sort} onChange={e => changeSort(e.target.value === "resume_fit" ? "resume_fit" : "recent")}>
              <option value="recent">Newest listings</option>
              <option value="resume_fit">Primary résumé fit</option>
            </select>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 42 }}>
            <input type="checkbox" checked={autofillOnly} onChange={e => setAutofillOnly(e.target.checked)} />
            Supports autofill
          </label>
          <button type="submit" className="btn btn-primary">
            Search
          </button>
        </div>
        {sort === "resume_fit" && <p style={{ color: "var(--muted)", marginTop: 12 }}>
          Ranks by the share of listed skills found in your <a href="/resumes">primary résumé</a>. Check location and eligibility before applying.
        </p>}
      </form>

      <div className="jobs-layout">
      <section className="jobs-results" aria-label="Job results">
      <nav aria-label="Job result pages" className="dashboard-section-title" style={{ marginBottom: 12 }}>
        <span>Page {page} of {Math.max(1, Math.ceil(total / pageSize))}</span>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-secondary" disabled={loading || page <= 1} onClick={() => loadJobs(page - 1)}>Previous</button>
          <button className="btn btn-secondary" disabled={loading || page * pageSize >= total} onClick={() => loadJobs(page + 1)}>Next</button>
        </div>
      </nav>
      {/* Results Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
          {!loading && !loadError && activeFilters.current.sort === "resume_fit" && <span>Sorted by primary résumé fit · </span>}
          {!loading && !loadError && (jobs.length
            ? `Showing ${((page - 1) * pageSize + 1).toLocaleString()}–${((page - 1) * pageSize + jobs.length).toLocaleString()} of ${total.toLocaleString()} jobs`
            : "No matching jobs")}
        </div>
      </div>

      {/* Jobs List */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "60px 0", color: "var(--muted)" }}>
          Loading job listings...
        </div>
      ) : loadError ? (
        <div className="glass-card" role="alert">
          <p>{loadError}</p>
          <button className="btn btn-secondary" onClick={() => loadJobs(page)}>Retry</button>
        </div>
      ) : jobs.length === 0 ? (
        <div className="glass-card" style={{ textAlign: "center", padding: "40px 20px" }}>
          <h3 style={{ marginBottom: 8, color: "var(--foreground)" }}>No jobs match this search</h3>
          <p style={{ color: "var(--muted)", marginBottom: 20 }}>
            Try a broader search or refresh listings to check for new openings.
          </p>
          <button
            className="btn btn-primary"
            onClick={handleRunIngestion}
            disabled={ingesting || addingBoards}
          >
            {ingesting ? "⚡ Discovering..." : "Refresh listings"}
          </button>
        </div>
      ) : (
        <div className="items-list">
          {jobs.map((job) => (
            <article key={job.id} className="item-card jobs-card">
              <div className="jobs-card-heading">
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--foreground)" }}>
                    {job.title}
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--primary)" }}>{job.company_name}</strong>
                    <span style={{ color: "var(--muted)" }}>•</span>
                    <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
                      {job.location || "Location unspecified"}
                    </span>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        background: job.work_mode === "Remote" ? "rgba(34, 197, 94, 0.15)" : "rgba(99, 102, 241, 0.15)",
                        color: job.work_mode === "Remote" ? "var(--success)" : "var(--accent)",
                        padding: "2px 8px",
                        borderRadius: 4,
                        fontWeight: 600,
                      }}
                    >
                      {job.work_mode}
                    </span>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        background: "rgba(56, 189, 248, 0.12)",
                        color: "var(--primary)",
                        padding: "2px 8px",
                        borderRadius: 4,
                      }}
                    >
                      {job.source_name}
                    </span>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                  <button
                    onClick={() => handlePrepareApp(job.id)}
                    className="btn btn-secondary"
                    style={{ fontSize: "0.85rem", padding: "6px 12px" }}
                  >
                    Track / Prepare
                  </button>
                  <a
                    href={job.canonical_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary"
                    style={{ fontSize: "0.85rem", padding: "6px 14px" }}
                  >
                    Open listing ↗
                  </a>
                </div>
              </div>

              <RecruitingContactFinder job={job} />

              {/* Skills Tags */}
              {job.required_skills && job.required_skills.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {job.required_skills.slice(0, 8).map((skill, idx) => (
                    <span
                      key={idx}
                      style={{
                        fontSize: "0.75rem",
                        background: "#edf3f8",
                        border: "1px solid var(--card-border)",
                        color: "var(--muted)",
                        padding: "2px 8px",
                        borderRadius: 4,
                      }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              {job.supports_autofill && <p style={{ color: "var(--success)", marginTop: 8 }}>Supports autofill</p>}
              {!!job.matched_resume_skills?.length && <p style={{ color: "var(--muted)", marginTop: 8 }}>
                Résumé skills matched · {job.matched_resume_skills.join(", ")}
              </p>}
              {/* Description Snippet */}
              {job.description && <p
                style={{
                  fontSize: "0.88rem",
                  color: "var(--muted)",
                  lineHeight: 1.5,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {descriptionPreview(job.description)}
              </p>}
            </article>
          ))}
        </div>
      )}

      </section>
      <aside className="jobs-tools" aria-label="Job tools">
      <section className="glass-card jobs-tool">
        <h2>Greenhouse queue</h2>
        <button className="btn btn-primary" type="button" disabled={startingRankedQueue || loading || queueState.running || queueState.paused} onClick={startRankedQueue}>
          {startingRankedQueue ? "Starting queue…" : "Start ranked Auto-Apply"}
        </button>
        <button className="btn btn-secondary" type="button" style={{ marginTop: 8 }}
          disabled={!!queueControl || (!queueState.running && !queueState.paused)}
          onClick={() => changeQueue(queueState.paused ? "resume" : "pause")}>
          {queueControl === "pause" ? "Pausing…" : queueControl === "resume" ? "Resuming…" : queueState.paused ? "Resume" : "Pause"}
        </button>
        <p style={{ marginTop: 8, color: "var(--muted)" }}>Uses your current search and primary résumé. Jobs with missing answers go to Pending.</p>
        <p role="status">{rankedQueueMessage || queueState.status}</p>
      </section>
      <details className="glass-card job-platform-directory jobs-tool">
        <summary>Explore more job platforms</summary>
        <div>
          <p>Import starter feeds from remote job sites and employer boards. Manage automatic imports in Manage Sources.</p>
          <button className="btn btn-primary" type="button" disabled={addingBoards || ingesting} onClick={addStarterBoards}>
            {addingBoards ? "Adding and importing…" : "Add and import starter boards"}
          </button>
          <h2>Search on other job sites</h2>
          <nav aria-label="External job sites">
            {externalBoards.map(([name, url]) => <a className="btn btn-secondary" key={name} href={url} target="_blank" rel="noopener noreferrer">{name} ↗</a>)}
          </nav>
        </div>
      </details>

      </aside>
      </div>
      </div>
      </div>

      <JobSourcesModal
        isOpen={isSourcesModalOpen}
        onClose={() => setIsSourcesModalOpen(false)}
        onSourcesUpdated={() => loadJobs(1)}
      />
    </>
  );
}
