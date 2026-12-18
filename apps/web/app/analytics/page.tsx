"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, type AnalyticsMonthlyResponse, type AnalyticsROIResponse, type StatusChangeDetail } from "@/lib/api";
import styles from "./analytics.module.css";

const stages = [
  { label: "Submitted", keys: ["submitted"], color: "#287c8c" },
  { label: "Pending approval", keys: ["pending_approval"], color: "#ae6b1c" },
  { label: "Needs review", keys: ["manual_required"], color: "#aa523e" },
  { label: "Preparing", keys: ["prepared", "submitting"], color: "#447194" },
  { label: "Interviewing", keys: ["interviewing"], color: "#7254a5" },
  { label: "Offered", keys: ["offered"], color: "#347151" },
  { label: "Closed", keys: ["rejected", "cancelled", "failed"], color: "#6b7784" },
];
const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
const otherStage = { label: "Other", keys: [], color: "#525c67" };
type ChartStage = (typeof stages)[number];
const chromeStage: ChartStage = { label: "Chrome Pending", keys: [], color: "#835922" };
const chartStages = [...stages, otherStage, chromeStage];
type PendingJob = Pick<StatusChangeDetail, "title" | "company_name"> & { occurred_at: string | null; pending_id?: string };
type ChangeRow = Pick<StatusChangeDetail, "title" | "company_name" | "occurred_at" | "status"> & Partial<Pick<StatusChangeDetail, "application_id">> & { pending_id?: string };
const fullMonth = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const istDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const istMonth = new Intl.DateTimeFormat("sv-SE", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" });

function useChromePending() {
  const [jobs, setJobs] = useState<PendingJob[]>();
  const [connection, setConnection] = useState<"connecting" | "connected" | "unavailable" | "wrong_account">("connecting");
  useEffect(() => {
    let requestId = "";
    let accountId = "";
    let active = true;
    let retryTimer: number | undefined;
    let timeout: number | undefined;
    function stopTimers() {
      window.clearInterval(retryTimer);
      window.clearTimeout(timeout);
    }
    function requestPending() {
      window.postMessage({ type: "job-agent-request-pending-chart", requestId, accountId }, location.origin);
    }
    function connect() {
      if (!accountId) return;
      stopTimers();
      requestId = crypto.randomUUID();
      setConnection("connecting");
      requestPending();
      retryTimer = window.setInterval(requestPending, 900);
      timeout = window.setTimeout(() => {
        stopTimers();
        setJobs(undefined);
        setConnection("unavailable");
      }, 4700);
    }
    function receive(event: MessageEvent) {
      if (event.source !== window || event.origin !== location.origin ||
          event.data?.type !== "job-agent-pending-chart" || event.data.requestId !== requestId) return;
      if (event.data.accountId && event.data.accountId !== accountId) {
        stopTimers();
        setJobs(undefined);
        setConnection("wrong_account");
        return;
      }
      if (event.data.accountId !== accountId || !Array.isArray(event.data.jobs)) return;
      stopTimers();
      setConnection("connected");
      setJobs(event.data.jobs.filter((job: PendingJob) => job && typeof job.title === "string" &&
        typeof job.company_name === "string" && (job.occurred_at === null || typeof job.occurred_at === "string")));
    }
    window.addEventListener("message", receive);
    window.addEventListener("focus", connect);
    api.getChromeAccount().then(account => {
      if (!active) return;
      accountId = account.id;
      connect();
    }).catch(() => { if (active) setConnection("unavailable"); });
    return () => {
      active = false;
      stopTimers();
      window.removeEventListener("message", receive);
      window.removeEventListener("focus", connect);
    };
  }, []);
  return { jobs, connection };
}

function stageCounts(counts: Record<string, number>) {
  const result = stages.map(stage => ({
    ...stage, count: stage.keys.reduce((sum, key) => sum + (counts[key] ?? 0), 0),
  }));
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return [...result, { ...otherStage, count: total - result.reduce((sum, stage) => sum + stage.count, 0) }];
}

function formatMonth(month: string) {
  return monthLabel.format(new Date(month + "-01T00:00:00Z"));
}

const istDay = new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: "Asia/Kolkata" });

