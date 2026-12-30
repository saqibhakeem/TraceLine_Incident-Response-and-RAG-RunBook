import React from "react";

export const Logo: React.FC = () => (
  <span className="flex items-center gap-2.5 font-semibold tracking-tight text-[15px]">
    <svg viewBox="0 0 32 32" className="w-7 h-7" aria-hidden>
      <rect width="32" height="32" rx="7" className="fill-action" />
      <path d="M9 10l6 6-6 6M17 22h6" fill="none" className="stroke-action-ink" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    TraceLine
  </span>
);
