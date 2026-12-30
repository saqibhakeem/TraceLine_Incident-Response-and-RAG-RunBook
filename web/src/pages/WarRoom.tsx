import React, { useCallback, useEffect } from "react";
import { Check, Loader2, Play } from "lucide-react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ErrorNote } from "../components/Dialog";
import { SlaNote, slaMinutes } from "../components/SlaClock";
import { Button, ButtonLink, Severity } from "../components/ui";
import { useTriage } from "../context/TriageContext";
import { useWorkspaceData } from "../context/WorkspaceDataContext";
import { span, useNow, usePolling, useTitle } from "../lib/time";

const MAX_LOG_CHARS = 400_000;

const SAMPLES = [
  {
    label: "Postgres connections full",
    service: "postgres-primary",
    log: "ERROR 2026-11-25T14:02:11Z psycopg2.OperationalError: FATAL: remaining connection slots are reserved for non-replication superuser connections\nActive connection count: 100/100 (idle in transaction: 74)",
  },
  {
    label: "Redis out of memory",
    service: "redis-cache",
    log: "OOM command not allowed when used memory > 'maxmemory' (98.4% saturated, policy allkeys-lru failed to evict volatile keys)\nRedis server on port 6379 rejecting client writes",
  },
  {
    label: "Stripe webhooks failing",
    service: "stripe-consumer",
    log: "CRITICAL 2026-11-25T14:15:22Z StripeWebhookDeliveryError: 504 Gateway Timeout while processing payment_intent.succeeded for customer cus_9824\nQueue backlog spike: 850 unacknowledged events in dead-letter exchange",
  },
];