function StatusLineChart({ labels, values, series, selected, onPoint, onLabel, daily = false }: {
  labels: string[];
  values: ReturnType<typeof stageCounts>[];
  series: ChartStage[];
  selected: number;
  onPoint: (index: number, stage: ChartStage) => void;
  onLabel: (index: number) => void;
  daily?: boolean;
}) {
  const plotted = series.filter(stage => values.some(row => row[chartStages.indexOf(stage)].count > 0));
  const step = Math.ceil(Math.max(1, ...values.flatMap(row =>
    plotted.map(stage => row[chartStages.indexOf(stage)].count)
  )) / 5);
  const width = Math.max(720, 100 + labels.length * (daily ? 26 : 66));
  const left = 48;
  const right = width - 40;
  const top = 16;
  const bottom = 196;
  const x = (index: number) => left + index * (right - left) / Math.max(1, labels.length - 1);
  const y = (count: number) => bottom - count / (5 * step) * (bottom - top);

  return <div className={styles.scroll} tabIndex={0} role="region"
    aria-label={daily ? "Daily status line chart" : "Monthly status chart"}>
    <svg className={styles.lineChart} style={{ minWidth: daily ? 640 : Math.max(320, labels.length * 50) }}
      viewBox={`0 0 ${width} 228`} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map(tick => <g key={tick}>
        <line x1={left} x2={right} y1={y(tick * step)} y2={y(tick * step)} className={styles.gridLine} />
        <text x={left - 9} y={y(tick * step) + 4} textAnchor="end">{tick * step}</text>
      </g>)}
      {selected >= 0 && <line x1={x(selected)} x2={x(selected)} y1={top} y2={bottom} className={styles.selectedLine} />}
      {plotted.map(stage => {
        const index = chartStages.indexOf(stage);
        const points = values.map((row, position) => [x(position), y(row[index].count)]);
        return <g key={stage.label}>
          <polyline points={points.map(point => point.join(",")).join(" ")} stroke={stage.color}
            fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {points.map(([cx, cy], position) => values[position][index].count > 0 &&
            <g key={position} className={styles.point} onClick={() => onPoint(position, stage)}>
              <title>{labels[position]} · {stage.label} ({values[position][index].count})</title>
              <circle cx={cx} cy={cy} r={9} fill="transparent" />
              <circle cx={cx} cy={cy} r={position === selected ? 4.5 : 3} fill={stage.color} />
            </g>
          )}
        </g>;
      })}
      {labels.map((label, index) => (!daily || index % 5 === 0 || index === selected) &&
        <text className={index === selected ? styles.activeTick : styles.point} key={label} x={x(index)} y={bottom + 20}
          textAnchor="middle" onClick={() => onLabel(index)}>{label}</text>
      )}
    </svg>
  </div>;
}

function chartStageFor(status: string) {
  return status === chromeStage.label ? chromeStage
    : stages.find(stage => stage.keys.includes(status)) ?? otherStage;
}

