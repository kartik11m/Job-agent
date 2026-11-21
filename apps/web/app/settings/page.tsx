"use client";

import { useEffect, useState } from "react";
import { api, AITestResponse, EmailTestResponse, UserSettingsItem, WebhookTestResponse } from "@/lib/api";

export default function SettingsPage() {
  const [settings, setSettings] = useState<UserSettingsItem | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [testingAI, setTestingAI] = useState<boolean>(false);
  const [aiTestResult, setAiTestResult] = useState<AITestResponse | null>(null);
  const [testingWebhook, setTestingWebhook] = useState<boolean>(false);
  const [webhookTestResult, setWebhookTestResult] = useState<WebhookTestResponse | null>(null);
  const [testingEmail, setTestingEmail] = useState<boolean>(false);
  const [emailTestResult, setEmailTestResult] = useState<EmailTestResponse | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Form field states
  const [aiProvider, setAiProvider] = useState<"mock" | "ollama" | "gemini">("mock");
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState<string>("http://localhost:11434");
  const [ollamaModel, setOllamaModel] = useState<string>("llama3.2");
  const [geminiApiKey, setGeminiApiKey] = useState<string>("");
  const [geminiModel, setGeminiModel] = useState<string>("gemini-1.5-flash");
  const [autoApply, setAutoApply] = useState<boolean>(false);
  const [maxDailyApplications, setMaxDailyApplications] = useState<number>(10);
  const [minimumMatchScore, setMinimumMatchScore] = useState<number>(75);
  const [notifyInApp, setNotifyInApp] = useState<boolean>(true);
  const [notifyEmail, setNotifyEmail] = useState<boolean>(false);
  const [notifyEmailAddress, setNotifyEmailAddress] = useState<string>("");
  const [emailBackend, setEmailBackend] = useState<"mock" | "smtp" | "resend">("mock");
  const [webhookUrl, setWebhookUrl] = useState<string>("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const loadSettings = async () => {
    try {
      setLoading(true);
      const res = await api.getSettings();
      setSettings(res);
      setAiProvider(res.ai_provider);
      setOllamaBaseUrl(res.ollama_base_url || "http://localhost:11434");
      setOllamaModel(res.ollama_model || "llama3.2");
      setGeminiModel(res.gemini_model || "gemini-1.5-flash");
      setAutoApply(res.auto_apply);
      setMaxDailyApplications(res.max_daily_applications || 10);
      setMinimumMatchScore(res.minimum_match_score || 75);
      setNotifyInApp(res.notify_in_app);
      setNotifyEmail(Boolean(res.notify_email));
      setNotifyEmailAddress(res.notify_email_address || "");
      setEmailBackend(res.email_backend || "mock");
      setWebhookUrl(res.webhook_url || "");
    } catch (err: any) {
      console.error("Failed to load settings:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      const payload: any = {
        ai_provider: aiProvider,
        ollama_base_url: ollamaBaseUrl,
        ollama_model: ollamaModel,
        gemini_model: geminiModel,
        auto_apply: autoApply,
        max_daily_applications: Number(maxDailyApplications),
        minimum_match_score: Number(minimumMatchScore),
        notify_in_app: notifyInApp,
        notify_email: notifyEmail,
        notify_email_address: notifyEmailAddress.trim() || null,
        email_backend: emailBackend,
        webhook_url: webhookUrl.trim() || null,
      };

      if (geminiApiKey.trim()) {
        payload.gemini_api_key = geminiApiKey.trim();
      }

      const updated = await api.updateSettings(payload);
      setSettings(updated);
      setGeminiApiKey("");
      showToast("Settings updated successfully!");
    } catch (err: any) {
      alert("Failed to save settings: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTestAI = async () => {
    try {
      setTestingAI(true);
      setAiTestResult(null);
      const res = await api.testAIConnection({
        provider: aiProvider,
        base_url: ollamaBaseUrl,
        model: aiProvider === "gemini" ? geminiModel : ollamaModel,
        api_key: geminiApiKey.trim() || undefined,
      });
      setAiTestResult(res);
    } catch (err: any) {
      setAiTestResult({
        success: false,
        provider: aiProvider,
        model: "error",
        latency_ms: 0,
        message: err.message,
      });
    } finally {
      setTestingAI(false);
    }
  };

  const handleTestWebhook = async () => {
    if (!webhookUrl.trim()) {
      alert("Please enter a webhook URL first.");
      return;
    }
    try {
      setTestingWebhook(true);
      setWebhookTestResult(null);
      const res = await api.testWebhook({ webhook_url: webhookUrl.trim() });
      setWebhookTestResult(res);
    } catch (err: any) {
      setWebhookTestResult({
        success: false,
        status_code: 0,
        latency_ms: 0,
        message: err.message,
      });
    } finally {
      setTestingWebhook(false);
    }
  };

  const handleTestEmail = async () => {
    try {
      setTestingEmail(true);
      setEmailTestResult(null);
      const res = await api.testEmail({
        to_email: notifyEmailAddress.trim() || undefined,
        backend: emailBackend,
      });
      setEmailTestResult(res);
    } catch (err: any) {
      setEmailTestResult({
        success: false,
        backend: emailBackend,
        to_email: notifyEmailAddress.trim() || "developer@jobagent.local",
        latency_ms: 0,
        message: err.message,
      });
    } finally {
      setTestingEmail(false);
    }
  };

  if (loading) {
    return (
      <div className="page-container" style={{ textAlign: "center", padding: "80px 0", color: "var(--muted)" }}>
        Loading configuration & settings...
      </div>
    );
  }

  return (
    <div className="page-container" style={{ maxWidth: "860px", margin: "0 auto" }}>
      {toastMessage && <div className="save-toast">✓ {toastMessage}</div>}

      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: "1.8rem", color: "var(--foreground)", fontWeight: 800 }}>
          ⚙️ Settings & Automation Safeguards
        </h1>
        <p style={{ color: "var(--muted)", marginTop: 6, fontSize: "0.95rem" }}>
          Configure your active AI intelligence engine, rate limits, zero-hallucination compliance guards, and alerts.
        </p>
      </div>

      <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        {/* Section 1: AI Engine Configuration */}
        <div className="glass-card" style={{ padding: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
            <div>
              <h2 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--foreground)" }}>
                🤖 AI Provider & Inference Engine
              </h2>
              <p style={{ color: "var(--muted)", fontSize: "0.85rem", marginTop: 4 }}>
                Select how match scoring, resume tailoring, and Q&A answers are calculated.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleTestAI}
              disabled={testingAI}
              style={{ fontSize: "0.8rem", padding: "6px 14px", flexShrink: 0 }}
            >
              {testingAI ? "Testing Ping…" : "⚡ Test Connection"}
            </button>
          </div>

          {/* Test Result Callout */}
          {aiTestResult && (
            <div
              style={{
                marginBottom: 20,
                padding: "12px 16px",
                borderRadius: "8px",
                border: `1px solid ${aiTestResult.success ? "rgba(34, 197, 94, 0.4)" : "rgba(239, 68, 68, 0.4)"}`,
                background: aiTestResult.success ? "rgba(34, 197, 94, 0.1)" : "rgba(239, 68, 68, 0.1)",
                color: aiTestResult.success ? "var(--success)" : "var(--danger)",
                fontSize: "0.85rem",
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 2 }}>
                {aiTestResult.success ? "✓ Provider Connected" : "✕ Connection Failed"}
              </div>
              <div>{aiTestResult.message}</div>
            </div>
          )}

          {/* Provider Selection Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 24 }}>
            {/* Mock Provider */}
            <div
              onClick={() => setAiProvider("mock")}
              style={{
                cursor: "pointer",
                padding: "16px",
                borderRadius: "10px",
                border: `2px solid ${aiProvider === "mock" ? "var(--primary)" : "var(--card-border)"}`,
                background: aiProvider === "mock" ? "rgba(56, 189, 248, 0.08)" : "rgba(13, 19, 34, 0.6)",
                transition: "all 0.15s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontWeight: 700, color: "var(--foreground)" }}>Offline Mock AI</span>
                <span style={{ fontSize: "0.72rem", background: "rgba(34, 197, 94, 0.15)", color: "var(--success)", padding: "2px 6px", borderRadius: 4, fontWeight: 600 }}>
                  100% Free
                </span>
              </div>
              <p style={{ fontSize: "0.78rem", color: "var(--muted)", margin: 0, lineHeight: 1.4 }}>
                Fast, deterministic, zero-dependency heuristics. Runs completely offline without external keys.
              </p>
            </div>

            {/* Ollama Local Provider */}
            <div
              onClick={() => setAiProvider("ollama")}
              style={{
                cursor: "pointer",
                padding: "16px",
                borderRadius: "10px",
                border: `2px solid ${aiProvider === "ollama" ? "var(--primary)" : "var(--card-border)"}`,
                background: aiProvider === "ollama" ? "rgba(56, 189, 248, 0.08)" : "rgba(13, 19, 34, 0.6)",
                transition: "all 0.15s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontWeight: 700, color: "var(--foreground)" }}>Ollama (Local LLM)</span>
                <span style={{ fontSize: "0.72rem", background: "rgba(99, 102, 241, 0.15)", color: "var(--accent)", padding: "2px 6px", borderRadius: 4, fontWeight: 600 }}>
                  Localhost
                </span>
              </div>
              <p style={{ fontSize: "0.78rem", color: "var(--muted)", margin: 0, lineHeight: 1.4 }}>
                Private, open-weight models (Llama 3.2, Mistral, nomic-embed) running on your local machine.
              </p>
            </div>

            {/* Google Gemini Provider */}
            <div
              onClick={() => setAiProvider("gemini")}
              style={{
                cursor: "pointer",
                padding: "16px",
                borderRadius: "10px",
                border: `2px solid ${aiProvider === "gemini" ? "var(--primary)" : "var(--card-border)"}`,
                background: aiProvider === "gemini" ? "rgba(56, 189, 248, 0.08)" : "rgba(13, 19, 34, 0.6)",
                transition: "all 0.15s ease",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontWeight: 700, color: "var(--foreground)" }}>Google Gemini</span>
                <span style={{ fontSize: "0.72rem", background: "rgba(56, 189, 248, 0.15)", color: "var(--primary)", padding: "2px 6px", borderRadius: 4, fontWeight: 600 }}>
                  Cloud API
                </span>
              </div>
              <p style={{ fontSize: "0.78rem", color: "var(--muted)", margin: 0, lineHeight: 1.4 }}>
                Gemini 1.5 Flash via Google AI Studio free tier (60 RPM, 1500 RPD).
              </p>
            </div>
          </div>

          {/* Conditional Provider Settings */}
          {aiProvider === "ollama" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, background: "rgba(0,0,0,0.2)", padding: 16, borderRadius: 8 }}>
              <div className="form-group">
                <label>Ollama Base URL</label>
                <input
                  type="text"
                  placeholder="http://localhost:11434"
                  value={ollamaBaseUrl}
                  onChange={(e) => setOllamaBaseUrl(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Model Name</label>
                <input
                  type="text"
                  placeholder="llama3.2"
                  value={ollamaModel}
                  onChange={(e) => setOllamaModel(e.target.value)}
                />
              </div>
            </div>
          )}

          {aiProvider === "gemini" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14, background: "rgba(0,0,0,0.2)", padding: 16, borderRadius: 8 }}>
              <div className="form-group">
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <label>Gemini API Key</label>
                  {settings?.has_gemini_key && (
                    <span style={{ fontSize: "0.75rem", color: "var(--success)" }}>
                      ✓ Active Key: {settings.gemini_api_key_masked}
                    </span>
                  )}
                </div>
                <input
                  type="password"
                  placeholder={settings?.has_gemini_key ? "Enter new API key to replace, or type CLEAR to remove" : "AIzaSy..."}
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                />
                <small style={{ color: "var(--muted)", fontSize: "0.72rem", marginTop: 4 }}>
                  Get a free key from Google AI Studio at aistudio.google.com
                </small>
              </div>

              <div className="form-group">
                <label>Gemini Model</label>
                <select
                  value={geminiModel}
                  onChange={(e) => setGeminiModel(e.target.value)}
                >
                  <option value="gemini-1.5-flash">gemini-1.5-flash (Fastest & Free Tier Recommended)</option>
                  <option value="gemini-1.5-pro">gemini-1.5-pro (Deep Multimodal Reasoning)</option>
                </select>
              </div>
            </div>
          )}
        </div>

        {/* Section 2: Automation Safeguards & Rate Limits */}
        <div className="glass-card" style={{ padding: 24 }}>
          <h2 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--foreground)", marginBottom: 4 }}>
            🛡️ Automation Safeguards & Rate Limits
          </h2>
          <p style={{ color: "var(--muted)", fontSize: "0.85rem", marginBottom: 20 }}>
            Protect against spam flags and ensure zero-hallucination compliance with platform terms of service.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* Auto-apply toggle */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "14px 16px",
                background: "rgba(13, 19, 34, 0.6)",
                border: "1px solid var(--card-border)",
                borderRadius: "8px",
              }}
            >
              <div>
                <div style={{ fontWeight: 600, color: "var(--foreground)", fontSize: "0.95rem" }}>
                  Autonomous Headless Submission (Auto-Apply)
                </div>
                <div style={{ color: "var(--muted)", fontSize: "0.78rem", marginTop: 2 }}>
                  When disabled, applications wait in <code>pending_approval</code> for your human review before worker submission.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAutoApply(!autoApply)}
                style={{
                  background: autoApply ? "var(--warning)" : "rgba(255, 255, 255, 0.1)",
                  border: "none",
                  borderRadius: "999px",
                  padding: "6px 14px",
                  color: autoApply ? "#000" : "var(--foreground)",
                  fontWeight: 700,
                  fontSize: "0.8rem",
                  cursor: "pointer",
                }}
              >
                {autoApply ? "Auto-Apply Active" : "Human Review Required"}
              </button>
            </div>

            {/* Threshold and Daily Cap */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div className="form-group">
                <label>Daily Application Limit (Cap)</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={maxDailyApplications}
                  onChange={(e) => setMaxDailyApplications(Number(e.target.value))}
                />
                <small style={{ color: "var(--muted)", fontSize: "0.72rem", marginTop: 4 }}>
                  Maximum automated submissions dispatched per 24-hour cycle.
                </small>
              </div>

              <div className="form-group">
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <label>Minimum Match Score Threshold</label>
                  <strong style={{ color: "var(--primary)", fontSize: "0.85rem" }}>
                    {minimumMatchScore}%
                  </strong>
                </div>
                <input
                  type="range"
                  min="50"
                  max="95"
                  step="5"
                  value={minimumMatchScore}
                  onChange={(e) => setMinimumMatchScore(Number(e.target.value))}
                  style={{ marginTop: 8 }}
                />
                <small style={{ color: "var(--muted)", fontSize: "0.72rem", marginTop: 4 }}>
                  Only jobs meeting or exceeding this match rating qualify for auto-preparation.
                </small>
              </div>
            </div>
          </div>
        </div>

        {/* Section 3: Notification Channels */}
        <div className="glass-card" style={{ padding: 24 }}>
          <h2 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--foreground)", marginBottom: 4 }}>
            🔔 Notification Channels & Outbound Webhooks
          </h2>
          <p style={{ color: "var(--muted)", fontSize: "0.85rem", marginBottom: 20 }}>
            Receive real-time alerts when new jobs match your preferences or require manual intervention.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "12px 16px",
                background: "rgba(13, 19, 34, 0.6)",
                border: "1px solid var(--card-border)",
                borderRadius: "8px",
              }}
            >
              <div>
                <div style={{ fontWeight: 600, color: "var(--foreground)", fontSize: "0.9rem" }}>
                  In-App Notification Bell & Badge
                </div>
                <div style={{ color: "var(--muted)", fontSize: "0.78rem" }}>
                  Display status updates and Action Required alerts in the top navigation bar.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotifyInApp(!notifyInApp)}
                style={{
                  background: notifyInApp ? "rgba(34, 197, 94, 0.15)" : "rgba(255, 255, 255, 0.1)",
                  border: `1px solid ${notifyInApp ? "rgba(34, 197, 94, 0.4)" : "transparent"}`,
                  color: notifyInApp ? "var(--success)" : "var(--muted)",
                  padding: "4px 12px",
                  borderRadius: "6px",
                  fontWeight: 600,
                  fontSize: "0.78rem",
                  cursor: "pointer",
                }}
              >
                {notifyInApp ? "Enabled" : "Disabled"}
              </button>
            </div>

            {/* Email Notifications Toggle Card */}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                padding: "14px 16px",
                background: "rgba(13, 19, 34, 0.6)",
                border: "1px solid var(--card-border)",
                borderRadius: "8px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontWeight: 600, color: "var(--foreground)", fontSize: "0.9rem" }}>
                    📧 Email Notifications & Match Alerts
                  </div>
                  <div style={{ color: "var(--muted)", fontSize: "0.78rem" }}>
                    Deliver rich HTML match notifications and action-required alerts directly to your inbox.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNotifyEmail(!notifyEmail)}
                  style={{
                    background: notifyEmail ? "rgba(34, 197, 94, 0.15)" : "rgba(255, 255, 255, 0.1)",
                    border: `1px solid ${notifyEmail ? "rgba(34, 197, 94, 0.4)" : "transparent"}`,
                    color: notifyEmail ? "var(--success)" : "var(--muted)",
                    padding: "4px 12px",
                    borderRadius: "6px",
                    fontWeight: 600,
                    fontSize: "0.78rem",
                    cursor: "pointer",
                  }}
                >
                  {notifyEmail ? "Enabled" : "Disabled"}
                </button>
              </div>

              {notifyEmail && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 4, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                  <div>
                    <label style={{ fontSize: "0.78rem", color: "var(--muted)", marginBottom: 6, display: "block" }}>
                      Email Dispatch Backend
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                      {(["mock", "smtp", "resend"] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setEmailBackend(b)}
                          style={{
                            padding: "8px 12px",
                            borderRadius: "6px",
                            border: `1px solid ${emailBackend === b ? "var(--primary)" : "var(--card-border)"}`,
                            background: emailBackend === b ? "rgba(56, 189, 248, 0.12)" : "rgba(0,0,0,0.2)",
                            color: emailBackend === b ? "var(--primary)" : "var(--muted)",
                            fontWeight: emailBackend === b ? 700 : 500,
                            fontSize: "0.8rem",
                            cursor: "pointer",
                            textAlign: "center",
                          }}
                        >
                          {b === "mock" && "📦 Mock (Offline/Free)"}
                          {b === "smtp" && "📮 SMTP Server"}
                          {b === "resend" && "⚡ Resend API"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <label style={{ margin: 0, fontSize: "0.8rem" }}>Recipient Email (Optional override)</label>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={handleTestEmail}
                        disabled={testingEmail}
                        style={{ fontSize: "0.75rem", padding: "4px 10px" }}
                      >
                        {testingEmail ? "Dispatching…" : "✉️ Test Email Dispatch"}
                      </button>
                    </div>

                    {emailTestResult && (
                      <div
                        style={{
                          marginBottom: 10,
                          padding: "10px 14px",
                          borderRadius: "6px",
                          border: `1px solid ${emailTestResult.success ? "rgba(34, 197, 94, 0.4)" : "rgba(239, 68, 68, 0.4)"}`,
                          background: emailTestResult.success ? "rgba(34, 197, 94, 0.1)" : "rgba(239, 68, 68, 0.1)",
                          color: emailTestResult.success ? "var(--success)" : "var(--danger)",
                          fontSize: "0.82rem",
                        }}
                      >
                        <div style={{ fontWeight: 600 }}>
                          {emailTestResult.success ? `✓ Email Sent (${emailTestResult.backend})` : "✕ Delivery Failed"}
                        </div>
                        <div>{emailTestResult.message}</div>
                      </div>
                    )}

                    <input
                      type="email"
                      placeholder="developer@jobagent.local (defaults to account email)"
                      value={notifyEmailAddress}
                      onChange={(e) => setNotifyEmailAddress(e.target.value)}
                    />
                    <small style={{ color: "var(--muted)", fontSize: "0.72rem", marginTop: 4 }}>
                      Leave empty to automatically send alerts to your registered account email.
                    </small>
                  </div>
                </div>
              )}
            </div>

            <div className="form-group">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <label style={{ margin: 0 }}>Outbound Webhook URL (Optional)</label>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleTestWebhook}
                  disabled={testingWebhook || !webhookUrl.trim()}
                  style={{ fontSize: "0.75rem", padding: "4px 10px" }}
                >
                  {testingWebhook ? "Testing Dispatch…" : "🚀 Test Webhook Dispatch"}
                </button>
              </div>

              {webhookTestResult && (
                <div
                  style={{
                    marginBottom: 10,
                    padding: "10px 14px",
                    borderRadius: "6px",
                    border: `1px solid ${webhookTestResult.success ? "rgba(34, 197, 94, 0.4)" : "rgba(239, 68, 68, 0.4)"}`,
                    background: webhookTestResult.success ? "rgba(34, 197, 94, 0.1)" : "rgba(239, 68, 68, 0.1)",
                    color: webhookTestResult.success ? "var(--success)" : "var(--danger)",
                    fontSize: "0.82rem",
                  }}
                >
                  <div style={{ fontWeight: 600 }}>
                    {webhookTestResult.success ? "✓ Webhook Delivered" : "✕ Delivery Failed"}
                  </div>
                  <div>{webhookTestResult.message}</div>
                </div>
              )}

              <input
                type="url"
                placeholder="https://discord.com/api/webhooks/... or https://hooks.slack.com/..."
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
              />
              <small style={{ color: "var(--muted)", fontSize: "0.72rem", marginTop: 4 }}>
                Supports Discord, Slack, Zapier, n8n, and custom JSON webhook receivers.
              </small>
            </div>
          </div>
        </div>

        {/* Submit Bar */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 8 }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving}
            style={{ padding: "10px 24px", fontSize: "0.95rem" }}
          >
            {saving ? "Saving Changes…" : "💾 Save All Preferences"}
          </button>
        </div>
      </form>
    </div>
  );
}
