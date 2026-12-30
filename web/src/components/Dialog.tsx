import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "./ui";

interface DialogProps {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  subtitle?: React.ReactNode;
  drawer?: boolean;
  width?: string;
}

// The native dialog element keeps keyboard focus inside and closes with Escape
export const Dialog: React.FC<DialogProps> = ({ title, onClose, children, subtitle, drawer, width = "max-w-lg" }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`w-full ${width} bg-surface border-line p-0 text-ink backdrop:bg-black/40 ${
        drawer
          ? "!m-0 !ml-auto h-dvh max-h-none border-l shadow-xl"
          : "!m-auto max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-2rem)] border rounded-xl shadow-lg"
      }`}
    >
      <div className={`flex flex-col gap-5 p-4 sm:p-6 ${drawer ? "h-full" : ""}`}>
        <div className="flex items-start justify-between gap-3 ">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
              {title}
            </h2>
            {subtitle && <div className="text-ink-soft leading-relaxed mt-1 [overflow-wrap:anywhere]">{subtitle}</div>}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="w-9 h-9 -m-1.5 inline-flex items-center justify-center rounded-md text-ink-faint hover:text-ink hover:bg-sunken"
            >
              <X size={18} />
            </button>
          </div>
        </div>
        {children}
      </div>
    </dialog>
  );
};

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({ title, message, confirmLabel, danger = true, busy, error, onConfirm, onClose }) => (
  <Dialog title={title} onClose={onClose} width="max-w-md">
    <p className="text-ink-soft leading-relaxed [overflow-wrap:anywhere]">{message}</p>
    {error && <ErrorNote>{error}</ErrorNote>}
    <div className="flex justify-end gap-2">
      <Button look="quiet" onClick={onClose}>
        Cancel
      </Button>
      <Button look={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm}>
        {confirmLabel}
      </Button>
    </div>
  </Dialog>
);

export const ErrorNote: React.FC<{ children: React.ReactNode; onRetry?: () => void }> = ({ children, onRetry }) => (
  <div role="alert" className="px-4 py-3 rounded-lg bg-bad-soft border border-bad-line text-bad flex items-center justify-between gap-3 text-left">
    <span className="leading-relaxed [overflow-wrap:anywhere] min-w-0">{children}</span>
    {onRetry && (
      <Button small onClick={onRetry} className="shrink-0">
        Try again
      </Button>
    )}
  </div>
);
