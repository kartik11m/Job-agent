"use client";

import { useEffect, useRef, useState } from "react";
import { api, CompletenessResponse, ResumeItem } from "@/lib/api";
import { CompletenessBar } from "@/components/CompletenessBar";

export default function ResumesPage() {
  const [resumes, setResumes] = useState<ResumeItem[]>([]);
  const [completeness, setCompleteness] = useState<CompletenessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Upload Form State
  const [versionLabel, setVersionLabel] = useState("Full Stack Developer");
  const [isPrimary, setIsPrimary] = useState(true);
  const [previewText, setPreviewText] = useState<{ filename: string; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Resume Tailor State
  const [tailorModalResumeId, setTailorModalResumeId] = useState<string | null>(null);
  const [tailorJobTitle, setTailorJobTitle] = useState("");
  const [tailorCompany, setTailorCompany] = useState("");
  const [tailorJobDesc, setTailorJobDesc] = useState("");
  const [tailorLoading, setTailorLoading] = useState(false);
  const [tailorResult, setTailorResult] = useState<any>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const [resumesData, compData] = await Promise.allSettled([
        api.listResumes(),
        api.getCompleteness(),
      ]);

      if (resumesData.status === "fulfilled") setResumes(resumesData.value);
      if (compData.status === "fulfilled") setCompleteness(compData.value);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);
    formData.append("version_label", versionLabel);
    formData.append("is_primary", String(isPrimary));

    try {
      setUploading(true);
      const result = await api.uploadResume(formData);
      showToast(`Resume uploaded! Extracted ${result.extracted_character_count} characters.`);
      await loadData();
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err: any) {
      alert("Upload failed: " + err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this resume?")) return;
    try {
      await api.deleteResume(id);
      showToast("Resume deleted.");
      await loadData();
    } catch (err: any) {
      alert("Delete failed: " + err.message);
    }
  };

  const handleRunTailor = async () => {
    if (!tailorJobTitle || !tailorCompany) {
      alert("Please enter Job Title and Company.");
      return;
    }
    setTailorLoading(true);
    try {
      const res = await api.tailorResume({
        job_title: tailorJobTitle,
        company_name: tailorCompany,
        job_description: tailorJobDesc,
        resume_id: tailorModalResumeId || undefined,
      });
      setTailorResult(res);
      showToast("ATS optimization completed!");
    } catch (e: any) {
      alert("Tailoring failed: " + e.message);
    } finally {
      setTailorLoading(false);
    }
  };

  const handleDownloadMarkdown = (markdown: string, company: string, title: string) => {
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const cleanComp = (company || "Target").replace(/\s+/g, "_");
    const cleanTitle = (title || "Role").replace(/\s+/g, "_");
    link.download = `Resume_${cleanComp}_${cleanTitle}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("Downloaded tailored resume (.md)!");
  };

  const handlePrintPDF = (markdown: string, company: string, title: string) => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const htmlContent = escapeHtml(markdown)
      .replace(/^# (.*$)/gim, '<h1 style="font-size:24px;margin-bottom:8px;border-bottom:2px solid #333;padding-bottom:4px;">$1</h1>')
      .replace(/^## (.*$)/gim, '<h2 style="font-size:16px;margin-top:16px;margin-bottom:6px;border-bottom:1px solid #ccc;text-transform:uppercase;letter-spacing:0.5px;">$1</h2>')
      .replace(/^\*\*([^*]+)\*\*/gim, '<strong>$1</strong>')
      .replace(/^- (.*$)/gim, '<li style="margin-bottom:4px;line-height:1.4;">$1</li>')
      .replace(/\n\n/g, '<p style="margin:8px 0;line-height:1.5;"></p>');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Resume - ${escapeHtml(title)} - ${escapeHtml(company)}</title>
          <style>
            @page { margin: 20mm; size: A4; }
            body {
              font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
              color: #111;
              background: #fff;
              line-height: 1.5;
              font-size: 11pt;
              padding: 24px;
              white-space: pre-wrap;
            }
            h1, h2, h3 { color: #000; }
            ul { padding-left: 20px; margin: 6px 0; }
            p { margin: 6px 0; }
          </style>
        </head>
        <body>
          ${htmlContent}
          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleDownload = async (id: string) => {
    try {
      const { download_url } = await api.getResumeDownloadUrl(id);
      window.open(download_url, "_blank");
    } catch (err: any) {
      alert("Download failed: " + err.message);
    }
  };

  return (
    <div className="page-container">
      {toastMessage && <div className="save-toast">✓ {toastMessage}</div>}

      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: "1.8rem", color: "var(--foreground)" }}>
          Resume Manager & S3 Storage
        </h1>
        <p style={{ color: "var(--muted)", marginTop: 4 }}>
          Upload multiple resume versions (PDF or DOCX). Text and skills are automatically extracted to power vector embeddings and semantic matching.
        </p>
      </div>

      <CompletenessBar data={completeness} />

      {/* Upload Box */}
      <div className="glass-card" style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: "1.2rem", marginBottom: 16 }}>Upload New Resume Version</h2>

        <div className="form-grid" style={{ marginBottom: 16 }}>
          <div className="form-group">
            <label>Version Label (e.g. Target Track)</label>
            <input
              type="text"
              placeholder="e.g. Full Stack Developer, Python Backend"
              value={versionLabel}
              onChange={(e) => setVersionLabel(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Primary Resume for Default Matching?</label>
            <select
              value={isPrimary ? "true" : "false"}
              onChange={(e) => setIsPrimary(e.target.value === "true")}
            >
              <option value="true">Yes — Use as Primary</option>
              <option value="false">No — Secondary Version</option>
            </select>
          </div>
        </div>

        <div
          style={{
            border: "2px dashed var(--card-border)",
            borderRadius: 10,
            padding: "36px 20px",
            textAlign: "center",
            background: "rgba(13, 19, 34, 0.5)",
            cursor: "pointer",
          }}
          onClick={() => fileInputRef.current?.click()}
        >
          <div style={{ fontSize: "2rem", marginBottom: 8 }}>📄</div>
          <div style={{ fontSize: "1.05rem", fontWeight: 600, color: "var(--foreground)" }}>
            {uploading ? "Uploading & Extracting Text..." : "Click or Drag & Drop Resume File"}
          </div>
          <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: 4 }}>
            Supports PDF and DOCX documents up to 10MB
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.doc,.txt"
            style={{ display: "none" }}
            onChange={handleFileUpload}
            disabled={uploading}
          />
        </div>
      </div>

      {/* Uploaded Resumes List */}
      <div className="glass-card">
        <h2 style={{ fontSize: "1.2rem", marginBottom: 16 }}>Uploaded Resumes ({resumes.length})</h2>

        {loading ? (
          <p style={{ color: "var(--muted)" }}>Loading resumes...</p>
        ) : resumes.length === 0 ? (
          <div style={{ textAlign: "center", padding: "30px 0", color: "var(--muted)" }}>
            No resumes uploaded yet. Upload your PDF or DOCX above to complete your profile!
          </div>
        ) : (
          <div className="items-list">
            {resumes.map((resume) => (
              <div key={resume.id} className="item-card" style={{ flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: "1.05rem" }}>{resume.original_filename}</strong>
                      {resume.is_primary && (
                        <span
                          style={{
                            fontSize: "0.75rem",
                            background: "rgba(34, 197, 94, 0.15)",
                            color: "var(--success)",
                            padding: "2px 8px",
                            borderRadius: 4,
                            fontWeight: 600,
                          }}
                        >
                          PRIMARY
                        </span>
                      )}
                      <span
                        style={{
                          fontSize: "0.75rem",
                          background: "rgba(56, 189, 248, 0.15)",
                          color: "var(--primary)",
                          padding: "2px 8px",
                          borderRadius: 4,
                        }}
                      >
                        {resume.version_label}
                      </span>
                    </div>

                    <div style={{ color: "var(--muted)", fontSize: "0.82rem", marginTop: 4 }}>
                      {resume.file_size_bytes
                        ? `${(resume.file_size_bytes / 1024).toFixed(1)} KB • `
                        : ""}
                      Uploaded {new Date(resume.created_at).toLocaleDateString()} • Status:{" "}
                      <span style={{ color: "var(--success)" }}>{resume.status}</span>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      className="btn btn-primary"
                      style={{ fontSize: "0.85rem", padding: "6px 12px" }}
                      onClick={() => {
                        setTailorModalResumeId(resume.id);
                        setTailorResult(null);
                      }}
                    >
                      ⚡ Tailor & ATS Score
                    </button>
                    <button
                      className="btn btn-secondary"
                      style={{ fontSize: "0.85rem", padding: "6px 12px" }}
                      onClick={() => handleDownload(resume.id)}
                    >
                      Download
                    </button>
                    <button
                      className="btn btn-danger"
                      onClick={() => handleDelete(resume.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Text Extraction Preview */}
                {resume.text_preview && (
                  <div
                    style={{
                      width: "100%",
                      background: "rgba(0, 0, 0, 0.25)",
                      padding: "10px 14px",
                      borderRadius: 6,
                      fontSize: "0.85rem",
                      color: "#94a3b8",
                      fontFamily: "monospace",
                      lineHeight: 1.4,
                    }}
                  >
                    <strong>Extracted Text Preview:</strong> {resume.text_preview}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tailor & ATS Optimizer Modal */}
      {tailorModalResumeId && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.75)",
            backdropFilter: "blur(4px)",
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
          onClick={() => setTailorModalResumeId(null)}
        >
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 16,
              padding: "1.5rem",
              maxWidth: 700,
              width: "100%",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 24px 64px rgba(0,0,0,0.6)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 800, margin: 0 }}>
                ⚡ AI Resume Tailor & ATS Optimizer
              </h2>
              <button
                onClick={() => setTailorModalResumeId(null)}
                style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", fontSize: "1.2rem" }}
              >
                ✕
              </button>
            </div>

            <p style={{ color: "var(--muted)", fontSize: "0.85rem", marginBottom: "1rem" }}>
              Target a specific job opening to optimize keyword match, receive bullet rewrites, and boost ATS pass rates.
            </p>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem", marginBottom: "0.75rem" }}>
              <div>
                <label style={{ fontSize: "0.78rem", color: "var(--muted)", display: "block", marginBottom: 3 }}>Target Company *</label>
                <input
                  type="text"
                  placeholder="e.g. Datadog, Stripe"
                  value={tailorCompany}
                  onChange={(e) => setTailorCompany(e.target.value)}
                  style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "#fff", padding: "6px 10px", borderRadius: 6, fontSize: "0.85rem" }}
                />
              </div>
              <div>
                <label style={{ fontSize: "0.78rem", color: "var(--muted)", display: "block", marginBottom: 3 }}>Target Job Title *</label>
                <input
                  type="text"
                  placeholder="e.g. Senior Backend Engineer"
                  value={tailorJobTitle}
                  onChange={(e) => setTailorJobTitle(e.target.value)}
                  style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "#fff", padding: "6px 10px", borderRadius: 6, fontSize: "0.85rem" }}
                />
              </div>
            </div>

            <div style={{ marginBottom: "1rem" }}>
              <label style={{ fontSize: "0.78rem", color: "var(--muted)", display: "block", marginBottom: 3 }}>Job Description / Key Requirements (Optional)</label>
              <textarea
                rows={3}
                placeholder="Paste key responsibilities or required qualifications..."
                value={tailorJobDesc}
                onChange={(e) => setTailorJobDesc(e.target.value)}
                style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "#fff", padding: "6px 10px", borderRadius: 6, fontSize: "0.85rem", resize: "vertical" }}
              />
            </div>

            <button
              className="btn-primary"
              onClick={handleRunTailor}
              disabled={tailorLoading}
              style={{ width: "100%", padding: "8px", fontSize: "0.9rem", marginBottom: "1.25rem" }}
            >
              {tailorLoading ? "Optimizing & Scoring…" : "⚡ Run ATS Optimization"}
            </button>

            {tailorResult && (
              <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)", borderRadius: 10, padding: "1.25rem" }}>
                {/* Score meter */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
                  <div>
                    <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>Job keyword coverage</div>
                    <div style={{ fontSize: "1.8rem", fontWeight: 800, color: tailorResult.ats_score >= 80 ? "#22c55e" : "#f59e0b" }}>
                      {tailorResult.ats_score}%
                    </div>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                    Model: {tailorResult.model_used}
                  </div>
                </div>

                {/* Keywords Chips */}
                <div style={{ marginBottom: "1rem" }}>
                  <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: 4 }}>Keyword Analysis</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {tailorResult.matched_keywords?.map((k: string) => (
                      <span key={k} style={{ fontSize: "0.72rem", background: "rgba(34,197,94,0.15)", color: "#22c55e", padding: "2px 8px", borderRadius: 4 }}>
                        ✓ {k}
                      </span>
                    ))}
                    {tailorResult.missing_keywords?.map((k: string) => (
                      <span key={k} style={{ fontSize: "0.72rem", background: "rgba(239,68,68,0.12)", color: "#ef4444", padding: "2px 8px", borderRadius: 4 }}>
                        + Add {k}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Suggested Bullet Rewrites */}
                {tailorResult.suggested_bullet_rewrites?.length > 0 && (
                  <div style={{ marginBottom: "1rem" }}>
                    <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: 4 }}>Recommended Impact Rewrites</div>
                    {tailorResult.suggested_bullet_rewrites.map((r: any, idx: number) => (
                      <div key={idx} style={{ background: "rgba(0,0,0,0.2)", padding: "8px 10px", borderRadius: 6, marginBottom: 6, fontSize: "0.8rem" }}>
                        <div style={{ color: "var(--muted)", textDecoration: "line-through" }}>{r.original}</div>
                        <div style={{ color: "#38bdf8", marginTop: 2, fontWeight: 500 }}>→ {r.suggestion}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Tailored Markdown */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
                    <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>Tailored Resume Version</div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        className="btn-secondary"
                        style={{ fontSize: "0.72rem", padding: "3px 8px" }}
                        onClick={() => {
                          navigator.clipboard.writeText(tailorResult.tailored_resume_markdown);
                          showToast("Copied tailored resume!");
                        }}
                      >
                        📋 Copy
                      </button>
                      <button
                        className="btn-secondary"
                        style={{ fontSize: "0.72rem", padding: "3px 8px" }}
                        onClick={() =>
                          handleDownloadMarkdown(
                            tailorResult.tailored_resume_markdown,
                            tailorCompany,
                            tailorJobTitle
                          )
                        }
                      >
                        📥 Download .md
                      </button>
                      <button
                        className="btn-primary"
                        style={{ fontSize: "0.72rem", padding: "3px 10px" }}
                        onClick={() =>
                          handlePrintPDF(
                            tailorResult.tailored_resume_markdown,
                            tailorCompany,
                            tailorJobTitle
                          )
                        }
                      >
                        🖨️ Print / Save PDF
                      </button>
                    </div>
                  </div>
                  <pre style={{ background: "rgba(0,0,0,0.3)", padding: "10px", borderRadius: 6, fontSize: "0.78rem", color: "#e2e8f0", maxHeight: 180, overflowY: "auto", whiteSpace: "pre-wrap" }}>
                    {tailorResult.tailored_resume_markdown}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
