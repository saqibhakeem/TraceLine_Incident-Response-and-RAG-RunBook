import data from "../data/quality.json";
import type { AgentTrace, MitigationStep } from "../types";

export interface Score {
  label: string;
  passed: number;
  total: number;
}

export interface Problem {
  id: string;
  log: string;
  refusal_expected: boolean;
  extra_commands: string[];
  missing_main_fix: boolean;
}

export interface QualityRun {
  date: string;
  time: string;
  threshold: number;
  cases: number;
  failed: number;
  models: string[];
  median_seconds: number;
  tokens: number;
  scores: Score[];
  counts: { label: string; value: number }[];
  problems: Problem[];
}

export interface DemoIncident {
  id: string;
  log: string;
  severity: string;
  seconds: number;
  title: string | null;
  service: string | null;
  hypothesis: string | null;
  queries: string[];
  traces: AgentTrace[];
  plan: { runbook_found: boolean; summary: string; steps: MitigationStep[] };
}

const quality = data as unknown as { runs: QualityRun[]; demo: DemoIncident[] };

export const runs = quality.runs;
export const latestRun = runs[runs.length - 1];
export const demoIncidents = quality.demo;

export const demoNames: Record<string, string> = {
  "pg-idle-tx": "Postgres connections stuck",
  "redis-temp-queue": "Redis queue growing",
  "stripe-signature": "Stripe webhooks rejected",
  "kafka-rebalance": "Kafka, no runbook",
  "memcached-evictions": "Memcached, only a Redis runbook",
};

export const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
