"use client";

import { useEffect, useRef, useState } from "react";
import { api, type JobListing, type RecruitingContactSearch } from "@/lib/api";

export function RecruitingContactFinder({ job }: { job: JobListing }) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<RecruitingContactSearch>();
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const searchRequest = useRef<AbortController | null>(null);
  const sectionId = "recruiting-contacts-" + job.id;

  useEffect(() => () => searchRequest.current?.abort(), []);

  async function find() {
    setOpen(true);
    if (results || checking) return;
    const controller = new AbortController();
    searchRequest.current = controller;
    setChecking(true);
    setError("");
    try {
      const response = await api.findRecruitingContacts(job.id, controller.signal);
      if (!controller.signal.aborted) setResults(response);
    } catch {
      if (!controller.signal.aborted) setError("Could not check this listing. Try again.");
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  }

  async function save(contact: RecruitingContactSearch["contacts"][number]) {
    if (saving || contact.saved) return;
    setSaving(contact.email);
    setError("");
    setMessage("");
    try {
      await api.addRecruiterContact({
        name: contact.category === "company_inbox" ? "Company contact" : "Hiring Team",
        company_name: job.company_name,
        role_title: contact.category === "company_inbox" ? "General inquiries" : "Recruiting",
        email: contact.email,
        job_listing_id: job.id,
        notes: `Recruiting contact found for ${job.title}. Evidence: ${contact.source_kind.replaceAll("_", " ")}.\nSource: ${contact.source_url}\n${contact.excerpt}`,
      });
      setResults(previous => previous && ({
        ...previous,
        contacts: previous.contacts.map(item => item.email === contact.email ? { ...item, saved: true } : item),
      }));
      setMessage("Saved to Recruiter CRM.");
    } catch {
      setError("Could not save the contact. Try again.");
    } finally {
      setSaving(null);
    }
  }

  const search = new URLSearchParams({ q: `"${job.company_name}" careers recruiting contact email` });

  return <div className="jobs-recruiting">
    <button type="button" className="btn btn-secondary" aria-expanded={open} aria-controls={sectionId}
      onClick={() => open ? setOpen(false) : void find()}>
      {open ? "Hide recruiting contacts" : "Find recruiting contact"}
    </button>
    {open && <section id={sectionId} className="jobs-recruiting-results" aria-label="Recruiting contacts">
      {checking && <p role="status">Checking the listing and public web…</p>}
      {error && <p role="alert">{error} {!results && <button type="button" className="btn btn-secondary" onClick={() => void find()}>Retry</button>}</p>}
      {results && <>
        <p>{results.checked_live_listing ? "Checked the live listing and imported description." : "Checked the imported job description."}</p>
        <p>{results.web_search === "ai_refined" ? "Local AI refined the public-web search." :
          results.web_search === "checked" ? "Searched public web pages for this company." :
          results.web_search === "unavailable" ? "Public web search is temporarily unavailable." :
            "Automatic public web search requires a free Tavily API key."}</p>
        {results.contacts.length ? <ul>
          {results.contacts.map(contact => <li key={contact.email}>
            <div>
              <strong>{contact.email}</strong>
              {contact.category === "company_inbox" && <p>General company inbox</p>}
              <p>{contact.excerpt}</p>
              <a href={contact.source_url} target="_blank" rel="noreferrer">
                {contact.source_kind === "web_search"
                  ? contact.source_title || "Open public source"
                  : contact.source_kind === "live_listing" ? "View live listing source" : "Open original listing"}
              </a>
              {contact.source_kind === "web_search" && <p>From a search excerpt. Check the source before saving.</p>}
            </div>
            <button type="button" className="btn btn-secondary" disabled={contact.saved || saving !== null}
              onClick={() => void save(contact)}>
              {contact.saved ? "Saved in CRM" : saving === contact.email ? "Saving…" : "Save to CRM"}
            </button>
          </li>)}
        </ul> : <p>No published recruiting email was found in the sources checked.</p>}
        <a href={`https://www.google.com/search?${search}`} target="_blank" rel="noreferrer">Search for a company recruiting contact</a>
      </>}
      {message && <p role="status">{message} <a href="/outreach">Open Outreach</a></p>}
    </section>}
  </div>;
}
