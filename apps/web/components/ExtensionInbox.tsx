"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export function ExtensionInbox({ pendingId }: { pendingId?: string | null }) {
  const [url, setUrl] = useState("");
  const [accountId, setAccountId] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let active = true;
    api.getChromeAccount().then(account => { if (active) setAccountId(account.id); }).catch(() => {});
    function receive(event: MessageEvent) {
      if (event.source === window && event.origin === location.origin &&
          event.data?.type === "job-agent-inbox-ready" &&
          event.data.accountScoped === true && typeof event.data.url === "string" &&
          /^chrome-extension:\/\/[a-p]{32}\/dashboard\.html$/.test(event.data.url)) {
        setUrl(event.data.url);
        setChecking(false);
      }
    }
    window.addEventListener("message", receive);
    window.postMessage({ type: "job-agent-inbox-request" }, location.origin);
    const timeout = window.setTimeout(() => setChecking(false), 1200);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      window.removeEventListener("message", receive);
    };
  }, [attempt]);
  const inboxUrl = url && accountId ? new URL(url) : null;
  if (inboxUrl) {
    inboxUrl.searchParams.set("account", accountId);
    if (pendingId) inboxUrl.searchParams.set("pending", pendingId);
  }

  return (
    <section className="extension-inbox" aria-label="Chrome application inbox">
      <div className="inbox-heading"><h2>Application inbox</h2>{url && <span>Connected to Chrome</span>}</div>
      {inboxUrl ? <iframe src={inboxUrl.href} title={pendingId ? "Selected Chrome Pending application" : "Pending and applied jobs from Chrome"} /> :
        <div className="inbox-connect">
          <p role="status">{checking ? "Looking for Job Agent in Chrome…" : "Chrome extension connection unavailable"}</p>
          {!checking && <>
            <p>Open this dashboard in the Chrome profile that has Job Agent. If you just updated it, reload it in Chrome Extensions.</p>
            <button className="btn btn-secondary" onClick={() => { setChecking(true); setAttempt(attempt + 1); }}>Retry connection</button>
          </>}
        </div>}
    </section>
  );
}
