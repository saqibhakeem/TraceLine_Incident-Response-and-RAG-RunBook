import React, { useCallback, useEffect } from "react";
import { Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ErrorNote } from "../components/Dialog";
import { SlaNote, slaMinutes } from "../components/SlaClock";
import { Button, ButtonLink, Empty, Severity, Skeleton, Tabs } from "../components/ui";
import { useWorkspaceData } from "../context/WorkspaceDataContext";
import { fullTime, minutesSpan, timeAgo, usePolling, useTitle } from "../lib/time";
import { IncidentSummary } from "../types";

type Status = "all" | "open" | "resolved";

function facts(incidents: IncidentSummary[]) {
  const fixed = incidents.map((i) => i.mttr_minutes).filter((m): m is number => m != null).sort((a, b) => a - b);
  const measured = incidents.filter((i) => i.sla_breached != null);
  return [
    { label: "open now", value: String(incidents.filter((i) => i.status === "OPEN").length) },
    fixed.length > 0 && { label: "typical time to fix", value: minutesSpan(fixed[Math.floor(fixed.length / 2)]) },
    measured.length > 0 && {
      label: "fixed within target",
      value: `${measured.filter((i) => !i.sla_breached).length} of ${measured.length}`,
    },
  ].filter((f): f is { label: string; value: string } => Boolean(f));
}

export const IncidentsArchive: React.FC = () => {
  const { getIncidents, hasLoadedIncidents, incidentsError, refreshIncidents, services, refreshKnowledge } = useWorkspaceData();
  const [params, setParams] = useSearchParams();
  useTitle("Incidents");

  const refresh = useCallback(() => void refreshIncidents("ALL", true), [refreshIncidents]);
  useEffect(() => {
    refresh();
    refreshKnowledge();
  }, [refresh, refreshKnowledge]);
  usePolling(refresh, 30_000);

  const all = getIncidents("ALL");
  const loaded = hasLoadedIncidents("ALL");
  const status = (params.get("status") as Status) || "all";
  const query = params.get("q") ?? "";
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = all.filter((i) => words.every((w) => `${i.title} ${i.service_name} ${i.severity}`.toLowerCase().includes(w)));
  const shown = matching.filter((i) => status === "all" || i.status.toLowerCase() === status);

  const update = (key: string, value: string) =>
    setParams(
      (prev) => {
        if (value) prev.set(key, value);
        else prev.delete(key);
        return prev;
      },
      { replace: true }
    );

  return (
    <div className="page">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <h1 className="page-title">Incidents</h1>
        <ButtonLink look="primary" to="/war-room">
          New incident
        </ButtonLink>
      </div>

      {incidentsError && (
        <div className="mb-6">
          <ErrorNote onRetry={refresh}>{incidentsError}</ErrorNote>
        </div>
      )}

      {!loaded ? (
        !incidentsError && <Skeleton rows={6} />
      ) : all.length === 0 ? (
        <Empty
          title="No incidents yet"
          action={
            <ButtonLink look="primary" to="/war-room">
              Paste an error log
            </ButtonLink>
          }
        >
          When something breaks, paste the error in the War Room. The incident, its steps and its post-mortem are kept here.
        </Empty>
      ) : (
        <>
          <dl className="flex flex-wrap gap-x-10 gap-y-4 mb-8">
            {facts(all).map((fact) => (
              <div key={fact.label} className="flex flex-col-reverse">
                <dt className="text-ink-soft">{fact.label}</dt>
                <dd className="first-letter:uppercase text-2xl font-semibold tracking-tight">{fact.value}</dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-2">
            <Tabs<Status>
              label="Status"
              value={status}
              onChange={(value) => update("status", value === "all" ? "" : value)}
              options={[
                { value: "all", label: "All", count: matching.length },
                { value: "open", label: "Open", count: matching.filter((i) => i.status === "OPEN").length },
                { value: "resolved", label: "Resolved", count: matching.filter((i) => i.status === "RESOLVED").length },
              ]}
            />
            <div className="relative sm:ml-auto sm:w-72">
              <Search size={15} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
              <input type="search" aria-label="Search incidents" placeholder="Search title or service" value={query} onChange={(e) => update("q", e.target.value)} className="field !pl-9" />
            </div>
          </div>

          {shown.length === 0 ? (
            <Empty title="Nothing matches" action={<Button onClick={() => setParams({}, { replace: true })}>Show all incidents</Button>}>
              Try another word.
            </Empty>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((incident) => (
                <li key={incident.id}>
                  <Link
                    to={`/incidents/${incident.id}`}
                    className="grid grid-cols-[auto_minmax(0,1fr)] md:grid-cols-[auto_minmax(0,1fr)_13rem_6rem] items-center gap-x-4 gap-y-1 py-4 -mx-3 px-3 rounded-md hover:bg-sunken"
                  >
                    <Severity value={incident.severity} />
                    <span className="min-w-0">
                      <span className="font-medium text-[15px] line-clamp-2">{incident.title}</span>
                      <span className="block text-[13px] text-ink-faint">{incident.service_name}</span>
                    </span>
                    <span className="col-start-2 md:col-start-3 text-[13px]">
                      <SlaNote incident={incident} target={slaMinutes(incident, services)} />
                    </span>
                    <time dateTime={incident.detected_at} title={fullTime(incident.detected_at)} className="hidden md:block text-[13px] text-ink-faint text-right">
                      {timeAgo(incident.detected_at)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};
