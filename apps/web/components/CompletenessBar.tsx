"use client";

import { CompletenessResponse } from "@/lib/api";

interface CompletenessBarProps {
  data: CompletenessResponse | null;
}

export function CompletenessBar({ data }: CompletenessBarProps) {
  if (!data) return null;

  return (
    <div className="completeness-container">
      <div className="progress-header">
        <div>
          <strong style={{ fontSize: "0.95rem" }}>Profile Readiness:</strong>{" "}
          <span style={{ color: "var(--primary)", fontWeight: 700 }}>
            {data.overall_percentage}%
          </span>
          {data.is_ready_for_applications ? (
            <span style={{ marginLeft: 8, color: "var(--success)", fontSize: "0.85rem" }}>
              ✓ Ready for automated matching
            </span>
          ) : (
            <span style={{ marginLeft: 8, color: "var(--warning)", fontSize: "0.85rem" }}>
              ⚠ Incomplete (Aim for 70%+)
            </span>
          )}
        </div>
        <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
          Target: 100%
        </div>
      </div>

      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${Math.max(data.overall_percentage, 5)}%` }}
        />
      </div>

      {data.missing_items && data.missing_items.length > 0 && (
        <div className="missing-checklist">
          {data.missing_items.map((item, idx) => (
            <div key={idx} className="missing-pill">
              {item}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
