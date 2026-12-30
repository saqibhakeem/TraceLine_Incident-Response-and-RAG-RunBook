import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, FileText, Loader2, Plus, Trash2, Upload } from "lucide-react";
import { ConfirmDialog, Dialog, ErrorNote } from "../components/Dialog";
import { DocumentViewer } from "../components/DocumentViewer";
import { useToast } from "../components/Toast";
import { Button, Field, Skeleton } from "../components/ui";
import { useWorkspaceData } from "../context/WorkspaceDataContext";
import { api, formatApiError } from "../lib/api";
import { loadSampleRunbooks } from "../lib/sampleRunbooks";
import { minutesSpan, timeAgo, useTitle } from "../lib/time";
import { DocumentItem, Service } from "../types";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const sections = (n: number) => `${n} ${n === 1 ? "section" : "sections"}`;
const ACCEPT = /\.(md|txt|pdf)$/i;

interface UploadRow {
  file: File;
  state: "waiting" | "uploading" | "done" | "failed";
  message?: string;
}

function checkFile(file: File): UploadRow {
  if (!ACCEPT.test(file.name)) return { file, state: "failed", message: "Use a .md, .txt or .pdf file." };
  if (file.size > MAX_FILE_BYTES) return { file, state: "failed", message: "Larger than 10 MB. Split it into smaller files." };
  return { file, state: "waiting" };
}

