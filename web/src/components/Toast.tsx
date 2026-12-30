import React, { createContext, useCallback, useContext, useState } from "react";
import { Check, X } from "lucide-react";
import { Link } from "react-router-dom";

interface Toast {
  id: number;
  text: string;
  link?: { to: string; label: string };
}

const ToastContext = createContext<(text: string, link?: Toast["link"]) => void>(() => {});

let nextId = 0;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const close = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const show = useCallback(
    (text: string, link?: Toast["link"]) => {
      const id = nextId++;
      setToasts((all) => [...all.slice(-2), { id, text, link }]);
      setTimeout(() => close(id), link ? 8000 : 4000);
    },
    [close]
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div role="status" className="fixed z-[60] bottom-4 inset-x-4 sm:left-auto sm:right-6 sm:bottom-6 flex flex-col items-end gap-2 pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto w-full sm:w-auto sm:max-w-sm flex items-center gap-3 rounded-lg bg-action text-action-ink pl-4 pr-1.5 py-1.5 shadow-lg"
          >
            <Check size={16} aria-hidden className="shrink-0" />
            <span className="flex-1 py-1.5 leading-snug">{toast.text}</span>
            {toast.link && (
              <Link to={toast.link.to} onClick={() => close(toast.id)} className="font-semibold underline underline-offset-2 whitespace-nowrap">
                {toast.link.label}
              </Link>
            )}
            <button type="button" aria-label="Dismiss" onClick={() => close(toast.id)} className="w-9 h-9 inline-flex items-center justify-center rounded opacity-70 hover:opacity-100">
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);
