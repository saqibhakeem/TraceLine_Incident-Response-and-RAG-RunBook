import React from "react";
import { Check, FileText } from "lucide-react";
import { Citation, MitigationStep } from "../types";
import { Button, Command } from "./ui";

// Words that change a system. Used only to add a warning, never to call a command safe.
const CHANGES = /\b(drop|truncate|delete|update|alter|flush\w*|terminate|pg_terminate_backend|cancel|kill|restart|reload|stop|rm|del|purge|shutdown|failover|takeover|scale|rollout|replay|resend|config set)\b|\s-R\b/i;

interface StepListProps {
  steps: MitigationStep[];
  onSource?: (citation: Citation) => void;
  doneBy?: Map<number, string>;
  onDone?: (step: MitigationStep) => void;
  savingStep?: number | null;
}

export const StepList: React.FC<StepListProps> = ({ steps, onSource, doneBy, onDone, savingStep }) => (
  <ol className="space-y-8">
    {steps.map((step) => {
      const done = doneBy?.get(step.step_number);
      const source = step.citation && (
        <>
          <FileText size={14} aria-hidden className="shrink-0" />
          <span className="[overflow-wrap:anywhere] text-left">
            {step.citation.source_file}, {step.citation.section_title}
          </span>
        </>
      );
      return (
        <li key={step.step_number} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
          <span
            className={`w-8 h-8 rounded-full text-[13px] font-semibold flex items-center justify-center ${
              done ? "bg-good-solid text-white" : "border border-line-strong text-ink"
            }`}
          >
            {done ? <Check size={16} aria-label="Done" /> : step.step_number}
          </span>
          <div className="min-w-0 space-y-3">
            <p className={`text-[15px] leading-relaxed pt-1 ${done ? "text-ink-soft" : ""}`}>{step.action}</p>
            {step.command && (
              <Command note={CHANGES.test(step.command) ? "Changes the live system. Read it before you run it." : undefined}>{step.command}</Command>
            )}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px]">
              {source &&
                (onSource ? (
                  <button type="button" onClick={() => onSource(step.citation!)} className="inline-flex items-center gap-1.5 py-1 text-link hover:underline">
                    {source}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-ink-soft">{source}</span>
                ))}
              {done ? (
                <span className="text-ink-faint">Done by {done}</span>
              ) : (
                onDone && (
                  <Button small busy={savingStep === step.step_number} onClick={() => onDone(step)}>
                    Mark as done
                  </Button>
                )
              )}
            </div>
          </div>
        </li>
      );
    })}
  </ol>
);

export const NoRunbook: React.FC<{ children: React.ReactNode; action?: React.ReactNode }> = ({ children, action }) => (
  <div className="rounded-xl bg-warn-soft border border-warn-line p-5 space-y-2">
    <h3 className="text-base font-semibold text-warn">No runbook covers this</h3>
    <div className="text-ink-soft leading-relaxed max-w-prose">{children}</div>
    {action && <div className="pt-2">{action}</div>}
  </div>
);
