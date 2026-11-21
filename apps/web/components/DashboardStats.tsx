"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApplicationStats, ActionRequiredItem, SchedulerStatusResponse } from "@/lib/api";

export function DashboardStats({ initialHealthReady }: { initialHealthReady: boolean }) {
  const [stats, setStats] = useState<ApplicationStats | null>(null);
  const [actionItems, setActionItems] = useState<ActionRequiredItem[]>([]);
  const [totalJobs, setTotalJobs] = useState<number>(0);
  const [scheduler, setScheduler] = useState<SchedulerStatusResponse | null>(null);
  const [runningCycle, setRunningCycle] = useState(false);
  const [cycleMsg, setCycleMsg] = useState<string | null>(null);

  useEffect(() => {
    // Fetch live dashboard metrics
    api.listJobs({ page: 1 })
      .then((res) => setTotalJobs(res.total))
      .catch(() => {});

    api.getApplicationStats()
      .then(setStats)
      .catch(() => {});

    api.listActionRequired("pending")
      .then(setActionItems)
      .catch(() => {});

    api.getSchedulerStatus()
      .then(setScheduler)
      .catch(() => {});
  }, []);

  const handleTriggerCycle = async () => {
    try {
      setRunningCycle(true);
      setCycleMsg("Autonomous cycle in progress (ingesting & matching)...");
      const res = await api.triggerSchedulerCycle();
      setCycleMsg(`Cycle complete! Status: ${res.status || "success"}`);
      // Refresh metrics
      api.listJobs({ page: 1 }).then((r) => setTotalJobs(r.total)).catch(() => {});
      api.getApplicationStats().then(setStats).catch(() => {});
      api.getSchedulerStatus().then(setScheduler).catch(() => {});
      setTimeout(() => setCycleMsg(null), 5000);
    } catch (e: any) {
      setCycleMsg("Failed to run cycle: " + (e.message || "Unknown error"));
    } finally {
      setRunningCycle(false);
    }
  };

  return (
    <div>
      {cycleMsg && (
        <div style={{ background: "rgba(56,189,248,0.12)", border: "1px solid rgba(56,189,248,0.3)", borderRadius: 8, padding: "0.6rem 1rem", color: "var(--primary)", fontSize: "0.85rem", marginBottom: 16 }}>
          ℹ {cycleMsg}
        </div>
      )}

      {/* Metrics Row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: 16,
          marginBottom: 32,
        }}
      >
        <Link href="/jobs" style={{ textDecoration: "none" }}>
          <div className="glass-card" style={{ padding: 20, cursor: "pointer", height: "100%" }}>
            <div style={{ color: "var(--muted)", fontSize: "0.85rem", fontWeight: 600 }}>
              JOBS DISCOVERED
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--primary)", marginTop: 6 }}>
              {totalJobs}
            </div>
            <div style={{ color: "var(--muted)", fontSize: "0.8rem", marginTop: 4 }}>
              Click to browse open jobs →
            </div>
          </div>
        </Link>

        <Link href="/applications" style={{ textDecoration: "none" }}>
          <div className="glass-card" style={{ padding: 20, cursor: "pointer", height: "100%" }}>
            <div style={{ color: "var(--muted)", fontSize: "0.85rem", fontWeight: 600 }}>
              APPLICATIONS
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 800, color: "var(--success)", marginTop: 6 }}>
              {stats ? stats.total : 0}
            </div>
            <div style={{ color: "var(--muted)", fontSize: "0.8rem", marginTop: 4 }}>
              {stats ? `${stats.pending_approval} pending approval` : "0 pending approval"}
            </div>
          </div>
        </Link>

        <Link href="/applications" style={{ textDecoration: "none" }}>
          <div className="glass-card" style={{ padding: 20, cursor: "pointer", height: "100%" }}>
            <div style={{ color: "var(--muted)", fontSize: "0.85rem", fontWeight: 600 }}>
              ACTION REQUIRED
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 800, color: actionItems.length > 0 ? "#f43f5e" : "var(--warning)", marginTop: 6 }}>
              {actionItems.length}
            </div>
            <div style={{ color: "var(--muted)", fontSize: "0.8rem", marginTop: 4 }}>
              {actionItems.length > 0 ? "Items require user action ⚠" : "All clean & ready"}
            </div>
          </div>
        </Link>

        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ color: "var(--muted)", fontSize: "0.85rem", fontWeight: 600 }}>
            AUTOMATION SCHEDULER
          </div>
          <div style={{ fontSize: "1.2rem", fontWeight: 700, marginTop: 6, color: scheduler?.is_running ? "var(--success)" : "var(--muted)" }}>
            {scheduler?.is_running ? "● Active (Hourly)" : "○ Standby"}
          </div>
          <button
            onClick={handleTriggerCycle}
            disabled={runningCycle}
            style={{
              marginTop: 8,
              background: "rgba(56,189,248,0.12)",
              border: "1px solid rgba(56,189,248,0.3)",
              color: "var(--primary)",
              borderRadius: 6,
              padding: "3px 10px",
              fontSize: "0.75rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {runningCycle ? "Running Cycle…" : "⚡ Trigger Cycle Now"}
          </button>
        </div>
      </div>
    </div>
  );
}