const UploadDialog: React.FC<{ files: File[]; serviceId: string; onClose: () => void }> = ({ files, serviceId, onClose }) => {
  const { services, refreshKnowledge } = useWorkspaceData();
  const [service, setService] = useState(serviceId);
  const [type, setType] = useState("runbook");
  const [rows, setRows] = useState(() => files.map(checkFile));
  const [busy, setBusy] = useState(false);
  const waiting = rows.filter((r) => r.state === "waiting").length;

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const update = (i: number, change: Partial<UploadRow>) => setRows((all) => all.map((r, n) => (n === i ? { ...r, ...change } : r)));
    for (const [i, row] of rows.entries()) {
      if (row.state !== "waiting") continue;
      update(i, { state: "uploading" });
      const form = new FormData();
      form.append("file", row.file);
      form.append("doc_type", type);
      if (service) form.append("service_id", service);
      try {
        const { data } = await api.post("/documents/upload", form);
        update(i, { state: "done", message: sections(data.chunk_count) });
      } catch (err) {
        update(i, { state: "failed", message: formatApiError(err) });
      }
    }
    await refreshKnowledge(true);
    setBusy(false);
  };

  return (
    <Dialog title={rows.length === 1 ? "Upload a document" : `Upload ${rows.length} documents`} onClose={() => !busy && onClose()}>
      <form onSubmit={upload} className="space-y-4">
        <ul className="divide-y divide-line border-y border-line max-h-60 overflow-y-auto">
          {rows.map((row, i) => (
            <li key={i} className="py-2.5 flex items-start gap-3">
              <span className="w-5 h-5 mt-px flex items-center justify-center shrink-0 text-ink-faint">
                {row.state === "uploading" ? (
                  <Loader2 size={16} className="animate-spin" aria-label="Uploading" />
                ) : row.state === "done" ? (
                  <Check size={16} className="text-good" aria-label="Done" />
                ) : row.state === "failed" ? (
                  <AlertTriangle size={16} className="text-bad" aria-label="Failed" />
                ) : (
                  <FileText size={16} aria-hidden />
                )}
              </span>
              <span className="min-w-0">
                <span className="block [overflow-wrap:anywhere]">{row.file.name}</span>
                {row.message && <span className={`block text-[13px] ${row.state === "failed" ? "text-bad" : "text-ink-faint"}`}>{row.message}</span>}
              </span>
            </li>
          ))}
        </ul>
        {(waiting > 0 || busy) && (
          <>
            <Field label="Which service is it for?" htmlFor="upload-service">
              <select id="upload-service" value={service} disabled={busy} onChange={(e) => setService(e.target.value)} className="field">
                <option value="">All services</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="What kind of document is it?" htmlFor="upload-type">
              <select id="upload-type" value={type} disabled={busy} onChange={(e) => setType(e.target.value)} className="field">
                <option value="runbook">Runbook: how to fix something</option>
                <option value="architecture">Architecture: how something is built</option>
                <option value="post_mortem">Post-mortem: what happened before</option>
              </select>
            </Field>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button look={waiting || busy ? "quiet" : "primary"} disabled={busy} onClick={onClose}>
            {waiting || busy ? "Cancel" : "Close"}
          </Button>
          {(waiting > 0 || busy) && (
            <Button type="submit" look="primary" busy={busy}>
              {busy ? "Uploading" : "Upload"}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
};

const ServiceDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { refreshKnowledge } = useWorkspaceData();
  const toast = useToast();
  const [name, setName] = useState("");
  const [stack, setStack] = useState("");
  const [sla, setSla] = useState(30);
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/services", { name: name.trim(), stack: stack.trim(), sla_minutes: sla, owner_email: owner.trim() });
      await refreshKnowledge(true);
      toast(`${name.trim()} added`);
      onClose();
    } catch (err) {
      setError(formatApiError(err));
      setBusy(false);
    }
  };

  return (
    <Dialog title="Add a service" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="Name" htmlFor="svc-name" hint="Use the name that appears in your logs, so TraceLine can recognise it.">
          <input id="svc-name" autoFocus required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="postgres-primary" className="field" />
        </Field>
        <Field label="Minutes to fix an incident" htmlFor="svc-sla" hint="The clock on each incident counts down to this.">
          <input id="svc-sla" type="number" required min={1} max={10080} value={sla} onChange={(e) => setSla(Number(e.target.value))} className="field" />
        </Field>
        <Field label="What it runs on (optional)" htmlFor="svc-stack">
          <input id="svc-stack" maxLength={200} value={stack} onChange={(e) => setStack(e.target.value)} placeholder="PostgreSQL 16" className="field" />
        </Field>
        <Field label="Owner email (optional)" htmlFor="svc-owner">
          <input id="svc-owner" type="email" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="oncall@company.dev" className="field" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button look="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" look="primary" busy={busy} disabled={!name.trim()}>
            Add service
          </Button>
        </div>
      </form>
    </Dialog>
  );
};

const TYPE_LABEL = { runbook: "Runbook", architecture: "Architecture", post_mortem: "Post-mortem" };

export const KnowledgeHub: React.FC = () => {
  const { services, documents, hasLoadedKnowledge, knowledgeError, refreshKnowledge, removeDocumentFromCache } = useWorkspaceData();
  const toast = useToast();
  const [picked, setPicked] = useState<{ files: File[]; serviceId: string } | null>(null);
  const [addingService, setAddingService] = useState(false);
  const [viewing, setViewing] = useState<DocumentItem | null>(null);
  const [deleting, setDeleting] = useState<DocumentItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [sampleProgress, setSampleProgress] = useState<string | null>(null);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const inputService = useRef("");
  useTitle("Runbooks");

  useEffect(() => {
    refreshKnowledge(true);
  }, [refreshKnowledge]);

  const pickFor = (serviceId: string) => {
    inputService.current = serviceId;
    input.current?.click();
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.delete(`/documents/${deleting.id}`);
      removeDocumentFromCache(deleting.id);
      toast(`${deleting.file_name} deleted`);
      setDeleting(null);
    } catch (err) {
      setDeleteError(formatApiError(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const loadSamples = async () => {
    setSampleError(null);
    setSampleProgress("Starting");
    try {
      await loadSampleRunbooks((done, total) => setSampleProgress(`Adding ${Math.min(done + 1, total)} of ${total}`));
      toast("Sample runbooks added", { to: "/war-room", label: "Try an incident" });
    } catch (err) {
      setSampleError(formatApiError(err));
    } finally {
      await refreshKnowledge(true);
      setSampleProgress(null);
    }
  };

  const reports = documents.filter((d) => d.doc_type === "post_mortem");
  const guides = documents.filter((d) => d.doc_type !== "post_mortem");
  const known = new Set(services.map((s) => s.id));
  const shared = guides.filter((d) => !d.service_id || !known.has(d.service_id));
  const covered = (service: Service) => guides.some((d) => d.service_id === service.id && d.doc_type === "runbook");
  const uncovered = services.filter((s) => !covered(s)).length;
  // A service without a runbook is a problem you want to see before the outage, so it goes first
  const ordered = [...services].sort((a, b) => Number(covered(a)) - Number(covered(b)) || a.name.localeCompare(b.name));
  const nothing = hasLoadedKnowledge && services.length === 0 && documents.length === 0;

  const row = (doc: DocumentItem) => (
    <li key={doc.id} className="group flex items-center gap-2 -mx-3 px-3 rounded-md hover:bg-sunken">
      <button type="button" onClick={() => setViewing(doc)} className="flex-1 min-w-0 flex items-start gap-3 py-2.5 text-left">
        <FileText size={16} aria-hidden className="mt-0.5 text-ink-faint shrink-0" />
        <span className="min-w-0">
          <span className="block font-medium [overflow-wrap:anywhere]">{doc.file_name}</span>
          <span className="block text-[13px] text-ink-faint">
            {TYPE_LABEL[doc.doc_type]}, {sections(doc.chunk_count)}
            {doc.uploaded_at && `, added ${timeAgo(doc.uploaded_at)}`}
          </span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`Delete ${doc.file_name}`}
        onClick={() => {
          setDeleteError(null);
          setDeleting(doc);
        }}
        className="w-10 h-10 inline-flex items-center justify-center rounded text-ink-faint hover:text-bad"
      >
        <Trash2 size={16} aria-hidden />
      </button>
    </li>
  );

  return (
    <div className="page">
      <input
        ref={input}
        type="file"
        multiple
        accept=".md,.txt,.pdf"
        aria-label="Choose documents"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) setPicked({ files, serviceId: inputService.current });
        }}
      />

      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="page-title mb-1.5">Runbooks</h1>
          <p className="text-ink-soft text-[15px] max-w-xl">TraceLine only suggests steps it finds here.</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setAddingService(true)}>
            <Plus size={16} aria-hidden /> Add service
          </Button>
          <Button look="primary" onClick={() => pickFor("")}>
            <Upload size={15} aria-hidden /> Upload
          </Button>
        </div>
      </div>

      {knowledgeError && (
        <div className="mb-6">
          <ErrorNote onRetry={() => refreshKnowledge(true)}>{knowledgeError}</ErrorNote>
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const files = Array.from(e.dataTransfer.files);
          if (files.length) setPicked({ files, serviceId: "" });
        }}
        className={`rounded-xl border border-dashed px-5 py-6 mb-10 transition-colors ${dragging ? "border-link bg-link-soft" : "border-line-strong"}`}
      >
        {nothing ? (
          <div className="text-center py-6 space-y-3">
            <h2 className="text-lg font-semibold tracking-tight">Start with a runbook</h2>
            <p className="text-ink-soft max-w-md mx-auto leading-relaxed">
              Drop your team&apos;s .md, .txt or .pdf files here. To look around first, add three samples for PostgreSQL, Redis and Stripe
              webhooks. You can delete them later.
            </p>
            {sampleError && <ErrorNote>{sampleError}</ErrorNote>}
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <Button look="primary" onClick={() => pickFor("")}>
                Choose files
              </Button>
              <Button busy={sampleProgress !== null} onClick={loadSamples}>
                {sampleProgress ?? "Add sample runbooks"}
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-center text-ink-soft">Drop .md, .txt or .pdf files here to add them.</p>
        )}
      </div>

      {!hasLoadedKnowledge ? (
        !knowledgeError && <Skeleton rows={4} />
      ) : (
        <div className="space-y-12">
          {services.length > 0 && (
            <section aria-labelledby="services">
              <h2 id="services" className="section-title !mb-1">
                Services
              </h2>
              <p className={`mb-5 ${uncovered ? "text-warn font-medium" : "text-ink-soft"}`}>
                {uncovered === 0
                  ? "Every service has a runbook."
                  : `${uncovered} ${uncovered === 1 ? "service has" : "services have"} no runbook.`}
              </p>
              <ul className="border-t border-line">
                {ordered.map((service) => {
                  const own = guides.filter((d) => d.service_id === service.id);
                  return (
                    <li key={service.id} className="grid md:grid-cols-[16rem_minmax(0,1fr)] gap-x-8 gap-y-2 py-5 border-b border-line">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-[15px] [overflow-wrap:anywhere]">{service.name}</h3>
                        <p className="text-[13px] text-ink-faint leading-relaxed [overflow-wrap:anywhere]">
                          {service.stack && <span className="block">{service.stack}</span>}
                          <span className="block">Fix within {minutesSpan(service.sla_minutes)}</span>
                          {service.owner_email && <span className="block">{service.owner_email}</span>}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <ul>{own.map(row)}</ul>
                        {!covered(service) && (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="inline-flex items-center gap-2 text-warn">
                              <AlertTriangle size={16} aria-hidden /> No runbook yet
                            </span>
                            <Button small onClick={() => pickFor(service.id)} aria-label={`Upload a runbook for ${service.name}`}>
                              Upload one
                            </Button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {shared.length > 0 && (
            <section aria-labelledby="shared">
              <h2 id="shared" className="section-title">
                For all services
              </h2>
              <ul>{shared.map(row)}</ul>
            </section>
          )}

          {reports.length > 0 && (
            <section aria-labelledby="reports">
              <h2 id="reports" className="section-title !mb-1">
                Post-mortems
              </h2>
              <p className="text-ink-soft mb-3 max-w-prose">
                Added when an incident is resolved. TraceLine uses them as background, but never takes commands from them.
              </p>
              <ul>{reports.map(row)}</ul>
            </section>
          )}
        </div>
      )}

      {picked && <UploadDialog files={picked.files} serviceId={picked.serviceId} onClose={() => setPicked(null)} />}
      {addingService && <ServiceDialog onClose={() => setAddingService(false)} />}
      {viewing && <DocumentViewer document={viewing} onClose={() => setViewing(null)} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.file_name}?`}
          message="TraceLine will no longer find or cite anything from this document. This cannot be undone."
          confirmLabel="Delete document"
          busy={deleteBusy}
          error={deleteError}
          onConfirm={remove}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
};
