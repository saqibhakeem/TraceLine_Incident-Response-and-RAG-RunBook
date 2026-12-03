# Tasks.md - 9-Day Execution Sprint (Nov 25 - Dec 4, 2026)

## Phase 1: Database & Backend Skeleton (Nov 25 - Nov 26)
- [x] **T-01:** Create Supabase project and run `docs/DATABASE.sql` in SQL Editor. Verify `pgvector` and RLS policies are active.
- [x] **T-02:** Initialize `backend/` FastAPI project structure with `requirements.txt` and `.env` configuration (`GROQ_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`).
- [x] **T-03:** Implement `app/core/auth.py` JWT verification + `get_current_tenant` dependency, and `app/api/teams.py` (`/teams`, `/teams/join`, `/teams/me`).
- [x] **T-04:** Implement `app/api/services.py` (`GET /services`, `POST /services`).

## Phase 2: RAG Ingestion & Retrieval Engine (Nov 27)
- [x] **T-05:** Build `app/rag/chunker.py` supporting `.md`, `.txt`, and `.pdf` (`pymupdf`) with heading extraction and intact fenced code blocks.
- [x] **T-06:** Build `app/rag/embedder.py` singleton using `fastembed` (`BAAI/bge-small-en-v1.5`) and `app/rag/retriever.py` calling `match_team_chunks` RPC with `0.45` similarity threshold.
- [x] **T-07:** Implement `app/api/documents.py` (`POST /documents/upload`, `GET /documents`, `GET /documents/{id}/chunks`, `DELETE /documents/{id}`).

## Phase 3: Multi-Agent Pipeline & Tools (Nov 28 - Nov 29)
- [x] **T-08:** Implement Python agent tools in `app/tools/` (`lookup_service_registry`, `search_team_knowledge_base`, `query_past_incidents`, `create_incident_record`, `calculate_sla_and_mttr`, `finalize_and_index_postmortem`).
- [x] **T-09:** Implement `triage_agent.py`, `researcher_agent.py`, and `scribe_agent.py` using `AsyncGroq` tool-calling loops and Pydantic v2 output schemas.
- [x] **T-10:** Build `app/agents/orchestrator.py` with execution trace logging and wire `app/api/incidents.py` (`/triage`, `/events`, `/resolve`).
- [x] **T-11:** Create 3 realistic sample runbooks (`postgres-runbook.md`, `redis-cache-runbook.md`, `stripe-webhook-runbook.md`) for seeding and demo testing.

## Phase 4: Web Frontend via Stitch MCP / Mobbin Spec (Nov 30 - Dec 1)
- [x] **T-12:** Scaffold `web/` with Vite + React + TypeScript + Tailwind CSS using the `#0B0E14` palette from `docs/Design.md` (and Google Stitch MCP if available).
- [x] **T-13:** Build Auth & Team Onboarding view (`Sign In`, `Create Team`, `Join Team`).
- [x] **T-14:** Build Incident War Room (`/war-room`) with log input, live Agent Execution Trace panel, cited mitigation cards with copyable commands, and Resolve modal.
- [x] **T-15:** Build Services & Runbooks Hub (`/knowledge`) and Post-Mortem Archive (`/incidents`) with Markdown export.

## Phase 5: Flutter Mobile Bonus App (Dec 2)
- [x] **T-16:** Initialize `mobile/` Flutter project with Supabase Auth and REST API client pointing to FastAPI.
- [x] **T-17:** Build 3-tab mobile UI (`Incidents Feed`, `Quick Triage`, `Workspace`) + `Incident Detail` screen with timeline note posting and resolution sync.

## Phase 6: Deployment, Evals & Submission Package (Dec 3 - Dec 4)
- [x] **T-18:** Deploy FastAPI backend to Render/Railway and React web app to Vercel; verify CORS and live environment variables.
- [x] **T-19:** Execute all 5 verification tests in `docs/EVALS.md` against the live deployed URL.
- [x] **T-20:** Write root `README.md` (problem statement, architecture diagram, local setup steps, live link) and record 4-minute demo video before Friday, Dec 4, 11:59 PM.
