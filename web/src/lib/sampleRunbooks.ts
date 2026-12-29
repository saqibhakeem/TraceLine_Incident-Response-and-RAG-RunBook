import { api } from "./api";
import { DocumentItem, Service } from "../types";
import postgres from "../samples/postgres-runbook.md?raw";
import redis from "../samples/redis-cache-runbook.md?raw";
import stripe from "../samples/stripe-webhook-runbook.md?raw";

const SAMPLES = [
  { service: "postgres-primary", stack: "PostgreSQL 16", sla: 15, file: "postgres-runbook.md", text: postgres },
  { service: "redis-cache", stack: "Redis 7", sla: 30, file: "redis-cache-runbook.md", text: redis },
  { service: "stripe-consumer", stack: "Webhook worker", sla: 30, file: "stripe-webhook-runbook.md", text: stripe },
];

/** Adds three services with runbooks. Skips what is already there, so it can be run again after an error. */
export async function loadSampleRunbooks(onProgress: (done: number, total: number) => void): Promise<void> {
  const [services, documents] = await Promise.all([api.get<Service[]>("/services"), api.get<DocumentItem[]>("/documents")]);
  for (const [i, sample] of SAMPLES.entries()) {
    onProgress(i, SAMPLES.length);
    const existing = services.data.find((s) => s.name === sample.service);
    const service =
      existing ?? (await api.post<Service>("/services", { name: sample.service, stack: sample.stack, sla_minutes: sample.sla, owner_email: "" })).data;
    if (documents.data.some((d) => d.file_name === sample.file)) continue;
    const form = new FormData();
    form.append("file", new File([sample.text], sample.file, { type: "text/markdown" }));
    form.append("doc_type", "runbook");
    form.append("service_id", service.id);
    await api.post("/documents/upload", form);
  }
  onProgress(SAMPLES.length, SAMPLES.length);
}
