import React from "react";
import { minutesSpan, span, useNow } from "../lib/time";
import { IncidentSummary, Service } from "../types";

const DEFAULT_SLA = 30;

export function slaMinutes(incident: IncidentSummary & { service_id?: string | null }, services: Service[]): number {
  const service = services.find((s) => (incident.service_id ? s.id === incident.service_id : s.name === incident.service_name));
  return service?.sla_minutes ?? DEFAULT_SLA;
}

function tone(used: number) {
  if (used >= 1) return { bar: "bg-bad-solid", text: "text-bad" };
  if (used >= 0.7) return { bar: "bg-warn-solid", text: "text-warn" };
  return { bar: "bg-good-solid", text: "text-ink" };
}

/** Time since detection against the service target. This is the number that matters during an outage. */
export const SlaClock: React.FC<{ incident: IncidentSummary; target: number }> = ({ incident, target }) => {
  const open = incident.status === "OPEN";
  const now = useNow(1000, open);
  const elapsed = open ? now - Date.parse(incident.detected_at) : (incident.mttr_minutes ?? 0) * 60_000;
  const limit = target * 60_000;
  const used = elapsed / limit;
  const look = tone(open ? used : incident.sla_breached ? 1 : 0);

  return (
    <div className="rounded-xl bg-surface border border-line p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <p className="flex items-baseline gap-2.5">
          <span className={`inline-block first-letter:uppercase text-3xl sm:text-4xl font-semibold tracking-tight ${look.text}`}>
            {open ? span(elapsed) : minutesSpan(incident.mttr_minutes ?? 0)}
          </span>
          <span className="text-ink-soft">{open ? "since it started" : "to resolve"}</span>
        </p>
        <p className={`font-medium ${used >= 1 || incident.sla_breached ? "text-bad" : "text-ink-soft"}`}>
          {open
            ? used < 1
              ? `${span(limit - elapsed)} left to meet the target`
              : `Past the target by ${span(elapsed - limit)}`
            : incident.sla_breached
              ? "Target missed"
              : "Target met"}
        </p>
      </div>
      <div className="mt-3.5 h-2 rounded-full bg-sunken overflow-hidden" aria-hidden>
        <div className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${look.bar}`} style={{ width: `${Math.min(100, Math.max(1, used * 100))}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-ink-faint text-right">Target {minutesSpan(target)}</p>
    </div>
  );
};

/** One-line version for lists. */
export const SlaNote: React.FC<{ incident: IncidentSummary; target: number }> = ({ incident, target }) => {
  const open = incident.status === "OPEN";
  const now = useNow(1000, open);
  if (!open) {
    return (
      <span className={incident.sla_breached ? "text-bad" : "text-ink-faint"}>
        {incident.mttr_minutes == null ? "Resolved" : `Fixed in ${minutesSpan(incident.mttr_minutes)}`}
        {incident.sla_breached && ", target missed"}
      </span>
    );
  }
  const left = target * 60_000 - (now - Date.parse(incident.detected_at));
  return <span className={`font-medium ${left <= 0 ? "text-bad" : left < target * 18_000 ? "text-warn" : "text-ink-soft"}`}>{left > 0 ? `${span(left)} left` : `${span(-left)} over target`}</span>;
};