const Progress: React.FC = () => {
  const { startedAt, traces, log } = useTriage();
  const now = useNow(100);
  const has = (agent: string) => traces.some((t) => t.agent === agent);
  const stages = [
    { label: "Reading the log", done: has("TriageAgent") || has("ResearcherAgent") },
    { label: "Searching your runbooks and past incidents", done: has("ResearcherAgent") },
    { label: "Writing the steps and checking every command", done: has("CommanderAgent") },
  ];
  const current = stages.findIndex((s) => !s.done);

  return (
    <section aria-label="Triage progress" className="rounded-xl bg-surface border border-line overflow-hidden">
      <pre className="bg-term text-term-faint text-[13px] font-mono leading-relaxed px-5 py-4 max-h-28 overflow-hidden whitespace-pre-wrap [overflow-wrap:anywhere]">
        {log.slice(0, 600)}
      </pre>
      <div className="p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-4 mb-5">
          <h2 className="text-lg font-semibold tracking-tight">Finding the fix</h2>
          <span className="text-ink-faint">{span(now - (startedAt ?? now))}</span>
        </div>
        <ol className="space-y-4" aria-live="polite">
          {stages.map((stage, i) => (
            <li key={stage.label} className={`flex items-center gap-3 ${i > current && !stage.done ? "text-ink-faint" : ""}`}>
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                  stage.done ? "bg-good-solid text-white" : "border border-line-strong"
                }`}
              >
                {stage.done ? <Check size={14} aria-label="Done" /> : i === current && <Loader2 size={14} className="animate-spin" aria-hidden />}
              </span>
              <span className={i === current ? "font-medium" : ""}>{stage.label}</span>
            </li>
          ))}
        </ol>
        <p className="mt-6 pt-4 border-t border-line text-ink-soft leading-relaxed">
          This usually takes under a minute. You can open other pages, and TraceLine will tell you when it is ready.
        </p>
      </div>
    </section>
  );
};

const Composer: React.FC = () => {
  const { log, setLog, serviceId, setServiceId, error, run } = useTriage();
  const { services, documents, hasLoadedKnowledge } = useWorkspaceData();
  const tooLong = log.length > MAX_LOG_CHARS;
  const ready = log.trim().length >= 5 && !tooLong;
  const noRunbooks = hasLoadedKnowledge && documents.length === 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (ready) run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e);
  };

  const onDrop = async (e: React.DragEvent) => {
    const file = e.dataTransfer.files[0];
    if (!file) return;
    e.preventDefault();
    setLog((await file.slice(0, MAX_LOG_CHARS * 2).text()).trim());
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {noRunbooks && (
        <div className="rounded-xl bg-warn-soft border border-warn-line p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-ink-soft leading-relaxed">
            <strong className="text-warn font-semibold">Your team has no runbooks yet.</strong> TraceLine has nothing to take steps from.
          </p>
          <ButtonLink small to="/knowledge">
            Add runbooks
          </ButtonLink>
        </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="rounded-xl bg-term border border-term-line overflow-hidden focus-within:ring-2 focus-within:ring-link">
        <label htmlFor="log" className="sr-only">
          Error log
        </label>
        <textarea
          id="log"
          // On a phone this would open the keyboard over the page
          autoFocus={matchMedia("(pointer: fine)").matches}
          rows={12}
          spellCheck={false}
          placeholder="Paste an error log, stack trace or alert. You can also drop a file here."
          value={log}
          onChange={(e) => setLog(e.target.value)}
          onKeyDown={onKeyDown}
          onDrop={onDrop}
          className="block w-full min-h-[14rem] max-h-[60vh] px-5 py-4 bg-transparent text-term-ink text-[13px] font-mono leading-relaxed resize-y outline-none placeholder:text-term-faint"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2 border-t border-term-line text-[13px] text-term-faint">
          <span>Try:</span>
          {SAMPLES.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => {
                setLog(sample.log);
                setServiceId(services.find((s) => s.name === sample.service)?.id ?? "");
              }}
              className="py-1.5 text-term-ink underline underline-offset-4 decoration-term-faint hover:decoration-current"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>
      {tooLong && <p className="text-bad">This log is too long by {(log.length - MAX_LOG_CHARS).toLocaleString()} characters. Keep the part around the first error.</p>}

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <label htmlFor="service" className="sr-only">
          Service
        </label>
        <select id="service" value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="field sm:flex-1">
          <option value="">Find the service from the log</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <Button type="submit" look="primary" disabled={!ready} title="Ctrl + Enter">
          <Play size={15} className="fill-current" aria-hidden />
          Find the fix
        </Button>
      </div>
      <p className="text-[13px] text-ink-faint leading-relaxed">
        Passwords, tokens and keys that TraceLine recognises are removed before the log is saved or sent to the AI. It cannot recognise
        every secret, so check the log first.
      </p>
    </form>
  );
};

const OpenIncidents: React.FC = () => {
  const { getIncidents, hasLoadedIncidents, refreshIncidents, services } = useWorkspaceData();
  const open = getIncidents("ALL").filter((i) => i.status === "OPEN");
  const refresh = useCallback(() => void refreshIncidents("ALL", true), [refreshIncidents]);
  usePolling(refresh, 30_000);

  if (!hasLoadedIncidents("ALL")) return null;
  return (
    <aside aria-label="Open incidents">
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <h2 className="font-semibold">{open.length === 0 ? "Nothing is open" : `Open now (${open.length})`}</h2>
        <Link to="/incidents" className="text-[13px] text-link hover:underline py-1">
          All incidents
        </Link>
      </div>
      {open.length === 0 ? (
        <p className="text-ink-soft leading-relaxed">New incidents show up here with the time left to meet their target.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {open.slice(0, 6).map((incident) => (
            <li key={incident.id}>
              <Link to={`/incidents/${incident.id}`} className="block py-3.5 -mx-3 px-3 rounded-md hover:bg-sunken">
                <span className="flex items-start gap-2.5">
                  <Severity value={incident.severity} />
                  <span className="font-medium leading-6 line-clamp-2">{incident.title}</span>
                </span>
                <span className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[13px]">
                  <span className="text-ink-faint">{incident.service_name}</span>
                  <SlaNote incident={incident} target={slaMinutes(incident, services)} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
};

export const WarRoom: React.FC = () => {
  const [params] = useSearchParams();
  const { startedAt } = useTriage();
  const { refreshKnowledge, refreshIncidents } = useWorkspaceData();
  useTitle("War Room");

  useEffect(() => {
    refreshKnowledge();
    refreshIncidents("ALL", true);
  }, [refreshKnowledge, refreshIncidents]);

  // Links shared before incidents had their own page
  const linked = params.get("incident");
  if (linked) return <Navigate to={`/incidents/${linked}`} replace />;

  return (
    <div className="page grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] items-start">
      <div className="min-w-0">
        <h1 className="page-title mb-1.5">What is broken?</h1>
        <p className="text-ink-soft mb-6 text-[15px]">Paste the error. TraceLine finds the steps in your team&apos;s runbooks and shows where each one came from.</p>
        {startedAt ? <Progress /> : <Composer />}
      </div>
      <OpenIncidents />
    </div>
  );
};
