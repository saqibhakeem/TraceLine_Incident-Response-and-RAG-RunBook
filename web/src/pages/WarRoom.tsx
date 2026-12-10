import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Play,
  Copy,
  Check,
  Send,
  Clock,
  FileText,
  History,
  CheckCircle2,
  X,
  FileWarning,
  RefreshCw,
  Activity,
  Download,
  Loader2,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, formatApiError } from "../lib/api";
import { supabase } from "../lib/supabase";
import { downloadPostmortemMarkdown, downloadPostmortemPdf } from "../lib/exportPostmortem";
import { useAuth } from "../context/AuthContext";
import { useWorkspaceData } from "../context/WorkspaceDataContext";
import {
  TriageResponse,
  IncidentDetail,
  ResolveResponse,
  AgentTrace,
} from "../types";

const SAMPLE_LOGS = [
  {
    label: "PostgreSQL Pool Exhaustion",
    service: "postgres-primary",
    badge: "SEV-1",
    log: "ERROR 2026-11-25T14:02:11Z psycopg2.OperationalError: FATAL: remaining connection slots are reserved for non-replication superuser connections\nActive connection count: 100/100 (idle in transaction: 74)",
  },
  {
    label: "Redis OOM Eviction",
    service: "redis-cache",
    badge: "SEV-2",
    log: "OOM command not allowed when used memory > 'maxmemory' (98.4% saturated, policy allkeys-lru failed to evict volatile keys)\nRedis server on port 6379 rejecting client writes",
  },
  {
    label: "Stripe Webhook Timeout",
    service: "stripe-consumer",
    badge: "SEV-2",
    log: "CRITICAL 2026-11-25T14:15:22Z StripeWebhookDeliveryError: 504 Gateway Timeout while processing payment_intent.succeeded for customer cus_9824\nQueue backlog spike: 850 unacknowledged events in dead-letter exchange",
  },
];

