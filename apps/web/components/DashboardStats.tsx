"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, ApplicationStats, ActionRequiredItem, SchedulerStatusResponse } from "@/lib/api";

export function DashboardStats({ initialHealthReady }: { initialHealthReady: boolean }) {
  const [stats, setStats] = useState<ApplicationStats | null>(null);
  const [items, setItems] = useState<ActionRequiredItem[] | null>(null);
  const [totalJobs, setTotalJobs] = useState<number | null>(null);
  const [scheduler, setScheduler] = useState<SchedulerStatusResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cycle, setCycle] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    setBusy(true);
    const results = await Promise.allSettled([
      api.listJobs({ page: 1 }).then(result => setTotalJobs(result.total)),
      api.getApplicationStats().then(setStats),
      api.listActionRequired("pending").then(setItems),
      api.getSchedulerStatus().then(setScheduler),
    ]);
    setFailed(results.some(result => result.status === "rejected"));
    setBusy(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function runCycle() {
    setCycle(true);
    setMessage("Running discovery and matching…");
    try {
      await api.triggerSchedulerCycle();
      await refresh();
      setMessage("Dashboard refreshed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start the cycle. Try again.");
    } finally {
      setCycle(false);
    }
  }

  return (
    <>
      <div className="dashboard-metrics">
        <Link href="/jobs"><strong>{totalJobs ?? "—"}</strong>Discovered jobs</Link>
        <Link href="/applications#tracker"><strong>{stats?.total ?? "—"}</strong>Tracked applications</Link>
        <Link href="/applications#tracker"><strong>{stats?.pending_approval ?? "—"}</strong>Pending approval</Link>
      </div>
      <div className="dashboard-work">
        <section className="glass-card">
          <div className="dashboard-section-title">
            <h2>Needs attention {items && <span>({items.length})</span>}</h2>
            <button className="btn btn-secondary" disabled={busy || cycle} onClick={refresh}>{busy ? "Refreshing…" : "Refresh"}</button>
          </div>
          {failed && <p role="status">Some dashboard data could not load. Refresh to try again.</p>}
          {items === null ? <p>{busy ? "Loading tasks…" : "Tasks unavailable."}</p>
            : items.length === 0 ? <p>No open tasks in the web tracker.</p>
            : <ul className="dashboard-task-list">{items.slice(0, 5).map(item =>
              <li key={item.id}><strong>{item.title}</strong>{item.description && <p>{item.description}</p>}</li>
            )}</ul>}
          <Link href="/applications#tracker">Open application tracker</Link>
        </section>
        <section className="glass-card">
          <h2>Discovery schedule</h2>
          <p>{scheduler ? scheduler.is_running ? "Active" : "Standby" : busy ? "Checking status…" : "Status unavailable"}</p>
          {scheduler?.last_run_at && <p>Last run {new Date(scheduler.last_run_at).toLocaleString()}</p>}
          <button className="btn btn-secondary" disabled={cycle || busy || (!scheduler && !initialHealthReady)} onClick={runCycle}>
            {cycle ? "Running…" : "Run discovery cycle"}
          </button>
          <p role="status">{message}</p>
        </section>
      </div>
      <nav className="dashboard-links" aria-label="Job search tools">
        <Link href="/matches">AI matches</Link><Link href="/onboarding">Candidate profile</Link>
        <Link href="/outreach">Outreach</Link><Link href="/analytics">Funnel analytics</Link>
      </nav>
    </>
  );
}
