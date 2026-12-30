import { useEffect, useState } from "react";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** 45s, 6m 12s, 3h 05m, 2d 4h */
export function span(ms: number): string {
  const t = Math.max(0, ms);
  if (t < MINUTE) return `${Math.floor(t / 1000)}s`;
  if (t < HOUR) return `${Math.floor(t / MINUTE)}m ${String(Math.floor((t % MINUTE) / 1000)).padStart(2, "0")}s`;
  if (t < DAY) return `${Math.floor(t / HOUR)}h ${String(Math.floor((t % HOUR) / MINUTE)).padStart(2, "0")}m`;
  return `${Math.floor(t / DAY)}d ${Math.floor((t % DAY) / HOUR)}h`;
}

export const minutesSpan = (minutes: number) => (minutes < 1 ? "under 1m" : span(Math.round(minutes) * MINUTE).replace(/ 00[sm]$/, ""));

export function timeAgo(iso: string, now = Date.now()): string {
  const t = now - Date.parse(iso);
  if (Number.isNaN(t)) return "";
  if (t < MINUTE) return "just now";
  if (t < HOUR) return `${Math.floor(t / MINUTE)}m ago`;
  if (t < DAY) return `${Math.floor(t / HOUR)}h ago`;
  if (t < 7 * DAY) return `${Math.floor(t / DAY)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export const fullTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function useNow(every: number, active = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every, active]);
  return now;
}

export function useTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} | TraceLine`;
  }, [title]);
}

/** Runs `task` now and then again on a timer, but only while the tab is in view. */
export function usePolling(task: () => void, every: number, active = true): void {
  useEffect(() => {
    if (!active) return;
    const run = () => {
      if (document.visibilityState === "visible") task();
    };
    const timer = setInterval(run, every);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [task, every, active]);
}
