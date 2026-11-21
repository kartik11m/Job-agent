"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, NotificationItem } from "@/lib/api";

export function NotificationBell() {
  const router = useRouter();
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    try {
      const res = await api.listNotifications();
      setUnreadCount(res.unread_count);
      setItems(res.items);
    } catch {
      // Ignore network errors during polling
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);
    return () => clearInterval(interval);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    try {
      setLoading(true);
      await api.markAllNotificationsRead();
      setUnreadCount(0);
      setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
    } catch (err) {
      console.error("Failed to mark all as read:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleItemClick = async (notif: NotificationItem) => {
    if (!notif.is_read) {
      try {
        await api.markNotificationRead(notif.id);
        setUnreadCount((c) => Math.max(0, c - 1));
        setItems((prev) =>
          prev.map((item) => (item.id === notif.id ? { ...item, is_read: true } : item))
        );
      } catch (err) {
        console.error("Failed to mark notification read:", err);
      }
    }
    if (notif.link_url) {
      setIsOpen(false);
      router.push(notif.link_url);
    }
  };

  const formatTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      const diffSecs = Math.floor((Date.now() - date.getTime()) / 1000);
      if (diffSecs < 60) return "Just now";
      if (diffSecs < 3600) return `${Math.floor(diffSecs / 60)}m ago`;
      if (diffSecs < 86400) return `${Math.floor(diffSecs / 3600)}h ago`;
      return `${Math.floor(diffSecs / 86400)}d ago`;
    } catch {
      return "";
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case "job_match":
        return "🎯";
      case "application_update":
        return "📨";
      case "action_required":
        return "⚠️";
      default:
        return "🔔";
    }
  };

  return (
    <div style={{ position: "relative" }} ref={popoverRef}>
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) fetchNotifications();
        }}
        style={{
          position: "relative",
          background: "transparent",
          border: "1px solid var(--card-border)",
          borderRadius: "8px",
          padding: "6px 10px",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--foreground)",
          fontSize: "1.1rem",
          transition: "all 0.15s ease",
        }}
        title="Notifications"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>

        {unreadCount > 0 && (
          <span
            style={{
              position: "absolute",
              top: "-5px",
              right: "-5px",
              background: "var(--danger)",
              color: "#fff",
              fontSize: "0.68rem",
              fontWeight: 700,
              borderRadius: "999px",
              minWidth: "16px",
              height: "16px",
              padding: "0 4px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "2px solid var(--background)",
            }}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: "360px",
            maxHeight: "440px",
            background: "var(--card-bg)",
            border: "1px solid var(--card-border)",
            borderRadius: "12px",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.4)",
            zIndex: 100,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            animation: "fadeIn 0.15s ease",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "12px 16px",
              borderBottom: "1px solid var(--card-border)",
              background: "rgba(255, 255, 255, 0.02)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>Notifications</span>
              {unreadCount > 0 && (
                <span
                  style={{
                    background: "rgba(56, 189, 248, 0.15)",
                    color: "var(--primary)",
                    fontSize: "0.75rem",
                    padding: "2px 8px",
                    borderRadius: "999px",
                    fontWeight: 600,
                  }}
                >
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={loading}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--primary)",
                  fontSize: "0.78rem",
                  cursor: "pointer",
                  fontWeight: 500,
                }}
              >
                Mark all read
              </button>
            )}
          </div>

          {/* List items */}
          <div
            style={{
              overflowY: "auto",
              flex: 1,
            }}
          >
            {items.length === 0 ? (
              <div
                style={{
                  padding: "36px 16px",
                  textAlign: "center",
                  color: "var(--muted)",
                  fontSize: "0.85rem",
                }}
              >
                <div style={{ fontSize: "1.5rem", marginBottom: "8px" }}>📭</div>
                No notifications right now
              </div>
            ) : (
              items.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => handleItemClick(notif)}
                  style={{
                    display: "flex",
                    gap: "12px",
                    padding: "12px 16px",
                    borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                    cursor: "pointer",
                    background: notif.is_read
                      ? "transparent"
                      : "rgba(56, 189, 248, 0.04)",
                    transition: "background 0.15s ease",
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.background = notif.is_read
                      ? "rgba(255, 255, 255, 0.02)"
                      : "rgba(56, 189, 248, 0.08)")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.background = notif.is_read
                      ? "transparent"
                      : "rgba(56, 189, 248, 0.04)")
                  }
                >
                  <div style={{ fontSize: "1.2rem", lineHeight: 1, marginTop: "2px" }}>
                    {getIcon(notif.type)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        marginBottom: "4px",
                      }}
                    >
                      <h4
                        style={{
                          fontSize: "0.85rem",
                          fontWeight: notif.is_read ? 500 : 700,
                          color: "var(--foreground)",
                          margin: 0,
                        }}
                      >
                        {notif.title}
                      </h4>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          color: "var(--muted)",
                          marginLeft: "8px",
                          flexShrink: 0,
                        }}
                      >
                        {formatTime(notif.created_at)}
                      </span>
                    </div>
                    <p
                      style={{
                        fontSize: "0.78rem",
                        color: "var(--muted)",
                        margin: 0,
                        lineHeight: 1.4,
                      }}
                    >
                      {notif.message}
                    </p>
                  </div>
                  {!notif.is_read && (
                    <div
                      style={{
                        width: "8px",
                        height: "8px",
                        borderRadius: "50%",
                        background: "var(--primary)",
                        alignSelf: "center",
                        flexShrink: 0,
                      }}
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
