import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useToast } from "../components/Toast";
import { apiBaseUrl, formatApiError, renewToken } from "../lib/api";
import { session } from "../lib/session";
import { AgentTrace, TriageResponse } from "../types";
import { useAuth } from "./AuthContext";
import { useWorkspaceData } from "./WorkspaceDataContext";

const SILENCE_MS = 90_000;
const DROPPED =
  "The connection dropped before the result arrived. The incident may still have been saved, so check Incidents before you run it again.";

interface TriageState {
  log: string;
  setLog: (log: string) => void;
  serviceId: string;
  setServiceId: (id: string) => void;
  startedAt: number | null;
  traces: AgentTrace[];
  error: string | null;
  run: () => Promise<void>;
}

const TriageContext = createContext<TriageState | null>(null);

async function openStream(body: string, signal: AbortSignal): Promise<Response> {
  const send = (token: string | null) =>
    fetch(`${apiBaseUrl}/incidents/triage/stream`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body,
    });
  const token = session.token();
  const response = await send(token);
  if (response.status !== 401) return response;
  const renewed = await renewToken(token);
  return renewed ? send(renewed) : response;
}

/** Keeps a running triage and the pasted log alive while the person looks at other pages. */
export const TriageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [log, setLog] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [traces, setTraces] = useState<AgentTrace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const path = useRef("");
  path.current = useLocation().pathname;
  const navigate = useNavigate();
  const toast = useToast();
  const { refreshTeamStats } = useAuth();
  const { refreshIncidents } = useWorkspaceData();

  useEffect(() => () => abort.current?.abort(), []);

  const run = useCallback(async () => {
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    setError(null);
    setTraces([]);
    setStartedAt(Date.now());

    // The server sends a sign of life every 15 seconds, so a long silence means the connection is gone
    let silence = setTimeout(() => controller.abort(), SILENCE_MS);
    let streaming = false;
    try {
      const response = await openStream(JSON.stringify({ raw_log: log, service_id: serviceId || undefined }), controller.signal);
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => null);
        throw { response: { status: response.status, data } };
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let result: TriageResponse | null = null;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        streaming = true;
        clearTimeout(silence);
        silence = setTimeout(() => controller.abort(), SILENCE_MS);
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const event of events) {
          const line = event.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));
          if (payload.type === "trace") setTraces((prev) => [...prev, payload.trace]);
          else if (payload.type === "result") result = payload.data;
          else if (payload.type === "error") throw new Error(payload.detail || "Triage failed. Try again.");
        }
      }
      if (!result) throw new Error(DROPPED);

      setLog("");
      setServiceId("");
      refreshIncidents("ALL", true);
      refreshTeamStats();
      const to = `/incidents/${result.incident.id}`;
      if (path.current === "/war-room") navigate(to);
      else toast("Your triage is ready", { to, label: "Open" });
    } catch (err: any) {
      if (abort.current !== controller) return;
      const lost = err?.name === "AbortError" || err instanceof TypeError;
      if (streaming) refreshIncidents("ALL", true);
      setError(
        lost
          ? streaming
            ? DROPPED
            : "Could not reach the server. Check your connection and try again."
          : formatApiError(err, "Triage failed. Try again.")
      );
    } finally {
      clearTimeout(silence);
      if (abort.current === controller) setStartedAt(null);
    }
  }, [log, serviceId, navigate, toast, refreshIncidents, refreshTeamStats]);

  return (
    <TriageContext.Provider value={{ log, setLog, serviceId, setServiceId, startedAt, traces, error, run }}>{children}</TriageContext.Provider>
  );
};

export const useTriage = () => {
  const context = useContext(TriageContext);
  if (!context) throw new Error("useTriage must be used within a TriageProvider");
  return context;
};
