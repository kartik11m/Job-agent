"use client";

import { useEffect, useState } from "react";
import { api, JobListing } from "@/lib/api";
import { JobSourcesModal } from "@/components/JobSourcesModal";

export default function JobsPage() {
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [isSourcesModalOpen, setIsSourcesModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filters
  const [titleFilter, setTitleFilter] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [workModeFilter, setWorkModeFilter] = useState("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const loadJobs = async (pageNum = page) => {
    try {
      setLoading(true);
      const res = await api.listJobs({
        title: titleFilter || undefined,
        company: companyFilter || undefined,
        work_mode: workModeFilter || undefined,
        page: pageNum,
      });
      setJobs(res.items);
      setTotal(res.total);
    } catch {
      // API may be initializing
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadJobs(1);
  }, [workModeFilter]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    loadJobs(1);
  };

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
    <div className="page-container">
      {toastMessage && <div className="save-toast">✓ {toastMessage}</div>}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, flexWrap: "wrap", gap: 16 }}>
        <div>
          <h1 style={{ fontSize: "1.8rem", color: "var(--foreground)" }}>
            Job Discovery & Feeds
          </h1>
          <p style={{ color: "var(--muted)", marginTop: 4 }}>
            Aggregated and deduplicated listings from official ATS feeds (Greenhouse, Lever) and open job platforms.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            className="btn btn-secondary"
            onClick={() => setIsSourcesModalOpen(true)}
          >
            ⚙️ Manage Sources
          </button>
          <button
            className="btn btn-primary"
            onClick={handleRunIngestion}
            disabled={ingesting}
          >
            {ingesting ? "⚡ Fetching & Deduplicating..." : "⚡ Run Ingestion Now"}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <form onSubmit={handleSearch} className="glass-card" style={{ marginBottom: 28, padding: 20 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr)) 100px", gap: 12, alignItems: "flex-end" }}>
          <div className="form-group">
            <label>Job Title or Keyword</label>
            <input
              type="text"
              placeholder="e.g. Python, Full Stack, Engineer"
              value={titleFilter}
              onChange={(e) => setTitleFilter(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Company Name</label>
            <input
              type="text"
              placeholder="e.g. Cloudflare, Stripe"
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Work Mode</label>
            <select
              value={workModeFilter}
              onChange={(e) => setWorkModeFilter(e.target.value)}
            >
              <option value="">All Modes</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="On-site">On-site</option>
            </select>
          </div>

          <button type="submit" className="btn btn-secondary" style={{ height: 42 }}>
            Search
          </button>
        </div>
      </form>

      {/* Results Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
          Showing <strong>{jobs.length}</strong> of <strong>{total}</strong> discovered opportunities
        </div>
      </div>

      {/* Jobs List */}
      {loading ? (
        <div style={{ textAlign: "center", padding: "60px 0", color: "var(--muted)" }}>
          Loading job listings...
        </div>
      ) : jobs.length === 0 ? (
        <div className="glass-card" style={{ textAlign: "center", padding: "40px 20px" }}>
          <h3 style={{ marginBottom: 8, color: "var(--foreground)" }}>No jobs found in local cache</h3>
          <p style={{ color: "var(--muted)", marginBottom: 20 }}>
            Click "Run Ingestion Now" to discover and index current openings from Greenhouse and open feeds.
          </p>
          <button
            className="btn btn-primary"
            onClick={handleRunIngestion}
            disabled={ingesting}
          >
            {ingesting ? "⚡ Discovering..." : "⚡ Run Ingestion Now"}
          </button>
        </div>
      ) : (
        <div className="items-list">
          {jobs.map((job) => (
            <div key={job.id} className="item-card" style={{ flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "flex-start", gap: 16 }}>
                <div>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--foreground)" }}>
                    {job.title}
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--primary)" }}>{job.company_name}</strong>
                    <span style={{ color: "var(--muted)" }}>•</span>
                    <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
                      📍 {job.location || "Remote"}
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
                    📝 Track / Prepare
                  </button>
                  <a
                    href={job.canonical_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary"
                    style={{ fontSize: "0.85rem", padding: "6px 14px" }}
                  >
                    View / Apply ↗
                  </a>
                </div>
              </div>

              {/* Skills Tags */}
              {job.required_skills && job.required_skills.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {job.required_skills.slice(0, 8).map((skill, idx) => (
                    <span
                      key={idx}
                      style={{
                        fontSize: "0.75rem",
                        background: "rgba(13, 19, 34, 0.9)",
                        border: "1px solid var(--card-border)",
                        color: "#94a3b8",
                        padding: "2px 8px",
                        borderRadius: 4,
                      }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}

              {/* Description Snippet */}
              <p
                style={{
                  fontSize: "0.88rem",
                  color: "#cbd5e1",
                  lineHeight: 1.5,
                  display: "-webkit-box",
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {job.description}
              </p>
            </div>
          ))}
        </div>
      )}

      <JobSourcesModal
        isOpen={isSourcesModalOpen}
        onClose={() => setIsSourcesModalOpen(false)}
        onSourcesUpdated={() => loadJobs(1)}
      />
    </div>
  );
}
