import React, { useState } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { Link } from "react-router-dom";

const LOOKS = {
  primary: "bg-action text-action-ink hover:bg-action-hover",
  secondary: "bg-surface border border-line-strong text-ink hover:bg-sunken",
  quiet: "text-ink-soft hover:text-ink hover:bg-sunken",
  danger: "bg-bad-solid text-white hover:opacity-90",
};

interface LookProps {
  look?: keyof typeof LOOKS;
  small?: boolean;
}

const buttonClass = ({ look = "secondary", small }: LookProps, extra = "") =>
  `inline-flex items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:pointer-events-none ${
    small ? "h-9 px-3 text-[13px]" : "h-10 px-4 text-sm"
  } ${LOOKS[look]} ${extra}`;

type ButtonProps = LookProps & { busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>;

export const Button: React.FC<ButtonProps> = ({ look, small, busy, className, children, disabled, type = "button", ...rest }) => (
  <button type={type} disabled={disabled || busy} aria-busy={busy} className={buttonClass({ look, small }, className)} {...rest}>
    {busy && <Loader2 size={15} className="animate-spin" aria-hidden />}
    {children}
  </button>
);

export const ButtonLink: React.FC<LookProps & React.ComponentProps<typeof Link>> = ({ look, small, className, ...rest }) => (
  <Link className={buttonClass({ look, small }, className)} {...rest} />
);

const SEVERITY: Record<string, string> = {
  "SEV-1": "bg-bad-solid text-white",
  "SEV-2": "bg-bad-soft text-bad border border-bad-line",
  "SEV-3": "bg-warn-soft text-warn border border-warn-line",
};

export const Severity: React.FC<{ value: string }> = ({ value }) => (
  <span className={`inline-flex items-center h-6 px-2 rounded text-xs font-semibold shrink-0 ${SEVERITY[value] ?? "bg-sunken text-ink-soft border border-line"}`}>
    {value}
  </span>
);

export const CopyButton: React.FC<{ text: string; label?: string; className?: string }> = ({ text, label = "Copy", className = "" }) => {
  const [state, setState] = useState<"" | "copied" | "blocked">("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("blocked");
    }
    setTimeout(() => setState(""), 2000);
  };
  return (
    <button
      type="button"
      onClick={copy}
      className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded text-[13px] font-medium transition-colors ${className}`}
    >
      {state === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "blocked" ? "Select and copy by hand" : label}</span>
    </button>
  );
};

export const Command: React.FC<{ children: string; note?: React.ReactNode }> = ({ children, note }) => (
  <div className={`rounded-lg bg-term border border-term-line text-term-ink overflow-hidden ${note ? "" : "flex items-start"}`}>
    <pre className="flex-1 min-w-0 px-4 py-3.5 text-[13px] font-mono leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
      <code>{children}</code>
    </pre>
    {note ? (
      <div className="flex items-center justify-between gap-3 pl-4 pr-1.5 py-1.5 border-t border-term-line text-[13px] text-term-faint">
        <span>{note}</span>
        <CopyButton text={children} className="text-term-ink hover:bg-term-line shrink-0" />
      </div>
    ) : (
      <CopyButton text={children} className="m-1.5 text-term-ink hover:bg-term-line shrink-0" />
    )}
  </div>
);

export const Skeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div role="status" aria-label="Loading" className="divide-y divide-line animate-pulse">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="py-5 flex items-center gap-4">
        <div className="h-6 w-14 rounded bg-sunken" />
        <div className="h-4 flex-1 max-w-sm rounded bg-sunken" />
        <div className="h-4 w-20 rounded bg-sunken ml-auto" />
      </div>
    ))}
  </div>
);

export const Empty: React.FC<{ title: string; children?: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <div className="py-14 px-4 flex flex-col items-center text-center gap-2">
    <h2 className="text-base font-semibold">{title}</h2>
    {children && <p className="text-ink-soft max-w-md leading-relaxed">{children}</p>}
    {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
  </div>
);

interface TabsProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (value: T) => void;
}

export function Tabs<T extends string>({ label, value, options, onChange }: TabsProps<T>) {
  return (
    <div role="group" aria-label={label} className="inline-flex p-1 rounded-lg bg-sunken">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`h-8 px-3 rounded-md text-[13px] font-medium transition-colors flex-1 whitespace-nowrap ${
            option.value === value ? "bg-surface text-ink shadow-sm" : "text-ink-soft hover:text-ink"
          }`}
        >
          {option.label}
          {option.count !== undefined && <span className="ml-1.5 text-ink-faint">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const Field: React.FC<{ label: string; hint?: React.ReactNode; htmlFor: string; children: React.ReactNode }> = ({ label, hint, htmlFor, children }) => (
  <div>
    <label htmlFor={htmlFor} className="block text-[13px] font-medium mb-1.5">
      {label}
    </label>
    {children}
    {hint && <p className="text-[13px] text-ink-faint mt-1.5 leading-relaxed">{hint}</p>}
  </div>
);
