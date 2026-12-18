"use client";

import { useEffect, useState, useCallback } from "react";
import {
  api,
  type ResumeItem,
  CoverLetterResponse,
  OutreachEmailResponse,
  LinkedInNoteResponse,
  RecruiterContact,
} from "@/lib/api";

type GeneratorMode = "cover_letter" | "cold_email" | "linkedin_note";

function publicSource(value: string | null | undefined): URL | null {
  if (!value || value.length > 2000) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function savedSource(notes: string | null | undefined): URL | null {
  return publicSource(notes?.match(/^Source: (\S+)$/m)?.[1]);
}

export default function OutreachPage() {
  const [activeTab, setActiveTab] = useState<"generator" | "contacts">("generator");
  const [mode, setMode] = useState<GeneratorMode>("cold_email");

  // Form inputs
  const [recipient, setRecipient] = useState("");
  const [linkedContact, setLinkedContact] = useState<RecruiterContact | null>(null);
  const [resumes, setResumes] = useState<ResumeItem[]>([]);
  const [resumeId, setResumeId] = useState("");
  const [mailbox, setMailbox] = useState<Awaited<ReturnType<typeof api.getOutreachMailbox>>>();
  const [mailboxError, setMailboxError] = useState(false);
  const [draftId, setDraftId] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState("");

  const [companyName, setCompanyName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [recruiterName, setRecruiterName] = useState("");
  const [recruiterRole, setRecruiterRole] = useState("Technical Recruiter");
  const [emailIntent, setEmailIntent] = useState<"specific_role" | "openings">("specific_role");
  const [jobDescription, setJobDescription] = useState("");

  // Generation output
  const [loading, setLoading] = useState(false);
  const [generatedText, setGeneratedText] = useState("");
  const [generatedSubject, setGeneratedSubject] = useState("");
  const [modelUsed, setModelUsed] = useState("");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Contacts
  const [contacts, setContacts] = useState<RecruiterContact[]>([]);
  const [newContactModal, setNewContactModal] = useState(false);
  const [newContactForm, setNewContactForm] = useState({
    name: "",
    company_name: "",
    role_title: "",
    email: "",
    linkedin_url: "",
    notes: "",
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const loadContacts = useCallback(async () => {
    try {
      const data = await api.listRecruiterContacts();
      setContacts(data);
    } catch {
      // offline / starting up
    }
  }, []);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    let active = true;
    api.getOutreachMailbox().then(result => { if (active) setMailbox(result); })
      .catch(() => { if (active) setMailboxError(true); });
    api.listResumes().then(items => {
      if (!active) return;
      setResumes(items);
      setResumeId((items.find(item => item.is_primary) ?? items[0])?.id ?? "");
    }).catch(() => { if (active) setSendError("Could not load your résumés."); });
    return () => { active = false; };
  }, []);

  function clearDraft() {
    setGeneratedText("");
    setGeneratedSubject("");
    setDraftId("");
    setSent(false);
    setSendError("");
    setModelUsed("");
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (params.get("capture") !== "contact") return;
    const source = publicSource(params.get("source"));
    const email = params.get("email")?.trim() || "";
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (!source || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
    const linkedin = /(^|\.)linkedin\.com$/i.test(source.hostname) && /^\/in\//.test(source.pathname);
    setNewContactForm({
      name: "", company_name: "", role_title: "", email,
      linkedin_url: linkedin ? source.href : "", notes: `Source: ${source.href}`,
    });
    setActiveTab("contacts");
    setNewContactModal(true);
  }, []);

  async function composeFor(contact: RecruiterContact) {
    if (!contact.email) return;
    clearDraft();
    setLinkedContact(contact);
    setRecipient(contact.email);
    setCompanyName(contact.company_name);
    setRecruiterName(contact.name);
    setRecruiterRole(contact.role_title || "Recruiter");
    setJobTitle("");
    setJobDescription("");
    setMode("cold_email");
    setEmailIntent("specific_role");
    setActiveTab("generator");
    if (contact.job_listing_id) {
      setLoading(true);
      try {
        const job = await api.getJob(contact.job_listing_id);
        setJobTitle(job.title);
        setJobDescription(job.description?.slice(0, 10000) ?? "");
      } catch {
        showToast("Enter the job details to tailor this email.");
      } finally {
        setLoading(false);
      }
    }
  }

  async function sendDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || sent || !draftId || mailbox?.state !== "ready" ||
        !resumeId || !generatedSubject.trim() || !generatedText.trim()) return;
    setSending(true);
    setSendError("");
    try {
      await api.sendOutreach({
        request_id: draftId, recipient: recipient.trim(), resume_id: resumeId, contact_id: linkedContact?.id,
        subject: generatedSubject.trim(), body: generatedText.trim(),
      });
      setSent(true);
      if (linkedContact) void loadContacts();
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Delivery could not be confirmed.");
    } finally {
      setSending(false);
    }
  }

  const handleGenerate = async () => {
    if (!companyName.trim() || !jobTitle.trim()) {
      alert("Please specify at least Company Name and Job Title.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "cover_letter") {
        const res = await api.generateCoverLetter({
          job_title: jobTitle,
          company_name: companyName,
          job_description: jobDescription,
        });
        setGeneratedText(res.cover_letter_text);
        setGeneratedSubject("");
        setModelUsed(res.model_used);
      } else if (mode === "cold_email") {
        const res = await api.generateOutreachEmail({
          recruiter_name: recruiterName.trim() || "Hiring Team",
          recruiter_role: recruiterRole,
          job_description: jobDescription,
          intent: emailIntent,
          resume_id: resumeId || undefined,
          company_name: companyName,
          job_title: jobTitle,
        });
        setGeneratedSubject(res.subject);
        setGeneratedText(res.body);
        setDraftId(crypto.randomUUID());
        setSent(false);
        setSendError("");
        setModelUsed(res.model_used);
      } else if (mode === "linkedin_note") {
        const res = await api.generateLinkedInNote({
          recruiter_name: recruiterName || "Recruiter",
          company_name: companyName,
          job_title: jobTitle,
        });
        setGeneratedText(res.note_text);
        setGeneratedSubject("");
        setModelUsed(res.model_used);
      }
      showToast("Generated successfully!");
    } catch (e: any) {
      alert("Generation failed: " + (e.message || "Unknown error"));
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = () => {
    const textToCopy = generatedSubject ? `Subject: ${generatedSubject}\n\n${generatedText}` : generatedText;
    navigator.clipboard.writeText(textToCopy);
    showToast("Copied to clipboard!");
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactForm.name || !newContactForm.company_name) return;
    try {
      await api.addRecruiterContact(newContactForm);
      setNewContactModal(false);
      setNewContactForm({ name: "", company_name: "", role_title: "", email: "", linkedin_url: "", notes: "" });
      loadContacts();
      showToast("Recruiter contact saved!");
    } catch (e: any) {
      alert("Failed to add contact: " + e.message);
    }
  };

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    try {
      await api.updateContactStatus(id, newStatus);
      loadContacts();
    } catch (e: any) {
      alert("Failed to update status: " + e.message);
    }
  };

  const handleDeleteContact = async (id: string) => {
    if (!confirm("Delete this recruiter contact?")) return;
    try {
      await api.deleteRecruiterContact(id);
      loadContacts();
    } catch (e: any) {
      alert("Failed to delete contact: " + e.message);
    }
  };

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: "2rem 1rem" }}>
      {toastMsg && (
        <div style={{ position: "fixed", top: 20, right: 20, zIndex: 1000, background: "#22c55e", color: "#fff", padding: "8px 16px", borderRadius: 8, fontWeight: 600, boxShadow: "0 4px 12px rgba(0,0,0,0.3)" }}>
          ✓ {toastMsg}
        </div>
      )}

      {/* Header */}
      <div style={{ marginBottom: "1.5rem" }}>
        <h1 style={{ fontSize: "1.8rem", fontWeight: 800, margin: 0 }}>Recruiter Outreach & Cover Letters</h1>
        <p style={{ color: "var(--muted)", marginTop: 4, fontSize: "0.92rem" }}>
          Generate tailored cover letters, recruiter cold emails, and LinkedIn notes grounded strictly in your verified profile.
        </p>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: "flex", gap: "0.5rem", borderBottom: "1px solid var(--border)", marginBottom: "1.5rem" }}>
        <button
          onClick={() => setActiveTab("generator")}
          style={{
            background: "none",
            border: "none",
            borderBottom: activeTab === "generator" ? "2px solid var(--primary)" : "2px solid transparent",
            color: activeTab === "generator" ? "var(--primary)" : "var(--muted)",
            padding: "8px 16px",
            fontWeight: 700,
            cursor: "pointer",
            fontSize: "0.9rem",
          }}
        >
          ✨ AI Outreach Generator
        </button>
        <button
          onClick={() => setActiveTab("contacts")}
          style={{
            background: "none",
            border: "none",
            borderBottom: activeTab === "contacts" ? "2px solid var(--primary)" : "2px solid transparent",
            color: activeTab === "contacts" ? "var(--primary)" : "var(--muted)",
            padding: "8px 16px",
            fontWeight: 700,
            cursor: "pointer",
            fontSize: "0.9rem",
          }}
        >
          📇 Recruiter CRM ({contacts.length})
        </button>
      </div>

      {activeTab === "generator" && (
        <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1.3fr", gap: "1.5rem", alignItems: "start" }}>
          {/* Controls Form */}
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: "1.25rem" }}>
            <h3 style={{ margin: "0 0 1rem", fontSize: "1.05rem", fontWeight: 700 }}>Configuration</h3>

            {/* Mode selection */}
            <div style={{ marginBottom: "1rem" }}>
              <label style={{ fontSize: "0.8rem", color: "var(--muted)", display: "block", marginBottom: 6 }}>Generation Type</label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                {[
                  { id: "cover_letter", label: "Cover Letter" },
                  { id: "cold_email", label: "Cold Email" },
                  { id: "linkedin_note", label: "LinkedIn Note" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={loading || sending}
                    onClick={() => {
                      if (mode === m.id) return;
                      setMode(m.id as GeneratorMode);
                      clearDraft();
                      if (m.id !== "cold_email") setLinkedContact(null);
                    }}
                    style={{
                      background: mode === m.id ? "var(--primary)" : "rgba(255,255,255,0.04)",
                      color: mode === m.id ? "#fff" : "var(--muted)",
                      border: "1px solid var(--border)",
                      borderRadius: 6,
                      padding: "6px 8px",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              <div>
                <label style={{ fontSize: "0.8rem", color: "var(--muted)", display: "block", marginBottom: 4 }}>Company Name *</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g. Stripe, OpenAI, Datadog"
                  style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "var(--text)", padding: "7px 10px", borderRadius: 6, fontSize: "0.85rem" }}
                />
              </div>

              <div>
                <label style={{ fontSize: "0.8rem", color: "var(--muted)", display: "block", marginBottom: 4 }}>Job Title *</label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Full-Stack Engineer, AI Engineer"
                  style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "var(--text)", padding: "7px 10px", borderRadius: 6, fontSize: "0.85rem" }}
                />
              </div>

              {mode !== "cover_letter" && (
                <>
                  <div>
                    <label style={{ fontSize: "0.8rem", color: "var(--muted)", display: "block", marginBottom: 4 }}>Recruiter / Contact Name</label>
                    <input
                      type="text"
                      value={recruiterName}
                      onChange={(e) => setRecruiterName(e.target.value)}
                      placeholder="e.g. Sarah Jenkins"
                      style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "var(--text)", padding: "7px 10px", borderRadius: 6, fontSize: "0.85rem" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "0.8rem", color: "var(--muted)", display: "block", marginBottom: 4 }}>Recruiter Role</label>
                    <input
                      type="text"
                      value={recruiterRole}
                      onChange={(e) => setRecruiterRole(e.target.value)}
                      placeholder="e.g. Technical Recruiter, VP of Eng"
                      style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "var(--text)", padding: "7px 10px", borderRadius: 6, fontSize: "0.85rem" }}
                    />
                  </div>
                </>
              )}

              {mode === "cold_email" && (
                <label className="outreach-purpose">Email purpose
                  <select className="outreach-mail-field" value={emailIntent}
                    onChange={event => setEmailIntent(event.target.value === "openings" ? "openings" : "specific_role")}>
                    <option value="specific_role">Contact a recruiter about a role</option>
                    <option value="openings">Ask about current or upcoming openings</option>
                  </select>
                </label>
              )}

              {mode !== "linkedin_note" && (
                <div>
                  <label style={{ fontSize: "0.8rem", color: "var(--muted)", display: "block", marginBottom: 4 }}>Job Description / Key Requirements (Optional)</label>
                  <textarea
                    rows={4}
                    maxLength={10000}
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                    placeholder="Paste job description snippets here..."
                    style={{ width: "100%", background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "var(--text)", padding: "7px 10px", borderRadius: 6, fontSize: "0.85rem", resize: "vertical" }}
                  />
                </div>
              )}

              <button
                className="btn-primary"
                onClick={handleGenerate}
                disabled={loading || sending}
                style={{ marginTop: 8, padding: "8px", fontSize: "0.9rem" }}
              >
                {loading ? "Generating with AI…" : "✨ Generate Message"}
              </button>
            </div>
          </div>

          {/* Generated Result */}
          <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: "1.25rem", minHeight: 350, display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700 }}>AI Generated Draft</h3>
              {generatedText && (
                <button
                  className="btn-secondary"
                  onClick={copyToClipboard}
                  style={{ fontSize: "0.78rem", padding: "4px 10px" }}
                >
                  📋 Copy to Clipboard
                </button>
              )}
            </div>

            {mode === "cold_email" && draftId && (
              <div style={{ marginBottom: "0.75rem", background: "rgba(255,255,255,0.04)", padding: "8px 12px", borderRadius: 6, border: "1px solid var(--border)" }}>
                <span style={{ fontSize: "0.75rem", color: "var(--muted)", display: "block" }}>Subject:</span>
                <input id="outreach-subject" aria-label="Email subject" className="outreach-mail-field"
                  value={generatedSubject} maxLength={250} disabled={sending || sent}
                  onChange={event => setGeneratedSubject(event.target.value)} />
              </div>
            )}

            {generatedText ? (
              <textarea
                value={generatedText}
                aria-label="Draft message"
                readOnly={sending || sent}
                onChange={(e) => setGeneratedText(e.target.value)}
                rows={14}
                style={{
                  flex: 1,
                  width: "100%",
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: "1rem",
                  color: "var(--text)",
                  fontSize: "0.88rem",
                  lineHeight: 1.6,
                  resize: "vertical",
                  boxSizing: "border-box",
                }}
              />
            ) : (
              <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "var(--muted)", textAlign: "center", padding: "2rem" }}>
                <span style={{ fontSize: "2.5rem", marginBottom: "0.5rem" }}>✍️</span>
                <p style={{ margin: 0, fontSize: "0.88rem" }}>
                  Fill in the company and job title on the left and click <strong>Generate Message</strong> to draft tailored outreach.
                </p>
              </div>
            )}

            {mode === "cold_email" && draftId && (
              <form className="outreach-delivery" onSubmit={event => void sendDraft(event)}>
                <h4>Send with résumé</h4>
                {mailbox?.state === "ready" ? <p>From {mailbox.sender}</p> :
                  mailbox?.state === "sign_in" ? <p><a href="/login">Sign in to the account linked to your mailbox</a> to send.</p> :
                    mailbox?.state === "unconfigured" ? <p>Email delivery is disabled until the outreach SMTP settings are configured.</p> :
                      <p>{mailboxError ? "Could not check email delivery settings." : "Checking email delivery settings…"}</p>}
                <label>Recipient email
                  <input className="outreach-mail-field" type="email" required value={recipient}
                    disabled={sending || sent} readOnly={!!linkedContact}
                    onChange={event => setRecipient(event.target.value)} list={linkedContact ? undefined : "outreach-recipients"} />
                </label>
                <datalist id="outreach-recipients">{contacts.filter(contact => contact.email).map(contact =>
                  <option key={contact.id} value={contact.email ?? ""}>{contact.name}</option>
                )}</datalist>
                <label>Résumé attachment
                  <select className="outreach-mail-field" value={resumeId} disabled={sending || sent}
                    required onChange={event => setResumeId(event.target.value)}>
                    <option value="">Choose a résumé</option>
                    {resumes.map(resume => <option key={resume.id} value={resume.id}>{resume.original_filename}</option>)}
                  </select>
                </label>
                {!resumes.length && <a href="/resumes">Upload a résumé</a>}
                <button className="btn btn-primary" disabled={loading || sending || sent || mailbox?.state !== "ready" ||
                  !recipient.trim() || !resumeId || !generatedSubject.trim() || !generatedText.trim()}>
                  {sent ? "Sent" : sending ? "Sending…" : "Send email"}
                </button>
                {linkedContact && <p>Linked to {linkedContact.name} in the recruiter CRM.</p>}
                {sent && <p role="status">Your email and résumé were accepted by the mail server.
                  {linkedContact && " The send was recorded in the CRM."}</p>}
                {sendError && <p role="alert">{sendError}</p>}
              </form>
            )}

            {modelUsed && (
              <div style={{ marginTop: "0.75rem", fontSize: "0.72rem", color: "var(--muted)" }}>
                Generated via {modelUsed} · Grounded in verified profile facts
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "contacts" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <p style={{ color: "var(--muted)", margin: 0, fontSize: "0.85rem" }}>
              Track recruiter interactions, follow-ups, and response statuses.
            </p>
            <button className="btn-primary" onClick={() => setNewContactModal(true)} style={{ fontSize: "0.82rem", padding: "6px 14px" }}>
              + Add Recruiter Contact
            </button>
          </div>

          {contacts.length === 0 ? (
            <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: "3rem", textAlign: "center" }}>
              <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>📇</div>
              <div style={{ fontWeight: 600 }}>No recruiter contacts tracked yet</div>
              <p style={{ color: "var(--muted)", fontSize: "0.85rem", marginTop: 4 }}>
                Add recruiters from your target companies to track cold emails and connection notes.
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {contacts.map((c) => (
                <div
                  key={c.id}
                  style={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: "1rem",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.75rem",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>{c.name}</span>
                      <span style={{ fontSize: "0.8rem", color: "var(--primary)" }}>@ {c.company_name}</span>
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--muted)", marginTop: 2 }}>
                      {c.role_title || "Recruiter"}
                      {c.email && ` · ✉ ${c.email}`}
                      {savedSource(c.notes) && <span>{" · "}<a href={savedSource(c.notes)?.href}
                        target="_blank" rel="noreferrer">Contact source ↗</a></span>}
                      {c.linkedin_url && (
                        <span>
                          {" "}· <a href={c.linkedin_url} target="_blank" rel="noreferrer" style={{ color: "var(--primary)" }}>LinkedIn ↗</a>
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                    {c.email
                      ? <button type="button" className="btn btn-secondary" disabled={loading || sending}
                          onClick={() => void composeFor(c)}>Compose email</button>
                      : <span style={{ color: "var(--muted)", fontSize: ".8rem" }}>No email address</span>}
                    <select aria-label={`Status for ${c.name}`}
                      value={c.status}
                      onChange={(e) => handleUpdateStatus(c.id, e.target.value)}
                      style={{
                        background: "rgba(255,255,255,0.06)",
                        border: "1px solid var(--border)",
                        color: "var(--text)",
                        borderRadius: 6,
                        padding: "4px 8px",
                        fontSize: "0.8rem",
                      }}
                    >
                      <option value="discovered">Discovered</option>
                      <option value="drafted">Drafted</option>
                      <option value="contacted">Contacted</option>
                      <option value="replied">Replied 🎉</option>
                      <option value="no_reply">No Reply</option>
                    </select>
                    <button
                      onClick={() => handleDeleteContact(c.id)}
                      style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: "0.85rem" }}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Contact Modal */}
          {newContactModal && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100 }}>
              <form onSubmit={handleAddContact} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: "1.5rem", maxWidth: 450, width: "100%" }}>
                <h3 style={{ margin: "0 0 1rem" }}>Add Recruiter Contact</h3>
                {savedSource(newContactForm.notes) && <p>Source: <a href={savedSource(newContactForm.notes)?.href}
                  target="_blank" rel="noreferrer">{savedSource(newContactForm.notes)?.hostname}</a></p>}
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <input
                    type="text"
                    required
                    placeholder="Recruiter Name *"
                    value={newContactForm.name}
                    onChange={(e) => setNewContactForm({ ...newContactForm, name: e.target.value })}
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "#fff", padding: "7px 10px", borderRadius: 6 }}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Company Name *"
                    value={newContactForm.company_name}
                    onChange={(e) => setNewContactForm({ ...newContactForm, company_name: e.target.value })}
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "#fff", padding: "7px 10px", borderRadius: 6 }}
                  />
                  <input
                    type="text"
                    placeholder="Role (e.g. Technical Recruiter)"
                    value={newContactForm.role_title}
                    onChange={(e) => setNewContactForm({ ...newContactForm, role_title: e.target.value })}
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "#fff", padding: "7px 10px", borderRadius: 6 }}
                  />
                  <input
                    type="email"
                    placeholder="Email address"
                    value={newContactForm.email}
                    onChange={(e) => setNewContactForm({ ...newContactForm, email: e.target.value })}
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "#fff", padding: "7px 10px", borderRadius: 6 }}
                  />
                  <input
                    type="url"
                    placeholder="LinkedIn Profile URL"
                    value={newContactForm.linkedin_url}
                    onChange={(e) => setNewContactForm({ ...newContactForm, linkedin_url: e.target.value })}
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid var(--border)", color: "#fff", padding: "7px 10px", borderRadius: 6 }}
                  />
                  <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                    <button type="submit" className="btn-primary" style={{ flex: 1 }}>Save Contact</button>
                    <button type="button" className="btn-secondary" onClick={() => setNewContactModal(false)}>Cancel</button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
