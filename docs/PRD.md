# Product Requirements Document (PRD) - TraceLine

## 1. Problem Statement
During production outages, software engineers lose critical minutes searching scattered Markdown runbooks, PDF architecture guides, and old incident threads to find diagnostic and rollback commands. After an outage is resolved, writing a blameless post-mortem report is manual and often skipped, causing teams to lose institutional knowledge.

**One-Line Pitch:** TraceLine is a multi-tenant incident response SaaS for software engineering teams where autonomous AI agents triage live error logs against the team's private runbooks, retrieve cited mitigation commands, and automatically generate and index post-mortem reports.

## 2. Target Users & Personas
- **Primary User (On-Call Engineer / SRE):** Needs immediate root-cause triage, exact CLI/SQL rollback commands verified against their team's runbooks, and one-click post-mortem documentation.
- **Secondary User (Engineering Lead / Admin):** Registers services, sets SLA targets, uploads team runbooks, and reviews Mean Time to Resolution (MTTR) metrics.

## 3. Core User Flows
1. **Workspace Setup:** User signs up, creates an engineering team (or joins via invite code), and registers services (e.g., `payments-api`, `primary-postgres`) with SLA targets in minutes.
2. **Knowledge Base Ingestion:** User uploads `.md` or `.pdf` runbooks and architecture documents tagged to a specific service. The system parses headings, preserves code blocks, generates embeddings, and stores chunks isolated by `team_id`.
3. **Agentic Incident Triage:** User pastes a raw stack trace or alert payload into the Incident War Room. Three specialized agents execute sequentially using function calling to classify severity, look up service metadata, query past incidents, retrieve cited runbook steps, and open an active incident record.
4. **Incident Resolution & Closed-Loop Indexing:** User applies the fix, enters brief resolution notes, and clicks Resolve. The Scribe Agent calculates downtime and SLA breach status, writes a formal post-mortem report, exports it, and embeds it back into the team's RAG knowledge base.
5. **Mobile On-Call Companion (Bonus):** Engineer opens the Flutter mobile app to view open SEV-1/SEV-2 incidents, paste an alert from Slack on the go to get cited runbook steps, and post timeline updates.

## 4. Grading Rubric Alignment
- **Problem Choice & Usefulness (20 pts):** Solves a concrete, high-urgency engineering workflow with measurable MTTR impact.
- **Agent Design & Tool Use (25 pts):** 3-agent pipeline (`Triage` -> `Researcher` -> `Scribe`) executing real Python tools (`lookup_service_registry`, `search_team_knowledge_base`, `query_past_incidents`, `create_incident_record`, `calculate_sla_and_mttr`, `finalize_and_index_postmortem`).
- **RAG Quality (25 pts):** Heading-aware Markdown/PDF chunking that preserves fenced code blocks, strict `team_id` metadata filtering, source + section citations, and explicit fallback when no runbook matches.
- **SaaS Completeness (20 pts):** Supabase Auth, team isolation, multi-service workspaces, live deployed web app, plus Flutter mobile app bonus.
- **Demo & Documentation (10 pts):** Complete README with architecture diagram, setup instructions, and a 4-minute end-to-end demo video.
