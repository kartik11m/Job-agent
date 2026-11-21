"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api, CompletenessResponse } from "@/lib/api";
import { NotificationBell } from "@/components/NotificationBell";

export function Navbar() {
  const pathname = usePathname();
  const [completeness, setCompleteness] = useState<CompletenessResponse | null>(null);

  useEffect(() => {
    api.getCompleteness().then(setCompleteness).catch(() => {});
  }, [pathname]);

  return (
    <header className="header-nav">
      <Link href="/" className="brand-title">
        <span>⚡</span> Job Agent
      </Link>

      <nav className="nav-links">
        <Link href="/" className={`nav-link ${pathname === "/" ? "active" : ""}`}>
          Dashboard
        </Link>
        <Link
          href="/onboarding"
          className={`nav-link ${pathname === "/onboarding" ? "active" : ""}`}
        >
          Profile Wizard
        </Link>
        <Link
          href="/resumes"
          className={`nav-link ${pathname === "/resumes" ? "active" : ""}`}
        >
          Resume Manager
        </Link>
        <Link
          href="/jobs"
          className={`nav-link ${pathname === "/jobs" ? "active" : ""}`}
        >
          Find Jobs
        </Link>
        <Link
          href="/matches"
          className={`nav-link ${pathname === "/matches" ? "active" : ""}`}
        >
          AI Matches
        </Link>
        <Link
          href="/applications"
          className={`nav-link ${pathname === "/applications" ? "active" : ""}`}
        >
          Applications
        </Link>
        <Link
          href="/outreach"
          className={`nav-link ${pathname === "/outreach" ? "active" : ""}`}
        >
          Outreach
        </Link>
        <Link
          href="/analytics"
          className={`nav-link ${pathname === "/analytics" ? "active" : ""}`}
        >
          Analytics
        </Link>
        <Link
          href="/settings"
          className={`nav-link ${pathname === "/settings" ? "active" : ""}`}
        >
          Settings
        </Link>
        <Link
          href="/audit"
          className={`nav-link ${pathname === "/audit" ? "active" : ""}`}
        >
          Audit
        </Link>

        {completeness && (
          <div
            style={{
              fontSize: "0.82rem",
              background: "rgba(56, 189, 248, 0.12)",
              color: "var(--primary)",
              border: "1px solid rgba(56, 189, 248, 0.3)",
              padding: "4px 12px",
              borderRadius: "999px",
              fontWeight: 600,
            }}
          >
            Profile: {completeness.overall_percentage}%
          </div>
        )}

        <NotificationBell />
      </nav>
    </header>
  );
}