function getSeverityBadgeClass(severity: string): string {
  switch (severity) {
    case "SEV-1":
      return "bg-red-50 text-red-700 border-red-200";
    case "SEV-2":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "SEV-3":
      return "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export const WarRoom: React.FC = () => {
  const [searchParams] = useSearchParams();
  const incidentParam = searchParams.get("incident");
  const { refreshTeamStats } = useAuth();
  const { services, refreshKnowledge, invalidateIncidents } = useWorkspaceData();

  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [rawLog, setRawLog] = useState("");
  const [triageLoading, setTriageLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeIncident, setActiveIncident] = useState<IncidentDetail | null>(null);
  const [agentTraces, setAgentTraces] = useState<AgentTrace[]>([]);
  const [traceElapsedMs, setTraceElapsedMs] = useState(0);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const [eventNote, setEventNote] = useState("");
  const [eventSubmitting, setEventSubmitting] = useState(false);

  const [showResolveModal, setShowResolveModal] = useState(false);
  const [rootCauseInput, setRootCauseInput] = useState("");
  const [resolutionStepsInput, setResolutionStepsInput] = useState("");
  const [resolveLoading, setResolveLoading] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [resolveResult, setResolveResult] = useState<ResolveResponse | null>(null);

  useEffect(() => {
    refreshKnowledge();
  }, [refreshKnowledge]);

  useEffect(() => {
    if (!triageLoading) {
      setTraceElapsedMs(0);
      return;
    }
    const start = performance.now();
    const timer = setInterval(() => {
      setTraceElapsedMs(Math.round(performance.now() - start));
    }, 100);
    return () => clearInterval(timer);
  }, [triageLoading]);

  useEffect(() => {
    if (incidentParam) {
      api
        .get<IncidentDetail>(`/incidents/${incidentParam}`)
        .then((res) => {
          setActiveIncident(res.data);
          setAgentTraces(res.data.agent_traces || []);
        })
        .catch((err) => {
          setErrorMsg(
            "Failed to load linked incident: " +
              (err.response?.data?.detail || err.message)
          );
        });
    }
  }, [incidentParam]);

  const handleLoadSample = (sample: (typeof SAMPLE_LOGS)[0]) => {
    setRawLog(sample.log);
    const matched = services.find((s) => s.name === sample.service);
    if (matched) {
      setSelectedServiceId(matched.id);
    }
  };

  const handleRunTriage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!rawLog.trim()) return;

    setErrorMsg(null);
    setTriageLoading(true);
    setResolveResult(null);
    setAgentTraces([]);

    try {
      let token = localStorage.getItem("traceline_token");
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.access_token) {
          token = data.session.access_token;
        }
      } catch {
        // Fallback to localStorage token
      }

      const baseUrl = api.defaults.baseURL || "http://localhost:8000/api/v1";
      const response = await fetch(`${baseUrl}/incidents/triage/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          raw_log: rawLog,
          service_id: selectedServiceId || undefined,
        }),
      });

      if (!response.ok || !response.body) {
        const errText = await response.text();
        let detail = errText;
        try {
          const parsed = JSON.parse(errText);
          if (parsed?.detail) detail = parsed.detail;
        } catch {
          // Keep raw text when response is not JSON
        }
        throw new Error(detail || `Request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let triageData: TriageResponse | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const rawEvent of events) {
          const line = rawEvent
            .split("\n")
            .find((l) => l.startsWith("data: "));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));
          if (payload.type === "trace" && payload.trace) {
            setAgentTraces((prev) => [...prev, payload.trace]);
          } else if (payload.type === "result" && payload.data) {
            triageData = payload.data as TriageResponse;
          } else if (payload.type === "error") {
            throw new Error(payload.detail || "Triage pipeline failed.");
          }
        }
      }

      if (!triageData) {
        throw new Error("Triage stream ended without a final result.");
      }

      const detailRes = await api.get<IncidentDetail>(
        `/incidents/${triageData.incident.id}`
      );
      setActiveIncident(detailRes.data);

      invalidateIncidents();
      await refreshTeamStats();
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err, "Triage execution failed. Check backend server logs.")
      );
    } finally {
      setTriageLoading(false);
    }
  };

  const handleCopyCommand = (cmd: string, index: number) => {
    navigator.clipboard.writeText(cmd);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handlePostEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeIncident || !eventNote.trim()) return;

    setEventSubmitting(true);
    try {
      const res = await api.post(`/incidents/${activeIncident.id}/events`, {
        note: eventNote.trim(),
      });
      setActiveIncident((prev) =>
        prev
          ? {
              ...prev,
              events: [...(prev.events || []), res.data],
            }
          : null
      );
      setEventNote("");
    } catch (err: any) {
      alert("Failed to post note: " + formatApiError(err));
    } finally {
      setEventSubmitting(false);
    }
  };

  const handleResolveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeIncident) return;

    setResolveError(null);
    setResolveLoading(true);
    try {
      const res = await api.post<ResolveResponse>(
        `/incidents/${activeIncident.id}/resolve`,
        {
          root_cause: rootCauseInput.trim(),
          resolution_steps: resolutionStepsInput.trim(),
        }
      );

      setResolveResult(res.data);
      setActiveIncident((prev) =>
        prev
          ? {
              ...prev,
              status: "RESOLVED",
              postmortem_md: res.data.postmortem_md,
              mttr_minutes: res.data.mttr_minutes,
              sla_breached: res.data.sla_breached,
            }
          : null
      );

      invalidateIncidents();
      await refreshTeamStats();
    } catch (err: any) {
      setResolveError(formatApiError(err, "Resolution failed."));
    } finally {
      setResolveLoading(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-6 flex-1">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Column (40%): Log Intake & Agent Execution Trace */}
        <div className="w-full lg:w-[40%] flex flex-col gap-6">
          {/* Log Intake Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight text-[#0F172A]">
                Log Intake
              </h2>
              <span className="text-[11px] font-mono text-[#64748B]">
                Runbook RAG
              </span>
            </div>

            <form onSubmit={handleRunTriage} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#475569] mb-1.5">
                  Target Service
                </label>
                <select
                  value={selectedServiceId}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] focus:outline-none focus:border-slate-900 focus:ring-0 transition-colors"
                >
                  <option value="">Auto-detect service from error log</option>
                  {services.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.name} ({svc.stack || "General"} - SLA {svc.sla_minutes}m)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#475569]">
                  Sample Alerts
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_LOGS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => handleLoadSample(s)}
                      className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[#F1F5F9] hover:bg-slate-200/70 border border-slate-200 text-[#0F172A] transition-colors"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#475569]">
                    Production Log / Stack Trace
                  </label>
                  <span className="text-[11px] font-mono text-[#64748B]">
                    raw_log
                  </span>
                </div>
                <textarea
                  required
                  rows={8}
                  placeholder="Paste raw error log, stack trace, or webhook alert..."
                  value={rawLog}
                  onChange={(e) => setRawLog(e.target.value)}
                  className="w-full p-3.5 rounded-lg bg-[#18181B] border border-[#27272A] text-xs text-[#F8FAFC] font-mono placeholder-slate-500 focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 leading-relaxed resize-y"
                />
              </div>

              <button
                type="submit"
                disabled={triageLoading || !rawLog.trim()}
                className="w-full py-2.5 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {triageLoading ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Running Agent Triage...</span>
                  </>
                ) : (
                  <>
                    <Play size={14} className="fill-current" />
                    <span>Run Agent Triage</span>
                  </>
                )}
              </button>
            </form>

            {errorMsg && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-red-700">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span>Triage Pipeline Error</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setErrorMsg(null)}
                    className="text-red-600 hover:text-red-800 text-[11px] font-medium"
                  >
                    Dismiss
                  </button>
                </div>
                <p className="font-mono text-[11px] leading-relaxed bg-white p-2.5 rounded border border-red-200 overflow-x-auto text-red-800">
                  {errorMsg}
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleRunTriage()}
                    className="px-2.5 py-1 rounded bg-white border border-red-200 hover:bg-red-100/50 text-red-700 font-medium text-[11px] flex items-center gap-1"
                  >
                    <RefreshCw size={11} />
                    <span>Retry</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Agent Execution Trace Card (Vertical Timeline) */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight text-[#0F172A]">
                Agent Execution Trace
              </h2>
              <span className="text-[11px] font-mono text-[#64748B]">
                {agentTraces.length} steps
              </span>
            </div>

            {agentTraces.length === 0 && !triageLoading ? (
              <div className="py-6 text-center text-xs text-[#64748B] border border-dashed border-slate-200 rounded-lg bg-[#F8FAFC]">
                Run triage to inspect agent tool calls and latency.
              </div>
            ) : (
              <div className="relative pl-5 space-y-4 before:absolute before:left-[6px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                {agentTraces.map((trace, idx) => (
                  <div
                    key={idx}
                    className="relative flex items-center justify-between gap-3 animate-trace-in"
                  >
                    <span className="absolute -left-5 w-3 h-3 rounded-full bg-emerald-50 border-2 border-emerald-600 flex items-center justify-center">
                      <span className="w-1 h-1 rounded-full bg-emerald-600" />
                    </span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-medium text-[#0F172A] shrink-0">
                        {trace.agent}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[#475569] font-mono text-xs truncate">
                        {trace.tool}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-[#64748B] shrink-0">
                      {trace.duration_ms}ms
                    </span>
                  </div>
                ))}

                {triageLoading && (
                  <div className="relative flex items-center justify-between gap-3 animate-trace-in">
                    <span className="absolute -left-5 w-3 h-3 rounded-full bg-blue-50 border border-blue-600 flex items-center justify-center">
                      <Loader2 size={8} className="text-blue-600 animate-spin" />
                    </span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-medium text-blue-700 shrink-0">
                        {agentTraces.length === 0
                          ? "TriageAgent"
                          : agentTraces.some((t) => t.agent === "ResearcherAgent")
                          ? "CommanderAgent"
                          : "ResearcherAgent"}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-mono text-[11px] truncate animate-pulse">
                        {agentTraces.length === 0
                          ? "analyzing_error_log..."
                          : agentTraces.some((t) => t.agent === "ResearcherAgent")
                          ? "synthesizing_mitigation..."
                          : "searching_runbooks..."}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-blue-600 shrink-0">
                      {(traceElapsedMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (60%): Incident Summary, Cited Mitigation & Timeline */}
        <div className="w-full lg:w-[60%] space-y-6">
          {!activeIncident ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 shadow-xs flex flex-col items-center justify-center text-center min-h-[420px]">
              <div className="w-11 h-11 rounded-full bg-slate-100 text-[#475569] flex items-center justify-center mb-4">
                <Activity size={20} strokeWidth={1.75} />
              </div>
              <p className="text-sm text-[#475569] max-w-md leading-relaxed mb-6">
                Paste a production error log on the left to run agent triage against your team&apos;s runbooks
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {SAMPLE_LOGS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => handleLoadSample(s)}
                    className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#F1F5F9] hover:bg-slate-200/70 border border-slate-200 text-[#0F172A] transition-colors"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {/* Incident Summary Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${getSeverityBadgeClass(
                          activeIncident.severity
                        )}`}
                      >
                        {activeIncident.severity}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-slate-100 text-[#475569] border border-slate-200">
                        {activeIncident.service_name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${
                          activeIncident.status === "RESOLVED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {activeIncident.status}
                      </span>
                    </div>
                    <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
                      {activeIncident.title}
                    </h1>
                  </div>

                  {activeIncident.status === "OPEN" && (
                    <button
                      type="button"
                      onClick={() => setShowResolveModal(true)}
                      className="px-3.5 py-2 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors shrink-0"
                    >
                      Resolve &amp; Generate Post-Mortem
                    </button>
                  )}
                </div>

                {/* Metadata */}
                <div className="flex flex-wrap items-center gap-5 text-xs text-[#64748B] pt-3 border-t border-slate-200">
                  <span>
                    Detected:{" "}
                    <span className="font-mono text-[#0F172A]">
                      {new Date(activeIncident.detected_at).toLocaleTimeString()}
                    </span>
                  </span>
                  {activeIncident.mttr_minutes !== null &&
                    activeIncident.mttr_minutes !== undefined && (
                      <span>
                        MTTR:{" "}
                        <span className="font-mono text-[#0F172A]">
                          {activeIncident.mttr_minutes}m
                        </span>
                      </span>
                    )}
                  {activeIncident.error_signature && (
                    <span className="truncate max-w-md">
                      Signature:{" "}
                      <span className="font-mono text-[#0F172A]">
                        {activeIncident.error_signature}
                      </span>
                    </span>
                  )}
                </div>

                {/* Root-cause / Summary Callout */}
                {activeIncident.mitigation_json?.summary && (
                  <div className="bg-slate-50 border-l-4 border-slate-900 px-4 py-3 rounded-r-md">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569] mb-1">
                      Triage Summary
                    </span>
                    <p className="text-xs text-[#0F172A] leading-relaxed">
                      {activeIncident.mitigation_json.summary}
                    </p>
                  </div>
                )}
              </div>

              {/* Zero-Hallucination Guardrail Banner */}
              {activeIncident.mitigation_json?.runbook_found === false && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-3">
                  <FileWarning size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <strong className="block font-semibold text-amber-900">
                      Zero-Hallucination Guardrail Active
                    </strong>
                    <p className="text-amber-800 leading-relaxed">
                      No runbooks met the 0.45 similarity threshold for this incident in your team repository. Remediation commands are withheld rather than invented. Upload matching runbooks in Knowledge Hub.
                    </p>
                  </div>
                </div>
              )}

              {/* Cited Mitigation Steps */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold tracking-tight text-[#0F172A] flex items-center gap-2">
                    <FileText size={15} className="text-[#475569]" />
                    <span>Mitigation Steps</span>
                  </h3>
                  <span className="text-xs font-mono text-[#64748B]">
                    {activeIncident.mitigation_json?.steps?.length ?? 0} steps
                  </span>
                </div>

                {!activeIncident.mitigation_json?.steps ||
                activeIncident.mitigation_json.steps.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#64748B]">
                    No automated remediation steps retrieved for this signature.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activeIncident.mitigation_json.steps.map((step, idx) => (
                      <div
                        key={step.step_number || idx}
                        className="p-4 rounded-lg border border-slate-200 bg-white space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="flex items-start gap-3">
                            <span className="w-5 h-5 rounded-full bg-[#18181B] text-white text-[11px] font-mono font-semibold flex items-center justify-center shrink-0 mt-0.5">
                              {step.step_number}
                            </span>
                            <span className="text-xs font-medium text-[#0F172A] leading-relaxed">
                              {step.action}
                            </span>
                          </div>

                          {step.citation && (
                            <span
                              title={`Similarity: ${(step.citation.similarity * 100).toFixed(1)}%`}
                              className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-blue-50 text-blue-700 border border-blue-200 shrink-0 self-start"
                            >
                              {step.citation.source_file} &gt; {step.citation.section_title}
                            </span>
                          )}
                        </div>

                        {step.command && (
                          <div className="relative">
                            <pre className="p-3.5 pr-20 rounded-lg bg-[#18181B] border border-[#27272A] text-xs font-mono text-[#F8FAFC] overflow-x-auto leading-relaxed">
                              <code>{step.command}</code>
                            </pre>
                            <button
                              type="button"
                              onClick={() => handleCopyCommand(step.command, idx)}
                              title="Copy command"
                              className="absolute right-2.5 top-2.5 px-2.5 py-1 rounded bg-[#27272A] hover:bg-zinc-700 border border-zinc-600 text-[11px] font-mono text-[#F8FAFC] transition-colors flex items-center gap-1.5"
                            >
                              {copiedIndex === idx ? (
                                <>
                                  <Check size={12} className="text-emerald-400" />
                                  <span className="text-emerald-400">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={12} />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Past Incident Precedents */}
              {activeIncident.mitigation_json?.past_incident_matches &&
                activeIncident.mitigation_json.past_incident_matches.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-3">
                    <h3 className="text-sm font-semibold tracking-tight text-[#0F172A] flex items-center gap-2">
                      <History size={15} className="text-[#475569]" />
                      <span>Past Incident Precedents</span>
                    </h3>
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                      {activeIncident.mitigation_json.past_incident_matches.map(
                        (past) => (
                          <div
                            key={past.incident_id}
                            className="p-3.5 text-xs space-y-1"
                          >
                            <strong className="text-[#0F172A] block font-semibold">
                              {past.title}
                            </strong>
                            <p className="text-[#475569] leading-relaxed">
                              {past.resolution_summary}
                            </p>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}

              {/* Published Post-Mortem */}
              {activeIncident.postmortem_md && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <span className="text-sm font-semibold tracking-tight text-[#0F172A] flex items-center gap-2">
                      <CheckCircle2 size={16} className="text-emerald-600" />
                      <span>Post-Mortem Report</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#64748B]">
                      <span>
                        MTTR:{" "}
                        <strong className="text-[#0F172A]">
                          {activeIncident.mttr_minutes}m
                        </strong>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          activeIncident.sla_breached
                            ? "bg-red-50 text-red-700 border-red-200"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {activeIncident.sla_breached ? "SLA BREACHED" : "SLA PASS"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadPostmortemMarkdown(
                            activeIncident.postmortem_md!,
                            activeIncident.id
                          )
                        }
                        className="px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-[11px] font-sans font-medium text-[#0F172A] inline-flex items-center gap-1"
                      >
                        <Download size={12} />
                        <span>.md</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadPostmortemPdf(activeIncident.postmortem_md!, {
                            incidentId: activeIncident.id,
                            title: activeIncident.title,
                            serviceName: activeIncident.service_name,
                            mttrMinutes: activeIncident.mttr_minutes,
                            slaBreached: activeIncident.sla_breached,
                          })
                        }
                        className="px-2.5 py-1 rounded-md bg-[#18181B] hover:bg-[#27272A] text-[11px] font-sans font-medium text-white inline-flex items-center gap-1"
                      >
                        <Download size={12} />
                        <span>.pdf</span>
                      </button>
                    </div>
                  </div>
                  <div className="prose prose-slate max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeIncident.postmortem_md}</ReactMarkdown>
                  </div>
                </div>
              )}

              {/* Timeline & Resolution Footer */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
                <h3 className="text-sm font-semibold tracking-tight text-[#0F172A] flex items-center gap-2">
                  <Clock size={15} className="text-[#475569]" />
                  <span>Incident Timeline</span>
                </h3>

                {(!activeIncident.events || activeIncident.events.length === 0) ? (
                  <p className="text-xs text-[#64748B]">
                    No timeline updates recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg max-h-[240px] overflow-y-auto">
                    {activeIncident.events.map((ev) => (
                      <div key={ev.id} className="p-3.5 text-xs space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B]">
                          <span>{ev.author_email}</span>
                          <span>{new Date(ev.created_at).toLocaleTimeString()}</span>
                        </div>
                        <p className="text-[#0F172A] leading-relaxed">{ev.note}</p>
                      </div>
                    ))}
                  </div>
                )}

                {activeIncident.status === "OPEN" && (
                  <form onSubmit={handlePostEvent} className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      required
                      placeholder="Add timeline update (e.g. terminated idle DB sessions)..."
                      value={eventNote}
                      onChange={(e) => setEventNote(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0"
                    />
                    <button
                      type="submit"
                      disabled={eventSubmitting || !eventNote.trim()}
                      className="px-3.5 py-2 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Send size={13} />
                      <span>Post</span>
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Resolve & Generate Post-Mortem Modal */}
      {showResolveModal && activeIncident && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px] z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold tracking-tight text-[#0F172A] flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600" />
                <span>Resolve Incident &amp; Generate Post-Mortem</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowResolveModal(false)}
                className="text-[#64748B] hover:text-[#0F172A]"
              >
                <X size={18} />
              </button>
            </div>

            {resolveResult ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  Incident resolved. Post-mortem generated and indexed into{" "}
                  <span className="font-mono font-semibold">
                    {resolveResult.indexed_chunks}
                  </span>{" "}
                  vector chunks.
                </div>
                <div className="flex items-center gap-4 text-xs font-mono text-[#64748B]">
                  <span>
                    MTTR:{" "}
                    <strong className="text-[#0F172A]">
                      {resolveResult.mttr_minutes}m
                    </strong>
                  </span>
                  <span>
                    SLA:{" "}
                    <strong
                      className={
                        resolveResult.sla_breached
                          ? "text-red-700"
                          : "text-emerald-700"
                      }
                    >
                      {resolveResult.sla_breached ? "Breached" : "Passed"}
                    </strong>
                  </span>
                </div>
                <div className="max-h-[260px] overflow-y-auto p-4 rounded-lg bg-[#F8FAFC] border border-slate-200 prose prose-slate">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{resolveResult.postmortem_md}</ReactMarkdown>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadPostmortemMarkdown(
                        resolveResult.postmortem_md,
                        resolveResult.incident_id
                      )
                    }
                    className="flex-1 py-2 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-[#0F172A] text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>Download .md</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadPostmortemPdf(resolveResult.postmortem_md, {
                        incidentId: resolveResult.incident_id,
                        title: activeIncident.title,
                        serviceName: activeIncident.service_name,
                        mttrMinutes: resolveResult.mttr_minutes,
                        slaBreached: resolveResult.sla_breached,
                      })
                    }
                    className="flex-1 py-2 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-[#0F172A] text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>Download .pdf</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowResolveModal(false)}
                    className="flex-1 py-2 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleResolveIncident} className="space-y-4">
                {resolveError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {resolveError}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
                    Confirmed Root Cause (5+ characters)
                  </label>
                  <textarea
                    required
                    minLength={5}
                    rows={3}
                    placeholder="e.g. Unindexed cron query saturated PostgreSQL connection pool..."
                    value={rootCauseInput}
                    onChange={(e) => setRootCauseInput(e.target.value)}
                    className="w-full p-3 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0 leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
                    Remediation Steps Executed (5+ characters)
                  </label>
                  <textarea
                    required
                    minLength={5}
                    rows={3}
                    placeholder="e.g. Terminated idle backend sessions, updated max_connections in PgBouncer."
                    value={resolutionStepsInput}
                    onChange={(e) => setResolutionStepsInput(e.target.value)}
                    className="w-full p-3 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0 leading-relaxed"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowResolveModal(false)}
                    className="px-4 py-2 rounded-md bg-white border border-slate-300 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      resolveLoading ||
                      rootCauseInput.trim().length < 5 ||
                      resolutionStepsInput.trim().length < 5
                    }
                    className="px-4 py-2 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {resolveLoading ? (
                      <>
                        <RefreshCw size={13} className="animate-spin" />
                        <span>Generating...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={13} />
                        <span>Resolve &amp; Index</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
