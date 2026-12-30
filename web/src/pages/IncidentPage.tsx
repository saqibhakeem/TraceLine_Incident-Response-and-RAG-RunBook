import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, Download, Send } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Link, useParams } from "react-router-dom";
import remarkGfm from "remark-gfm";
import { Dialog, ErrorNote } from "../components/Dialog";
import { DocumentViewer } from "../components/DocumentViewer";
import { SlaClock, slaMinutes } from "../components/SlaClock";
import { NoRunbook, StepList } from "../components/StepList";
import { useToast } from "../components/Toast";
import { Button, ButtonLink, CopyButton, Field, Severity, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useWorkspaceData } from "../context/WorkspaceDataContext";
import { api, formatApiError } from "../lib/api";
import { downloadPostmortemMarkdown, downloadPostmortemPdf } from "../lib/exportPostmortem";
import { clockTime, fullTime, timeAgo, usePolling, useTitle } from "../lib/time";
import { Citation, DocumentItem, IncidentDetail, IncidentEvent, MitigationStep } from "../types";

// Finished steps are ordinary timeline notes, so the whole team sees them
const DONE = /^Step (\d+) done: /;
const nameOf = (email: string) => (/@traceline\.dev$/.test(email) ? "TraceLine" : email.split("@")[0]);

const Timeline: React.FC<{ incident: IncidentDetail; onAdd: (note: string) => Promise<void> }> = ({ incident, onAdd }) => {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onAdd(note.trim());
      setNote("");
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="timeline">
      <h2 id="timeline" className="section-title">
        Timeline
      </h2>
      <ol className="space-y-4">
        {incident.events.map((event) => (
          <li key={event.id} className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-3 leading-relaxed">
            <time dateTime={event.created_at} title={event.created_at && fullTime(event.created_at)} className="text-[13px] leading-[1.4rem] text-ink-faint">
              {event.created_at && clockTime(event.created_at)}
            </time>
            <div className="min-w-0">
              <p className="[overflow-wrap:anywhere]">{event.note}</p>
              <p className="text-[13px] text-ink-faint">{nameOf(event.author_email)}</p>
            </div>
          </li>
        ))}
      </ol>
      {incident.status === "OPEN" && (
        <form onSubmit={submit} className="mt-5 space-y-2">
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex gap-2">
            <input
              aria-label="Add an update"
              placeholder="Add an update for the team"
              maxLength={4000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="field min-w-0"
            />
            <Button type="submit" busy={busy} disabled={!note.trim()} aria-label="Post update">
              {!busy && <Send size={15} aria-hidden />}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
};

const ResolveDialog: React.FC<{ incident: IncidentDetail; doneSteps: MitigationStep[]; onClose: () => void; onResolved: () => Promise<void> }> = ({
  incident,
  doneSteps,
  onClose,
  onResolved,
}) => {
  const [cause, setCause] = useState("");
  const [steps, setSteps] = useState(doneSteps.map((s) => s.action).join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post(`/incidents/${incident.id}/resolve`, { root_cause: cause.trim(), resolution_steps: steps.trim() });
      await onResolved();
    } catch (err) {
      setError(formatApiError(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Resolve this incident"
      subtitle="TraceLine writes the post-mortem from your answers and keeps it for the next time this happens."
      onClose={() => !busy && onClose()}
      width="max-w-xl"
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="What caused it?" htmlFor="root-cause">
          <textarea id="root-cause" autoFocus required minLength={5} maxLength={8000} rows={3} value={cause} onChange={(e) => setCause(e.target.value)} placeholder="A nightly job left connections open" className="field" />
        </Field>
        <Field label="What fixed it?" htmlFor="fix" hint={doneSteps.length > 0 ? "Filled in from the steps marked as done. Change anything that is not right." : undefined}>
          <textarea id="fix" required minLength={5} maxLength={8000} rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="Ended the idle sessions and set a timeout" className="field" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button look="quiet" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" look="primary" busy={busy} disabled={cause.trim().length < 5 || steps.trim().length < 5}>
            {busy ? "Writing the post-mortem" : "Resolve incident"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};

export const IncidentPage: React.FC = () => {
  const { id = "" } = useParams();
  const { services, documents, refreshKnowledge, refreshIncidents } = useWorkspaceData();
  const { refreshTeamStats } = useAuth();
  const toast = useToast();
  const [incident, setIncident] = useState<IncidentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [savingStep, setSavingStep] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const [source, setSource] = useState<{ document: DocumentItem; section: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  useTitle(incident?.title ?? "Incident");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<IncidentDetail>(`/incidents/${id}`);
      setIncident(data);
      setError(null);
    } catch (err: any) {
      setError(err.response?.status === 404 ? "This incident does not exist, or it belongs to another team." : formatApiError(err));
    }
  }, [id]);

  useEffect(() => {
    setIncident(null);
    load();
    refreshKnowledge();
  }, [load, refreshKnowledge]);
  usePolling(load, 15_000, incident?.status === "OPEN");

  const steps = incident?.mitigation_json.steps ?? [];
  const doneBy = useMemo(() => {
    const done = new Map<number, string>();
    incident?.events.forEach((event) => {
      const match = DONE.exec(event.note);
      if (match) done.set(Number(match[1]), nameOf(event.author_email));
    });
    return done;
  }, [incident]);

  const addNote = async (note: string) => {
    const { data } = await api.post<IncidentEvent>(`/incidents/${id}/events`, { note });
    setIncident((prev) => prev && { ...prev, events: [...prev.events, data] });
  };

  const markDone = async (step: MitigationStep) => {
    setSavingStep(step.step_number);
    setStepError(null);
    try {
      await addNote(`Step ${step.step_number} done: ${step.action}`.slice(0, 4000));
    } catch (err) {
      setStepError(formatApiError(err));
    } finally {
      setSavingStep(null);
    }
  };

  const openSource = (citation: Citation) => {
    const document = documents.find((d) => d.file_name === citation.source_file);
    if (document) setSource({ document, section: citation.section_title });
    else setStepError(`${citation.source_file} is no longer in your runbooks.`);
  };

  if (!incident) {
    return (
      <div className="page">
        {error ? (
          <div className="max-w-xl space-y-4">
            <ErrorNote onRetry={load}>{error}</ErrorNote>
            <ButtonLink small to="/incidents">
              All incidents
            </ButtonLink>
          </div>
        ) : (
          <Skeleton rows={5} />
        )}
      </div>
    );
  }

  const open = incident.status === "OPEN";
  const plan = incident.mitigation_json;
  const report = incident.postmortem_md;
  const hypothesis = incident.triage_json.root_cause_hypothesis;
  const past = plan.past_incident_matches ?? [];

  const exportPdf = async () => {
    setExporting(true);
    try {
      await downloadPostmortemPdf(report!, {
        incidentId: incident.id,
        title: incident.title,
        serviceName: incident.service_name,
        mttrMinutes: incident.mttr_minutes,
        slaBreached: incident.sla_breached,
      });
    } finally {
      setExporting(false);
    }
  };

  const stepsSection = (
    <section aria-labelledby="steps">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="steps" className="section-title">
          {open ? "What to do" : "The steps TraceLine suggested"}
        </h2>
        {steps.length > 0 && doneBy.size > 0 && (
          <span className="text-ink-faint text-[13px]">
            {doneBy.size} of {steps.length} done
          </span>
        )}
      </div>
      {stepError && (
        <div className="mb-4">
          <ErrorNote>{stepError}</ErrorNote>
        </div>
      )}
      {steps.length > 0 ? (
        <StepList steps={steps} onSource={openSource} doneBy={doneBy} onDone={open ? markDone : undefined} savingStep={savingStep} />
      ) : (
        <NoRunbook
          action={
            <ButtonLink small to="/knowledge">
              Add a runbook
            </ButtonLink>
          }
        >
          <p>TraceLine shows no commands when it cannot find them in your runbooks. Once this is fixed, the post-mortem will be here for next time.</p>
        </NoRunbook>
      )}
    </section>
  );

  return (
    <div className="page">
      <Link to="/incidents" className="inline-flex items-center gap-1 py-1 -ml-1 text-[13px] text-ink-soft hover:text-ink">
        <ChevronLeft size={16} aria-hidden />
        Incidents
      </Link>

      <header className="mt-3 mb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="page-title [overflow-wrap:anywhere]">{incident.title}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-ink-soft">
            <Severity value={incident.severity} />
            <span>{incident.service_name}</span>
            <span title={fullTime(incident.detected_at)}>Started {timeAgo(incident.detected_at)}</span>
            {!open && <span className="font-medium text-good">Resolved</span>}
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <CopyButton text={window.location.href} label="Copy link" className="h-10 px-3 -ml-3 sm:ml-0 text-ink-soft hover:text-ink hover:bg-sunken" />
          {open && (
            <Button look="primary" className="flex-1" onClick={() => setResolving(true)}>
              Resolve incident
            </Button>
          )}
        </div>
      </header>

      {error && (
        <div className="mb-6">
          <ErrorNote onRetry={load}>Live updates stopped. {error}</ErrorNote>
        </div>
      )}
      <SlaClock incident={incident} target={slaMinutes(incident, services)} />

      <div className="mt-10 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1fr)_21rem] items-start">
        <div className="min-w-0 space-y-12">
          {report && (
            <section aria-labelledby="report">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 id="report" className="section-title !mb-0">
                  Post-mortem
                </h2>
                <div className="flex gap-2">
                  <Button small onClick={() => downloadPostmortemMarkdown(report, incident.id)}>
                    <Download size={14} aria-hidden /> Markdown
                  </Button>
                  <Button small busy={exporting} onClick={exportPdf}>
                    {!exporting && <Download size={14} aria-hidden />} PDF
                  </Button>
                </div>
              </div>
              <div className="report max-w-prose">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{report}</ReactMarkdown>
              </div>
            </section>
          )}

          {(plan.summary || hypothesis) && (
            <section aria-labelledby="cause">
              <h2 id="cause" className="section-title">
                What is probably wrong
              </h2>
              <div className="text-[15px] leading-relaxed max-w-prose space-y-3">
                {hypothesis && <p>{hypothesis}</p>}
                {plan.summary && <p className="text-ink-soft">{plan.summary}</p>}
              </div>
            </section>
          )}

          {stepsSection}
        </div>

        <div className="min-w-0 space-y-10">
          <Timeline incident={incident} onAdd={addNote} />

          {past.length > 0 && (
            <section aria-labelledby="past">
              <h2 id="past" className="section-title">
                Seen before
              </h2>
              <ul className="divide-y divide-line border-y border-line">
                {past.map((match) => (
                  <li key={match.incident_id}>
                    <Link to={`/incidents/${match.incident_id}`} className="block py-3 hover:text-link">
                      <span className="font-medium">{match.title}</span>
                      <span className="block text-[13px] text-ink-soft leading-relaxed line-clamp-3 mt-0.5">{match.resolution_summary}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Details" className="divide-y divide-line border-y border-line">
            <details className="group">
              <summary className="py-3 font-medium cursor-pointer">Original log</summary>
              <pre className="mb-4 p-4 rounded-lg bg-term text-term-ink text-[13px] font-mono leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] max-h-96 overflow-y-auto">
                {incident.raw_log}
              </pre>
            </details>
            <details>
              <summary className="py-3 font-medium cursor-pointer">How TraceLine got here</summary>
              <ul className="pb-4 space-y-2 text-[13px]">
                {incident.agent_traces.map((trace, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="font-mono text-ink-soft truncate">{trace.tool}</span>
                    <span className="text-ink-faint shrink-0">{trace.duration_ms}ms</span>
                  </li>
                ))}
              </ul>
            </details>
          </section>
        </div>
      </div>

      {resolving && (
        <ResolveDialog
          incident={incident}
          doneSteps={steps.filter((s) => doneBy.has(s.step_number))}
          onClose={() => setResolving(false)}
          onResolved={async () => {
            await load();
            setResolving(false);
            window.scrollTo({ top: 0 });
            toast("Incident resolved. The post-mortem is ready.");
            refreshIncidents("ALL", true);
            refreshTeamStats();
            refreshKnowledge(true);
          }}
        />
      )}
      {source && <DocumentViewer document={source.document} section={source.section} onClose={() => setSource(null)} />}
    </div>
  );
};
