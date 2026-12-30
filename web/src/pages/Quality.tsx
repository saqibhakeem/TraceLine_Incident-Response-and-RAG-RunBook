import React from "react";
import { PublicLayout } from "../components/PublicLayout";
import { useTitle } from "../lib/time";
import { latestRun, longDate, runs } from "../lib/quality";
import type { Problem } from "../lib/quality";

const CARD = "bg-surface border border-line rounded-xl p-5 sm:p-6";
const CELL = "py-3 pl-6 text-right whitespace-nowrap";

const shownRuns = runs.slice(-3);
const scoreLabels = latestRun.scores.map((s) => s.label);
const countLabels = latestRun.counts.map((c) => c.label);

function explain(problem: Problem): string {
  if (problem.refusal_expected) return "No runbook covers this, so it should have suggested nothing.";
  if (problem.missing_main_fix && problem.extra_commands.length)
    return "It left out the main fix and added commands that do not fit this incident.";
  if (problem.missing_main_fix) return "It left out the main fix from the runbook.";
  if (problem.extra_commands.length) return "It gave the main fix, but added commands that do not fit this incident.";
  return "It did not use the right runbook section.";
}

export const Quality: React.FC = () => {
  useTitle("Test results");
  return (
  <PublicLayout>
    <div className="max-w-2xl mb-8">
      <h1 className="page-title">How often TraceLine gets it right</h1>
      <p className="text-[15px] text-ink-soft leading-relaxed mt-2">
        Test incidents run through the real models, with the right answers set in advance and scored by fixed rules. The latest
        run was on {longDate(latestRun.date)} and finished {latestRun.cases} incidents
        {latestRun.failed > 0 && `. Another ${latestRun.failed} failed and are not counted in the scores`}.
      </p>
    </div>

    <section className={`${CARD} overflow-x-auto`}>
      <table className="w-full text-sm">
        <caption className="sr-only">Scores for each test run</caption>
        <thead>
          <tr className="text-xs text-ink-faint border-b border-line">
            <th scope="col" className="pb-3 text-left font-medium">What was tested</th>
            {shownRuns.map((run, i) => (
              <th key={i} scope="col" className="pb-3 pl-6 text-right font-medium whitespace-nowrap">
                {longDate(run.date)}
                {shownRuns.filter((other) => other.date === run.date).length > 1 && <span className="block font-normal">{run.time}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {scoreLabels.map((label) => (
            <tr key={label}>
              <th scope="row" className="py-3 text-left font-medium">{label}</th>
              {shownRuns.map((run, i) => {
                const score = run.scores.find((s) => s.label === label);
                return (
                  <td key={i} className={CELL}>
                    {score ? `${score.passed} of ${score.total}` : "not tested"}
                  </td>
                );
              })}
            </tr>
          ))}
          {countLabels.map((label) => (
            <tr key={label}>
              <th scope="row" className="py-3 text-left font-medium">
                {label} <span className="font-normal text-ink-faint">(0 is best)</span>
              </th>
              {shownRuns.map((run, i) => (
                <td key={i} className={CELL}>{run.counts.find((c) => c.label === label)?.value ?? "not tested"}</td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row" className="py-3 text-left font-medium">Typical time for one incident</th>
            {shownRuns.map((run, i) => (
              <td key={i} className={CELL}>{run.median_seconds}s</td>
            ))}
          </tr>
          <tr>
            <th scope="row" className="py-3 text-left font-medium">Tokens for one incident</th>
            {shownRuns.map((run, i) => (
              <td key={i} className={CELL}>{run.tokens.toLocaleString("en-US")}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </section>

    {latestRun.problems.length > 0 && (
      <section className="mt-10">
        <h2 className="text-lg font-semibold tracking-tight">What it got wrong</h2>
        <ul className="mt-4 grid gap-4 lg:grid-cols-2">
          {latestRun.problems.map((problem) => (
            <li key={problem.id} className={`${CARD} space-y-3 min-w-0`}>
              <p className="text-sm font-medium leading-relaxed">{explain(problem)}</p>
              <p className="text-[13px] font-mono text-ink-soft leading-relaxed break-words line-clamp-3">{problem.log}</p>
              {problem.extra_commands.map((command) => (
                <pre
                  key={command}
                  className="p-3.5 rounded-lg bg-term text-[13px] font-mono text-term-ink whitespace-pre-wrap break-words leading-relaxed"
                >
                  <code>{command}</code>
                </pre>
              ))}
            </li>
          ))}
        </ul>
      </section>
    )}

    <section className="mt-10 max-w-2xl text-sm text-ink-soft leading-relaxed space-y-3">
      <h2 className="text-lg font-semibold tracking-tight text-ink">How it is tested</h2>
      <p>
        Every incident has an expected runbook section, a main fix and a list of commands that belong to it. Code compares
        the plan with that list, so no second AI judges the answers.
      </p>
      <p>
        Before a plan is shown, each command must appear in full in a retrieved runbook. Steps that fail this check are
        removed. The check cannot tell whether a real command suits the problem, which is why that is measured separately.
      </p>
      <p>
        The set is small and uses three sample runbooks, so results on other runbooks will differ. Models used:{" "}
        <span className="font-mono text-xs">{latestRun.models.join(", ")}</span>. Similarity cut-off: {latestRun.threshold.toFixed(2)}.
      </p>
    </section>
  </PublicLayout>
  );
};

export default Quality;
