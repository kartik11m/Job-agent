import { ExtensionInbox } from "@/components/ExtensionInbox";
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
    <div className="dashboard-surface"><div className="page-container">
      <header className="dashboard-intro">
        <div><h1>Job search dashboard</h1><p>Review applications and find your next role.</p></div>
        <Link href="/jobs" className="btn btn-primary">Browse jobs</Link>
      </header>
      <ExtensionInbox />
      <section aria-label="Web tracker and discovery">
        <h2 className="web-overview-heading">Web tracker and discovery</h2>
        <DashboardStats initialHealthReady={isReady} />
      </section>
      <details className="dashboard-health">
        <summary>Service health ({isReady ? "Ready" : health.status})</summary>
        {health.services && <ul>{Object.entries(health.services).map(([service, connected]) =>
          <li key={service}>{service.replace(/_/g, " ")}: {connected ? "Connected" : "Disconnected"}</li>
        )}</ul>}
      </details>
    </div></div>
  );
}
