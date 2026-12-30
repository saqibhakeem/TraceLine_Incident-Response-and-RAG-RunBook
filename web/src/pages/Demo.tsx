import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PublicLayout } from "../components/PublicLayout";
import { NoRunbook, StepList } from "../components/StepList";
import { Severity } from "../components/ui";
import { demoIncidents, demoNames, latestRun, longDate } from "../lib/quality";
import { useTitle } from "../lib/time";

export const Demo: React.FC = () => {
  const [selected, setSelected] = useState(demoIncidents[0]);
  const { plan } = selected;
  const answer = useRef<HTMLDivElement>(null);
  useTitle("Demo");

  return (
    <PublicLayout>
      <div className="max-w-2xl mb-8">
        <h1 className="page-title">Pick an incident and see the plan</h1>
        <p className="text-[15px] text-ink-soft leading-relaxed mt-2">
          TraceLine reads the error, searches the team&apos;s runbooks and returns steps with their source. When no runbook fits, it
          says so. These are recorded answers from the test run on {longDate(latestRun.date)}, shown as they were given.
        </p>
      </div>

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[17rem_minmax(0,1fr)] items-start">
        <div role="group" aria-label="Incidents" className="grid sm:grid-cols-2 lg:grid-cols-1 gap-1.5 lg:sticky lg:top-20">
          {demoIncidents.map((incident) => {
            const active = incident.id === selected.id;
            return (
              <button
                key={incident.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelected(incident);
                  // On a phone the answer sits below the list
                  if (window.innerWidth < 1024) answer.current?.scrollIntoView({ behavior: "smooth" });
                }}
                className={`px-4 py-3 rounded-lg text-left transition-colors ${active ? "bg-action text-action-ink" : "hover:bg-sunken"}`}
              >
                <span className="block font-medium">{demoNames[incident.id] ?? incident.id}</span>
                <span className={`block text-[13px] ${active ? "opacity-75" : "text-ink-faint"}`}>
                  {incident.plan.runbook_found ? `${incident.plan.steps.length} ${incident.plan.steps.length === 1 ? "step" : "steps"} in ${incident.seconds}s` : "No matching runbook"}
                </span>
              </button>
            );
          })}
        </div>

        <div ref={answer} className="min-w-0 space-y-8 scroll-mt-32" aria-live="polite">
          <section>
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <h2 className="text-lg font-semibold tracking-tight">{selected.title ?? demoNames[selected.id]}</h2>
              <Severity value={selected.severity} />
            </div>
            <pre className="p-4 rounded-lg bg-term text-term-ink text-[13px] font-mono leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
              {selected.log}
            </pre>
          </section>

          {plan.runbook_found ? (
            <>
              <section>
                <h2 className="section-title !mb-2">{selected.hypothesis ? "What is probably wrong" : "The plan"}</h2>
                <p className="text-[15px] leading-relaxed text-ink-soft max-w-prose">{selected.hypothesis ?? plan.summary}</p>
              </section>
              <section>
                <h2 className="section-title">What to do</h2>
                <StepList steps={plan.steps} />
              </section>
            </>
          ) : (
            <NoRunbook>
              <p>{plan.summary}</p>
            </NoRunbook>
          )}

          <details className="border-y border-line">
            <summary className="py-3 font-medium cursor-pointer">What it searched for</summary>
            <ul className="pb-4 space-y-1.5 text-ink-soft list-disc pl-5">
              {selected.queries.map((query) => (
                <li key={query}>{query}</li>
              ))}
            </ul>
          </details>

          <p className="text-ink-soft">
            It does not get everything right.{" "}
            <Link to="/quality" className="text-link hover:underline">
              See the test results and the mistakes
            </Link>
          </p>
        </div>
      </div>
    </PublicLayout>
  );
};

export default Demo;
