import Link from "next/link";
import { DashboardStats } from "@/components/DashboardStats";

export const dynamic = "force-dynamic";

interface HealthResponse {
  status: string;
  services?: Record<string, boolean>;
}

async function getReadiness(): Promise<HealthResponse> {
  const api = process.env.API_INTERNAL_URL || "http://127.0.0.1:8000";

  try {
    const response = await fetch(`${api}/health/ready`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4_000),
    });
    if (response.ok) {
      return (await response.json()) as HealthResponse;
    }
    return { status: "Dependencies initializing" };
  } catch {
    return { status: "API offline" };
  }
}

export default async function Home() {
  const health = await getReadiness();
  const isReady = health.status === "ready";

  return (
    <div className="page-container">
      {/* Top Banner */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: "2.2rem", fontWeight: 800, color: "var(--foreground)" }}>
          AI Job Application Agent
        </h1>
        <p style={{ color: "var(--muted)", marginTop: 6, fontSize: "1.05rem" }}>
          Autonomous career assistant for job discovery, semantic matching, and authorized application workflows.
        </p>
      </div>

      {/* Metrics Row */}
      <DashboardStats initialHealthReady={isReady} />

      {/* Main Action Hub */}
      <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 24, marginBottom: 32 }}>
        {/* Profile Card */}
        <div className="glass-card">
          <h2 style={{ fontSize: "1.3rem", marginBottom: 12 }}>Candidate Profile & Wizard</h2>
          <p style={{ color: "var(--muted)", fontSize: "0.95rem", lineHeight: 1.6, marginBottom: 20 }}>
            Configure your verified education, employment experience, and technical skills. 
            The AI engine evaluates discovered listings against these criteria without ever hallucinating qualifications.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Link href="/onboarding" className="btn btn-primary">
              Profile Wizard →
            </Link>
            <Link href="/jobs" className="btn btn-secondary">
              Find Jobs ↗
            </Link>
            <Link href="/matches" className="btn btn-secondary">
              AI Matches 🧠
            </Link>
            <Link href="/applications" className="btn btn-secondary">
              Applications Tracker 📑
            </Link>
            <Link href="/outreach" className="btn btn-secondary">
              Outreach & Cover Letters ✉️
            </Link>
            <Link href="/analytics" className="btn btn-secondary">
              Funnel Analytics 📊
            </Link>
          </div>
        </div>

        {/* Infrastructure Status */}
        <div className="glass-card">
          <h2 style={{ fontSize: "1.3rem", marginBottom: 16 }}>Services Health</h2>
          <ul className="services-list" style={{ marginTop: 0 }}>
            {health.services ? (
              Object.entries(health.services).map(([service, ok]) => (
                <li key={service} className="service-item">
                  <span style={{ textTransform: "capitalize", fontSize: "0.9rem" }}>
                    {service.replace("_", " ")}
                  </span>
                  <span style={{ color: ok ? "var(--success)" : "var(--danger)", fontSize: "0.85rem" }}>
                    {ok ? "● Connected" : "○ Disconnected"}
                  </span>
                </li>
              ))
            ) : (
              <li className="service-item" style={{ color: "var(--muted)" }}>
                Start Docker stack to view live database, Redis & MinIO links.
              </li>
            )}
          </ul>
        </div>
      </div>

      {/* Quickstart Tips */}
      <div className="glass-card">
        <h3 style={{ fontSize: "1.1rem", marginBottom: 12, color: "var(--primary)" }}>
          💡 Local Development Quick Reference
        </h3>
        <p style={{ color: "var(--muted)", fontSize: "0.92rem", lineHeight: 1.6 }}>
          To run the full stack with PostgreSQL (pgvector), Redis, and MinIO locally:
        </p>
        <pre
          style={{
            background: "rgba(13, 19, 34, 0.9)",
            padding: "12px 16px",
            borderRadius: 8,
            marginTop: 10,
            fontSize: "0.88rem",
            color: "#38bdf8",
            overflowX: "auto",
          }}
        >
          docker compose up --build --wait
        </pre>
      </div>
    </div>
  );
}
