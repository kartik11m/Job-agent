"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api, type SavedGoogleJobStatus } from "@/lib/api";
import styles from "./GoogleJobsSearch.module.css";

const SELECTION_LIMIT = 200;

const savedDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
});

export default function GoogleJobsSearch() {
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("India");
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.searchGoogleJobs>>>();
  const [activeSearch, setActiveSearch] = useState<{ role: string; location: string }>();
  const [busy, setBusy] = useState<"search" | "more" | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [applicationStatus, setApplicationStatus] = useState<SavedGoogleJobStatus>("all");
  const unappliedOnly = applicationStatus === "unapplied";
  const [page, setPage] = useState(1);
  const [saved, setSaved] = useState<Awaited<ReturnType<typeof api.listSavedGoogleJobs>>>();
  const [savedError, setSavedError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [marking, setMarking] = useState<string>();
  const [markError, setMarkError] = useState<string>();
  const [undoing, setUndoing] = useState<string>();
  const [undoError, setUndoError] = useState<string>();
  const [removing, setRemoving] = useState<string>();
  const [removeError, setRemoveError] = useState<string>();
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<"remove" | "apply" | null>(null);
  const [bulkMessage, setBulkMessage] = useState("");
  const [bulkError, setBulkError] = useState("");
  const pageSelection = saved?.jobs.filter((job) => selection.has(job.job_key)).map((job) => job.job_key) || [];
  const actionsBusy = !!busy || !!bulkBusy || !!marking || !!removing || !!undoing;

  useEffect(() => {
    let active = true;
    setSaved(undefined);
    setSavedError(false);
    api.listSavedGoogleJobs(page, query, applicationStatus).then((data) => {
      if (active) setSaved(data);
    }).catch(() => {
      if (active) setSavedError(true);
    });
    return () => { active = false; };
  }, [page, query, applicationStatus, result, retry]);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!role.trim() || !location.trim()) return;
    await fetchPage({ role: role.trim(), location: location.trim() });
  }

  async function fetchPage(searchTerms: { role: string; location: string }, token?: string) {
    if (actionsBusy) return;
    setBusy(token ? "more" : "search");
    setError("");
    try {
      const response = await api.searchGoogleJobs(searchTerms.role, searchTerms.location, token);
      setActiveSearch(searchTerms);
      setResult(response);
      applyFilter("");
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "";
      setError(message.match(/"detail":"([^"]+)"/)?.[1] || "Google Jobs search failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function markApplied(jobKey: string) {
    if (actionsBusy) return;
    setMarking(jobKey);
    setMarkError(undefined);
    try {
      const { application_id } = await api.markGoogleJobApplied(jobKey);
      setSaved((current) => current && {
        ...current,
        jobs: current.jobs.map((job) => job.job_key === jobKey ? { ...job, application_id } : job),
      });
      if (unappliedOnly) {
        updateSelection([jobKey], false);
        if (page > 1 && saved?.jobs.length === 1 && !saved.has_more) setPage(page - 1);
      }
      setRetry((current) => current + 1);
    } catch {
      setMarkError(jobKey);
    } finally {
      setMarking(undefined);
    }
  }

  async function undoApplied(jobKey: string) {
    if (actionsBusy) return;
    setUndoing(jobKey);
    setUndoError(undefined);
    setBulkMessage("");
    try {
      const { tracker_retained } = await api.undoGoogleJobApplied(jobKey);
      updateSelection([jobKey], false);
      if (applicationStatus === "applied" && page > 1 && saved?.jobs.length === 1 && !saved.has_more) {
        setPage(page - 1);
      }
      setBulkMessage(tracker_retained
        ? "Moved to Not yet applied. The existing Applications tracker entry was kept."
        : "Moved to Not yet applied.");
      setRetry((current) => current + 1);
    } catch {
      setUndoError(jobKey);
    } finally {
      setUndoing(undefined);
    }
  }

  async function removeJob(jobKey: string, title: string) {
    if (actionsBusy || !window.confirm(`Remove “${title}” from Saved Google Jobs?`)) return;
    setRemoving(jobKey);
    setRemoveError(undefined);
    try {
      await api.removeSavedGoogleJob(jobKey);
      updateSelection([jobKey], false);
      if (saved?.jobs.length === 1 && page > 1) setPage(page - 1);
      setRetry((current) => current + 1);
    } catch {
      setRemoveError(jobKey);
    } finally {
      setRemoving(undefined);
    }
  }

  async function runBulkAction(action: "remove" | "apply") {
    if (actionsBusy || !selection.size) return;
    const confirmation = action === "remove"
      ? `Remove ${selection.size} selected jobs from Saved Google Jobs?`
      : `Mark ${selection.size} selected jobs as applied in the tracker?`;
    if (!window.confirm(confirmation)) return;
    const keys = [...selection];
    setBulkBusy(action);
    setBulkError("");
    setBulkMessage("");
    try {
      if (action === "remove") {
        const { removed } = await api.removeSavedGoogleJobs(keys);
        setBulkMessage(`Removed ${removed} saved ${removed === 1 ? "job" : "jobs"}.`);
        setPage(1);
      } else {
        const { tracked } = await api.markGoogleJobsApplied(keys);
        if (unappliedOnly) setPage(1);
        setBulkMessage(`${tracked} selected ${tracked === 1 ? "job is" : "jobs are"} in the Applications tracker.`);
      }
      setSelection(new Set());
      setRetry((current) => current + 1);
    } catch {
      setBulkError(action === "remove" ? "Could not remove the selected jobs. Try again." :
        "Could not mark the selected jobs as applied. Refresh the saved list and try again.");
    } finally {
      setBulkBusy(null);
    }
  }

  function updateSelection(keys: string[], checked: boolean) {
    const next = new Set(selection);
    for (const key of keys) {
      if (checked) next.add(key);
      else next.delete(key);
    }
    if (next.size > SELECTION_LIMIT) {
      setBulkError(`Select up to ${SELECTION_LIMIT} jobs at a time.`);
      return;
    }
    setBulkError("");
    setSelection(next);
  }

  function applyFilter(value: string) {
    setFilter(value);
    setQuery(value.trim());
    setPage(1);
  }

  return (
    <details className={styles.panel}>
      <summary className={styles.summary}>
        <span><strong>Google Jobs</strong><small>Search by role and location. New listings are saved to your account.</small></span>
        <span className={styles.chevron} aria-hidden="true" />
      </summary>

      <div className={styles.discovery}>
        <form onSubmit={search} className={styles.search}>
          <label>Role or keyword
            <input value={role} onChange={(event) => setRole(event.target.value)}
              placeholder="e.g. Full-stack developer" required maxLength={150} />
          </label>
          <label>Location
            <input value={location} onChange={(event) => setLocation(event.target.value)}
              required maxLength={150} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={actionsBusy || !role.trim() || !location.trim()}>
            {busy === "search" ? "Searching…" : "Search Google Jobs"}
          </button>
        </form>
        {error && <p className={styles.feedback} role="alert">{error}</p>}
        {result && activeSearch && (
          <div className={styles.more}>
            {result.next_page_token ? (
              <button type="button" className="btn btn-secondary" disabled={actionsBusy || result.remaining === 0}
                onClick={() => fetchPage(activeSearch, result.next_page_token || undefined)}>
                {busy === "more" ? "Loading more…" : "Load More"}
              </button>
            ) : <small>End of results</small>}
            <small>{activeSearch.role} · {activeSearch.location}</small>
          </div>
        )}
        {result && !error && (
          <p className={styles.feedback} role="status">
            Found {result.found} · Saved {result.added} new · {result.remaining} of {result.limit} searches left this UTC month
          </p>
        )}
      </div>

      <section className={styles.library} aria-labelledby="saved-google-jobs">
        <div className={styles.toolbar}>
          <h2 id="saved-google-jobs">Saved Google Jobs</h2>
          <form className={styles.filter} onSubmit={(event) => { event.preventDefault(); applyFilter(filter); }}>
            <input type="search" aria-label="Filter saved jobs by role, company, or location"
              placeholder="Role, company, or location" value={filter} maxLength={150}
              onChange={(event) => setFilter(event.target.value)} />
            <button className="btn btn-secondary" type="submit" disabled={actionsBusy}>Filter</button>
            {query && <button className="btn btn-secondary" type="button" disabled={actionsBusy} onClick={() => applyFilter("")}>Clear</button>}
          </form>
        </div>
        <label className={styles.statusFilter}>
          Application status
          <select value={applicationStatus} disabled={actionsBusy}
            onChange={(event) => {
              setApplicationStatus(event.target.value as SavedGoogleJobStatus);
              setSelection(new Set());
              setBulkError("");
              setPage(1);
            }}>
            <option value="all">All</option>
            <option value="unapplied">Not yet applied</option>
            <option value="applied">Applied</option>
          </select>
        </label>
        {bulkMessage && <p role="status" className={styles.feedback}>{bulkMessage}</p>}
        {bulkError && <p role="alert" className={styles.feedback}>{bulkError}</p>}
        {selection.size > 0 && (
          <div className={styles.bulk}>
            <span aria-live="polite">{selection.size} selected across pages</span>
            <div className={styles.action}>
              <button type="button" className="btn btn-secondary" disabled={actionsBusy}
                onClick={() => runBulkAction("apply")}>{bulkBusy === "apply" ? "Saving…" : "Mark selected as applied"}</button>
              <button type="button" className="btn btn-secondary" disabled={actionsBusy}
                onClick={() => runBulkAction("remove")}>{bulkBusy === "remove" ? "Removing…" : "Remove selected"}</button>
              <button type="button" className="btn btn-secondary" disabled={actionsBusy}
                onClick={() => { setSelection(new Set()); setBulkError(""); }}>Clear selection</button>
            </div>
          </div>
        )}
        {savedError && (
          <p role="alert" className={styles.empty}>
            Could not load your saved jobs.{" "}
            <button type="button" className="btn btn-secondary" onClick={() => setRetry(retry + 1)}>Try again</button>
          </p>
        )}
        {!saved && !savedError && <p className={styles.empty} role="status">Loading saved jobs…</p>}
        {saved && (
          <>
            {!!saved.jobs.length && (
              <div className={styles.bulk}>
                <label>
                  <input type="checkbox" checked={pageSelection.length === saved.jobs.length}
                    disabled={actionsBusy}
                    ref={(input) => { if (input) input.indeterminate = pageSelection.length > 0 && pageSelection.length < saved.jobs.length; }}
                    onChange={(event) => updateSelection(saved.jobs.map((job) => job.job_key), event.target.checked)} />
                  Select this page
                </label>
              </div>
            )}
            {saved.jobs.length ? (
              <ul className={styles.list}>
                {saved.jobs.map((job) => (
                  <li key={job.job_key} className={styles.listing}>
                    <div className={styles.identity}>
                      <input type="checkbox" aria-label={`Select ${job.title}`} checked={selection.has(job.job_key)}
                        disabled={actionsBusy} onChange={(event) => updateSelection([job.job_key], event.target.checked)} />
                      <div>
                        <h3>{job.title}</h3>
                        <p>{[job.company, job.location].filter(Boolean).join(" · ")}</p>
                      </div>
                    </div>
                    <div className={styles.action}>
                      <small>Saved {savedDate.format(new Date(job.saved_at))}</small>
                      {job.apply_url && <a className="btn btn-secondary" href={job.apply_url} target="_blank"
                        rel="noopener noreferrer">View &amp; apply ↗</a>}
                      {job.application_id ? (
                        <>
                          <a className="btn btn-secondary" href={`/applications?application=${job.application_id}#tracker`}>
                            View in tracker
                          </a>
                          <button type="button" className="btn btn-secondary" disabled={actionsBusy}
                            onClick={() => undoApplied(job.job_key)}>
                            {undoing === job.job_key ? "Undoing…" : "Undo applied"}
                          </button>
                        </>
                      ) : (
                        <button type="button" className="btn btn-secondary" disabled={actionsBusy}
                          onClick={() => markApplied(job.job_key)}>
                          {marking === job.job_key ? "Saving…" : "Mark as applied"}
                        </button>
                      )}
                      <button type="button" className={styles.remove} disabled={actionsBusy}
                        onClick={() => removeJob(job.job_key, job.title)}>
                        {removing === job.job_key ? "Removing…" : "Remove from saved"}
                      </button>
                      {removeError === job.job_key && <small role="alert">Could not remove this job. Try again.</small>}
                      {undoError === job.job_key && <small role="alert">Could not undo this application. Try again.</small>}
                      {markError === job.job_key && <small role="alert">Could not mark this job as applied. Try again.</small>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className={styles.empty}>{query || applicationStatus !== "all" ? "No saved jobs match your filters." : "Search Google Jobs to start your saved list."}</p>}
            {(page > 1 || saved.has_more) && (
              <nav className={styles.pagination} aria-label="Saved Google Jobs pages">
                <button type="button" className="btn btn-secondary" disabled={actionsBusy || page === 1}
                  onClick={() => setPage(page - 1)}>Previous</button>
                <span>Page {page}</span>
                <button type="button" className="btn btn-secondary" disabled={actionsBusy || !saved.has_more}
                  onClick={() => setPage(page + 1)}>Next</button>
              </nav>
            )}
          </>
        )}
      </section>
    </details>
  );
}
