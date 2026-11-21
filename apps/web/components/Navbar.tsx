"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api, CompletenessResponse } from "@/lib/api";
import { NotificationBell } from "@/components/NotificationBell";

export function Navbar() {
  const pathname = usePathname();
  const [completeness, setCompleteness] = useState<CompletenessResponse | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    api.getCompleteness().then(setCompleteness).catch(() => {});
  }, [pathname]);

  // Close mobile drawer when route changes
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const navItems = [
    { href: "/", label: "Dashboard", icon: "📊" },
    { href: "/onboarding", label: "Profile Wizard", icon: "🧙‍♂️" },
    { href: "/resumes", label: "Resumes", icon: "📄" },
    { href: "/jobs", label: "Find Jobs", icon: "🔎" },
    { href: "/matches", label: "AI Matches", icon: "🎯" },
    { href: "/applications", label: "Applications", icon: "📋" },
    { href: "/outreach", label: "Outreach", icon: "✉️" },
    { href: "/analytics", label: "Analytics", icon: "📈" },
    { href: "/settings", label: "Settings", icon: "⚙️" },
    { href: "/audit", label: "Audit", icon: "🛡️" },
  ];

  return (
    <header className="header-nav">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <Link href="/" className="brand-title">
          <span>⚡</span>
          <span>Job Agent</span>
        </Link>

        {completeness && (
          <div
            className="navbar-completeness-pill"
            style={{
              fontSize: "0.75rem",
              background: "rgba(56, 189, 248, 0.12)",
              color: "var(--primary)",
              border: "1px solid rgba(56, 189, 248, 0.3)",
              padding: "2px 10px",
              borderRadius: "999px",
              fontWeight: 600,
            }}
          >
            {completeness.overall_percentage}%
          </div>
        )}
      </div>

      {/* Desktop Navigation */}
      <nav className="nav-links desktop-nav">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-link ${pathname === item.href ? "active" : ""}`}
          >
            {item.label}
          </Link>
        ))}
        <NotificationBell />
      </nav>

      {/* Mobile Controls Right */}
      <div className="mobile-nav-controls" style={{ display: "none", alignItems: "center", gap: 10 }}>
        <NotificationBell />
        <button
          type="button"
          className="hamburger-btn"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Toggle navigation menu"
          style={{
            background: "rgba(255, 255, 255, 0.08)",
            border: "1px solid var(--card-border)",
            borderRadius: "8px",
            color: "var(--foreground)",
            padding: "6px 10px",
            fontSize: "1.1rem",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {mobileMenuOpen ? "✕" : "☰"}
        </button>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="mobile-drawer-overlay" onClick={() => setMobileMenuOpen(false)}>
          <div className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--card-border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontWeight: 800, color: "var(--primary)", display: "flex", alignItems: "center", gap: 6 }}>
                <span>⚡</span> Job Agent Navigation
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--muted)",
                  fontSize: "1.2rem",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", padding: "12px 16px", gap: 6 }}>
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    padding: "10px 14px",
                    borderRadius: "8px",
                    textDecoration: "none",
                    fontWeight: pathname === item.href ? 700 : 500,
                    fontSize: "0.95rem",
                    color: pathname === item.href ? "var(--primary)" : "var(--foreground)",
                    background: pathname === item.href ? "rgba(56, 189, 248, 0.12)" : "transparent",
                    transition: "all 0.15s ease",
                  }}
                >
                  <span style={{ fontSize: "1.1rem" }}>{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              ))}

              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 14px",
                  borderRadius: "8px",
                  textDecoration: "none",
                  fontWeight: 600,
                  fontSize: "0.95rem",
                  color: "var(--muted)",
                  borderTop: "1px solid var(--card-border)",
                  marginTop: 8,
                  paddingTop: 14,
                }}
              >
                <span style={{ fontSize: "1.1rem" }}>👤</span>
                <span>Account & Session</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