function DailyChart({ month, statuses, pending, series, onInspect, onDayChange }: {
  month: string;
  statuses: Record<string, number>;
  pending: PendingJob[];
  series: ChartStage[];
  onInspect: (day: number, stage: ChartStage, jobs: ChangeRow[], trigger?: HTMLElement) => void;
  onDayChange: () => void;
}) {
  const [trackerRows, setTrackerRows] = useState<ChangeRow[]>();
  const [selected, setSelected] = useState(-1);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const keys = Object.keys(statuses);
    const request = keys.length ? api.getMonthlyChanges(month, keys) : Promise.resolve([]);
    request.then(rows => { if (active) setTrackerRows(rows); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [month, statuses, retry]);

  const [year, monthNumber] = month.split("-").map(Number);
  const today = new Date();
  const numDays = month === istMonth.format(today)
    ? Number(istDay.format(today))
    : new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const days = Array.from({ length: numDays }, (_, index) => String(index + 1));
  const buckets: ChangeRow[][] = days.map(() => []);
  for (const row of trackerRows ?? []) {
    const day = Number(istDay.format(new Date(row.occurred_at))) - 1;
    buckets[day]?.push(row);
  }
  for (const job of pending) {
    const date = job.occurred_at;
    if (date) buckets[Number(istDay.format(new Date(date))) - 1]?.push({
      ...job, occurred_at: date, status: chromeStage.label,
    });
  }
  const values = buckets.map(jobs => {
    const counts = new Map<ChartStage, number>();
    for (const job of jobs) {
      const stage = chartStageFor(job.status);
      counts.set(stage, (counts.get(stage) ?? 0) + 1);
    }
    return chartStages.map(stage => ({ ...stage, count: counts.get(stage) ?? 0 }));
  });
  const dailySeries = series.filter(stage => values.some(row => row[chartStages.indexOf(stage)].count > 0));

  function chooseDay(day: number) {
    setSelected(day);
    onDayChange();
  }

  function inspect(day: number, stage: ChartStage, trigger?: HTMLElement) {
    setSelected(day);
    const jobs = buckets[day].filter(job => chartStageFor(job.status) === stage)
      .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
    onInspect(day + 1, stage, jobs, trigger);
  }

  return <section className={styles.monthBreakdown} aria-label={`${formatMonth(month)} daily activity`}>
    <div className={styles.dailyHeading}>
      <h3>{fullMonth.format(new Date(month + "-01T00:00:00Z"))}</h3>
      <span>Daily activity · IST</span>
    </div>
    {error ? <div role="alert"><p>Could not load daily activity.</p>
      <button onClick={() => { setError(false); setRetry(value => value + 1); }}>Try again</button></div>
      : !trackerRows ? <p role="status">Loading daily activity…</p>
      : <>
        <p>{dailySeries.length ? "Daily counts in IST. Select a point to see the jobs for that day."
          : "No daily activity for the visible categories this month."}</p>
        {dailySeries.length > 0 && <StatusLineChart daily labels={days} values={values} series={dailySeries} selected={selected}
          onPoint={inspect} onLabel={chooseDay} />}
        <div className={styles.dayControls}>
          <div className={styles.dayNavigation} role="group" aria-label="Navigate days">
            <button type="button" aria-label="Previous day" disabled={selected <= 0}
              onClick={() => chooseDay(selected - 1)}>‹</button>
            <label className={styles.range}>Inspect day
              <select value={selected} onChange={event => chooseDay(Number(event.target.value))}>
                <option value={-1}>Choose a day</option>
                {days.map((label, index) => <option key={label} value={index}>{label}</option>)}
              </select>
            </label>
            <button type="button" aria-label="Next day" disabled={selected >= days.length - 1}
              onClick={() => chooseDay(selected + 1)}>›</button>
          </div>
          {selected >= 0 && series.map(stage =>
            <button key={stage.label} onClick={event => inspect(selected, stage, event.currentTarget)}>
              {stage.label} <strong>{values[selected][chartStages.indexOf(stage)].count}</strong>
            </button>
          )}
        </div>
      </>}
  </section>;
}

function MonthlyChart({ months, trackerTotal }: {
  months: AnalyticsMonthlyResponse["months"]; trackerTotal: number;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [selected, setSelected] = useState(months.length - 1);
  const { jobs: chromeJobs, connection } = useChromePending();
  const [inspection, setInspection] = useState<{ month: string; stage: ChartStage; day?: number }>();
  const [details, setDetails] = useState<ChangeRow[]>();
  const [detailError, setDetailError] = useState(false);
  const [jobSearch, setJobSearch] = useState("");
  const query = jobSearch.trim().toLowerCase();
  const matchingJobs = details?.filter(job =>
    job.title.toLowerCase().includes(query) || job.company_name.toLowerCase().includes(query)
  ) ?? [];
  const inspectionPanel = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | undefined>(undefined);
  const activeMonthButton = useRef<HTMLButtonElement>(null);

  function closeInspection() {
    setInspection(undefined);
    const trigger = returnFocus.current;
    (trigger?.isConnected ? trigger : activeMonthButton.current)?.focus();
  }
  useEffect(() => {
    if (!inspection) return;
    setJobSearch("");
    inspectionPanel.current?.scrollIntoView({ block: "nearest" });
    inspectionPanel.current?.focus({ preventScroll: true });
  }, [inspection]);
  const chromeMonths = months.map(month => (chromeJobs ?? []).filter(job => {
    const date = Date.parse(job.occurred_at ?? "");
    return Number.isFinite(date) && istMonth.format(date) === month.month;
  }));
  const values = months.map((month, index) => [
    ...stageCounts(month.transitions),
    { ...chromeStage, count: chromeMonths[index].length },
  ]);
  const available = chartStages.filter((stage, index) =>
    (stage !== otherStage || values.some(month => month[index].count > 0)) &&
    (stage !== chromeStage || chromeJobs !== undefined)
  );
  const displayed = available.filter(stage => !hidden.includes(stage.label));
  const datedInRange = chromeMonths.reduce((sum, month) => sum + month.length, 0);
  const undated = chromeJobs?.filter(job => !Number.isFinite(Date.parse(job.occurred_at ?? ""))).length ?? 0;

  function chooseMonth(index: number) {
    setSelected(index);
    setInspection(undefined);
  }

  useEffect(() => {
    if (!inspection || inspection.day !== undefined || inspection.stage === chromeStage) return;
    let active = true;
    const { month, stage } = inspection;
    const keys = stage === otherStage
      ? Object.keys(months.find(item => item.month === month)?.transitions ?? {})
        .filter(key => !stages.some(item => item.keys.includes(key)))
      : stage.keys;
    if (!keys.length) { setDetails([]); return; }
    api.getMonthlyChanges(month, keys).then(rows => {
      if (active) setDetails(rows);
    }).catch(() => {
      if (active) setDetailError(true);
    });
    return () => { active = false; };
  }, [inspection, months]);

  function inspect(index: number, stage: ChartStage, trigger?: HTMLElement) {
    returnFocus.current = trigger;
    setSelected(index);
    setDetails(stage === chromeStage ? chromeMonths[index].map(job => ({
      ...job, occurred_at: job.occurred_at ?? "", status: "Chrome Pending",
    })) : undefined);
    setDetailError(false);
    setInspection({ month: months[index].month, stage });
  }

  return <>
    <div className={styles.chartTools}>
    <div className={styles.series} role="group" aria-label="Chart categories">
      {available.map(stage =>
        <button key={stage.label} type="button" aria-pressed={!hidden.includes(stage.label)}
          onClick={() => setHidden(previous => previous.includes(stage.label)
            ? previous.filter(label => label !== stage.label) : [...previous, stage.label])}>
          <span aria-hidden="true" style={{ background: stage.color }} />{stage.label}{!values.some(month => month[chartStages.indexOf(stage)].count > 0) && " (0)"}
        </button>
      )}
      {hidden.length > 0 && <button type="button" onClick={() => setHidden([])}>Show all categories</button>}
    </div>
    <div className={styles.pendingConnection} data-connected={chromeJobs !== undefined} role="status">
      {chromeJobs !== undefined ? <>
        <strong>{chromeJobs.length} in Chrome Pending</strong>
        <span>{datedInRange} dated in this range{undated > 0 ? ` · ${undated} without a saved date` : ""}</span>
      </> : connection === "connecting" ? <span>Connecting to Chrome Pending…</span> :
        connection === "wrong_account" ? <Link href="/applications#tracker">Connect this account in Applications to view its Chrome Pending jobs</Link> : <>
        <span>Chrome Pending is disconnected. Reload Job Agent in Chrome Extensions, then reload this page.</span>
        <button onClick={() => window.location.reload()}>Reload Analytics</button>
      </>}
    </div>
    </div>
    {trackerTotal === 0 && <p className={styles.trackerNotice}>
      This Job Agent account has no applications in the web tracker.{" "}
      <Link href="/applications#tracker">Open Web tracker to sync Chrome Applied</Link>.
    </p>}
    <div className={styles.overviewPlot}>
      {values.some(row => row.some(stage => stage.count > 0))
        ? <StatusLineChart labels={months.map(month => formatMonth(month.month))} values={values}
            series={displayed} selected={selected} onPoint={inspect} onLabel={chooseMonth} />
        : <p className={styles.emptyChart}>No dated activity is available for this range.</p>}
    </div>
    <div className={styles.monthPicker}>
      <span>Explore a month</span>
      <div className={styles.monthTabs} role="group" aria-label="Choose a month">
        {months.map((month, index) => <button key={month.month} aria-pressed={selected === index}
          ref={selected === index ? activeMonthButton : undefined} onClick={() => chooseMonth(index)}>{formatMonth(month.month)}</button>)}
      </div>
    </div>
    <DailyChart key={months[selected].month} month={months[selected].month}
      statuses={months[selected].transitions} pending={chromeMonths[selected]} series={displayed}
      onDayChange={() => { if (inspection?.day !== undefined) setInspection(undefined); }}
      onInspect={(day, stage, jobs, trigger) => {
        returnFocus.current = trigger;
        setDetailError(false);
        setDetails(jobs);
        setInspection({ month: months[selected].month, stage, day });
      }} />
    {inspection && <section ref={inspectionPanel} tabIndex={-1} className={styles.inspection} aria-label="Jobs at selected chart point"
      onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closeInspection(); } }}>
      <div className={styles.sectionHead}>
        <div>
          <h3>{inspection.stage.label} · {inspection.day && `${inspection.day} `}{formatMonth(inspection.month)}</h3>
          {details && <p>{details.length} {details.length === 1 ? "record" : "records"}</p>}
        </div>
        <button onClick={closeInspection}>Close job list</button>
      </div>
      {details && details.length > 0 && <label className={styles.jobSearch}>
        Find a job in this selection
        <input type="search" placeholder="Role or company" value={jobSearch}
          onChange={event => setJobSearch(event.target.value)} />
      </label>}
      {detailError ? <div role="alert"><p>Could not load jobs.</p>
        <button onClick={() => { setDetailError(false); setInspection({ ...inspection }); }}>Try again</button></div>
        : !details ? <p role="status">Loading jobs…</p>
        : !details.length ? <p>No dated records for this selection.</p>
        : !matchingJobs.length ? <p role="status">No jobs match your search.</p>
        : <div className={styles.scroll} tabIndex={0} role="region" aria-label="Jobs and change dates">
          <table className={styles.table}>
            <thead><tr><th scope="col">Job</th><th scope="col">Company</th><th scope="col">Status</th><th scope="col">Date (IST)</th></tr></thead>
            <tbody>{matchingJobs.map((job, index) => <tr key={index}>
              <th scope="row">{job.application_id
                ? <Link href={`/applications?application=${encodeURIComponent(job.application_id)}#tracker`}>{job.title}</Link>
                : typeof job.pending_id === "string" && job.pending_id
                  ? <Link href={`/applications?pending=${encodeURIComponent(job.pending_id)}#inbox`}>{job.title}</Link>
                  : job.title}</th><td>{job.company_name}</td>
              <td>{job.status.replaceAll("_", " ")}</td><td>{istDate.format(new Date(job.occurred_at))}</td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>}
    <details className={styles.details}>
      <summary>Explore monthly counts</summary>
      <div className={styles.scroll} tabIndex={0} role="region" aria-label="Monthly counts table">
        <table className={styles.table}>
          <thead><tr><th scope="col">Month</th>{displayed.map(stage =>
            <th key={stage.label} scope="col">{stage.label}</th>
          )}</tr></thead>
          <tbody>{months.map((month, index) => <tr key={month.month}>
            <th scope="row">{formatMonth(month.month)}</th>{displayed.map(stage =>
              <td key={stage.label}>
                <button type="button" className={styles.countButton}
                  aria-label={`${formatMonth(month.month)}, ${stage.label}: ${values[index][chartStages.indexOf(stage)].count} records`}
                  onClick={event => inspect(index, stage, event.currentTarget)}>
                  {values[index][chartStages.indexOf(stage)].count}
                </button>
              </td>
            )}
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </>;
}

export default function AnalyticsPage() {
  const [range, setRange] = useState(6);
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<AnalyticsMonthlyResponse>();
  const [sources, setSources] = useState<AnalyticsROIResponse["sources"]>();
  const [error, setError] = useState(false);
  const [sourceError, setSourceError] = useState(false);

  useEffect(() => {
    let active = true;
    api.getMonthlyAnalytics(range).then(result => {
      if (active) setData(result);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [range, retry]);

  useEffect(() => {
    let active = true;
    api.getSourcesROI().then(result => {
      if (active) setSources(result.sources);
    }).catch(() => {
      if (active) setSourceError(true);
    });
    return () => { active = false; };
  }, [retry]);

  const counts = data?.statuses ?? {};
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const rows = stageCounts(counts).filter(stage => stage.label !== otherStage.label || stage.count > 0);
  const activeSources = sources?.filter(source => source.applications_created > 0)
    .sort((a, b) => b.applications_created - a.applications_created);

  function reload() {
    setError(false);
    setSourceError(false);
    setRetry(value => value + 1);
  }

  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <div>
          <h1>Application analytics</h1>
          <p>See when applications moved through your pipeline.</p>
        </div>
        <Link href="/applications#tracker" className={styles.tracker}>Open tracker</Link>
      </header>

      <div className={styles.dashboard}>
        <section className={styles.activity} aria-labelledby="monthly-heading">
          <div className={styles.sectionHead}>
            <div>
              <h2 id="monthly-heading">Monthly status changes</h2>
              <p>Select a point for job details. Dates use India Standard Time.</p>
            </div>
            <label className={styles.range}>
              Month range
              <select value={range} onChange={event => {
                setError(false);
                setData(undefined);
                setRange(Number(event.target.value));
              }}>
                {[3, 6, 12].map(months => <option key={months} value={months}>Last {months} months</option>)}
              </select>
            </label>
          </div>
          {error ? <div role="alert"><p>Couldn’t load application analytics.</p><button onClick={reload}>Try again</button></div>
            : !data ? <p role="status">Loading application activity…</p>
            : <MonthlyChart key={range} months={data.months} trackerTotal={total} />}
        </section>

        <section className={styles.pipeline} aria-labelledby="status-heading">
          <h2 id="status-heading">Current status</h2>
          {data && <>
            <p>{total.toLocaleString("en-IN")} tracked across all months</p>
            <ul className={styles.breakdown}>
              {rows.map(row => <li key={row.label}>
                <span>{row.label}</span><strong>{row.count.toLocaleString("en-IN")}</strong>
                <div aria-hidden="true"><span style={{ width: (row.count / Math.max(total, 1)) * 100 + "%", background: row.color }} /></div>
              </li>)}
            </ul>
          </>}
          <Link href="/applications#inbox">Open Chrome inbox for missing answers</Link>
        </section>
      <section className={styles.sources} aria-labelledby="sources-heading">
        <h2 id="sources-heading">Applications by source</h2>
        <p>All-time tracker totals, grouped by the listing’s source.</p>
        {sourceError ? <div role="alert"><p>Couldn’t load job sources.</p><button onClick={reload}>Try again</button></div>
          : !activeSources ? <p role="status">Loading sources…</p>
          : activeSources.length === 0 ? <p>No applications linked to a job source yet.</p>
          : <div className={styles.scroll}><table className={styles.table}>
            <thead><tr><th scope="col">Source</th><th scope="col">Tracked</th><th scope="col">Submitted or later</th><th scope="col">Offers</th></tr></thead>
            <tbody>{activeSources.map(source => <tr key={source.source_id}>
              <th scope="row">{source.source_name}</th><td>{source.applications_created}</td>
              <td>{source.applications_submitted}</td><td>{source.offers_received}</td>
            </tr>)}</tbody>
          </table></div>}
      </section>
      </div>
    </main>
  );
}
