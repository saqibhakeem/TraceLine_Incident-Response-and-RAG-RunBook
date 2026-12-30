# memory.md - Persistent Project Context & State

## Current Status
- **Phase:** Phase 6 (Deployment Configs, Evals & Submission Package) Complete -> All implementation phases complete
- **Current Date:** November 25, 2026
- **Target Completion:** December 4, 2026

## Completed Modules
- **T-01 & T-02 (Backend Scaffold & Config):** Initialized `backend/requirements.txt`, `.env.example`, `.env`, and `app/core/config.py` using Pydantic Settings. Configured `app/core/database.py` with `supabase-py` client and test override harness. Configured `GROQ_FAST_MODEL` (`openai/gpt-oss-20b`) and `GROQ_REASONING_MODEL` (`openai/gpt-oss-120b`).
- **T-03 (Auth & Tenant Context):** Implemented `app/core/auth.py` using `pyjwt[crypto]` for HS256 JWT decoding with fallback to `supabase.auth.get_user(token)` for asymmetric tokens. Implemented `get_current_tenant` dependency enforcing multi-tenant isolation via `team_members`.
- **T-03 (Teams API):** Implemented `app/api/teams.py` with `POST /teams` (creates team and admin membership with unique invite code), `POST /teams/join` (joins via invite code), and `GET /teams/me` (returns team info and stats with `avg_mttr_minutes` defaulting to 0.0).
- **T-04 (Services Registry):** Implemented `app/api/services.py` with `GET /services` and `POST /services`, strictly scoped by `tenant.team_id` with duplicate name prevention.
- **T-05 (Structure-Aware Chunker):** Implemented `app/rag/chunker.py` supporting `.md`, `.txt`, and `.pdf` (`pymupdf`) with page tracking, heading extraction, intact fenced code blocks up to 1,800 chars, and context header formatting (`Service: {service} | Doc: {file} | Section: {section}\n\n`).
- **T-06 (Embedder & Retriever):** Implemented `app/rag/embedder.py` singleton with `BAAI/bge-small-en-v1.5` loaded during FastAPI lifespan startup with `asyncio.to_thread` wrapping. Implemented `app/rag/retriever.py` executing `match_team_chunks` RPC, filtering similarity < 0.45, fallback search across team if < 2 chunks match, and source file metadata enrichment.
- **T-07 (Documents API):** Implemented `app/api/documents.py` for multipart uploads (10 MB ceiling, `.md`/`.txt`/`.pdf` validation), chunk inspection, document listing, and cascading deletion scoped to `tenant.team_id`.
- **T-08 (Agent Tools):** Implemented `db_tools.py`, `rag_tools.py`, and `metrics_tools.py` with server-side `team_id` injection (never exposed to LLM arguments).
- **T-09 & T-10 (Native AsyncGroq Agents & Orchestrator):** Implemented bounded tool loop (`max_iterations=4`) in `groq_client.py` separating tool definitions from JSON mode, `triage_agent.py` (`openai/gpt-oss-20b`), `researcher_agent.py` (`openai/gpt-oss-120b` with fallback to 20b and zero-hallucination guardrail), `scribe_agent.py` (automated post-mortem Markdown and vector re-indexing), and `orchestrator.py` recording structured `agent_traces`.
- **T-10 (Incidents API):** Implemented `POST /incidents/triage`, `GET /incidents`, `GET /incidents/{id}`, `POST /incidents/{id}/events`, and `POST /incidents/{id}/resolve`.
- **T-11 (Sample Runbooks):** Created `sample_data/postgres-runbook.md`, `sample_data/redis-cache-runbook.md`, and `sample_data/stripe-webhook-runbook.md`.
- **T-12, T-13, T-14, T-15 (React Web Application, StitchMCP Overhaul & Error Fixes):**
  - Resolved Groq tool validation error: `groq.BadRequestError: Error code: 400 - attempted to call tool 'json' which was not in request.tools`. Split agent prompts into dedicated investigation phase (with tool calling) and synthesis phase (`response_format={"type": "json_object"}` without tools). Added resilient fallback in `execute_groq_completion` and informative error handling in `POST /api/v1/incidents/triage`.
  - Redesigned `web/` into a daylight-first Light Mode SaaS console modeled after Linear Light, Stripe Dashboard, and Vercel: updated `docs/Design.md`, `web/tailwind.config.js`, `web/index.html`, `web/src/index.css` (including `.prose.prose-slate` Markdown styles), `App.tsx`, `Navbar.tsx`, `Login.tsx`, `WarRoom.tsx` (40%/60% split, vertical `Agent Execution Trace` timeline, quiet operational empty state, dark `#18181B` terminal log/command blocks), `KnowledgeHub.tsx`, and `IncidentsArchive.tsx`.
  - Fixed `'SyncRequestBuilder' object has no attribute 'eq'` in `backend/app/tools/rag_tools.py` (`finalize_and_index_postmortem`) by removing the invalid pre-update `.eq()` chain on `client.table("incidents")` so `.update({...}).eq("id", incident_id).eq("team_id", team_id).execute()` runs cleanly.
  - Added `remark-gfm` and `.prose.prose-slate` table styles in `web/src/index.css`, `WarRoom.tsx`, and `IncidentsArchive.tsx` so post-mortem Markdown tables render properly.
  - Added `web/src/context/WorkspaceDataContext.tsx` (wired in `App.tsx`) to cache `services`, `documents`, and `incidents` per `team_id` and filter, eliminating redundant re-fetches on tab navigation and displaying skeleton loading states on initial fetch in `KnowledgeHub.tsx` and `IncidentsArchive.tsx`.
  - Successfully verified production compilation with `npm.cmd run build` (0 errors, built in 8.06s) and all 17 automated backend tests passing (`pytest`: `17 passed in 9.75s`).
  - Built `Navbar` (56px) displaying brand, active team, copyable invite code badge, live open incident counter, and sign-out button.
  - Built `WarRoom` (`/war-room`): 38%/62% asymmetric desktop split, service dropdown, sample log loaders, multi-agent triage submission, live agent tool execution trace panel, cited remediation cards with copyable commands, zero-hallucination warning banner, past incident matches, timeline note posting, `Resolve & Generate Post-Mortem` modal, and `?incident=<id>` deep-link auto-loading.
  - Built `KnowledgeHub` (`/knowledge`): service registry form, `.md`/`.txt`/`.pdf` document upload, indexed documents table, and vector chunk viewer drawer.
  - Built `IncidentsArchive` (`/incidents`): operational KPI cards, filter tabs (`ALL`, `OPEN`, `RESOLVED`), deep-link navigation to War Room for `OPEN` incidents, and Markdown post-mortem slide-over drawer with `.md` download.
  - Successfully verified production compilation with `npm run build` (0 errors).
- **T-16 & T-17 (Flutter Mobile Companion App):**
  - Scaffolded `mobile/` (`traceline_mobile`) using light-first `#F8FAFC`/`#FFFFFF`/`#18181B`/`#2563EB` design tokens (`lib/theme/app_theme.dart`), `http` + `shared_preferences` REST client (`lib/services/api_client.dart`) with configurable API URL for wireless Android debugging and production deployment, and `AuthController` (`lib/state/auth_controller.dart`).
  - Built `LoginScreen` (Sign In, Sign Up, Create/Join Team), `HomeShell` 3-tab navigation (`IncidentsTab` with live elapsed timer, `QuickTriageTab` with sample alerts and cited commands, `WorkspaceTab` with copyable invite code and team stats), and `IncidentDetailScreen` with timeline note posting, tap-to-copy commands, and `Mark Resolved` bottom sheet (`root_cause`, `resolution_steps`).
  - Aligned `docs/API.md` `POST /incidents/{id}/resolve` payload example to `resolution_steps`.
  - Verified with `flutter analyze` and `flutter test` (`3/3` tests passing).
- **T-18, T-19 & T-20 (Deployment Configs, Evals & Submission README):**
  - Created `backend/render.yaml`, `backend/Procfile`, and `web/vercel.json` (SPA rewrite rules). Updated `backend/app/main.py` CORS middleware to allow both `settings.cors_origins` and `https://*.vercel.app` via `allow_origin_regex`.
  - Created idempotent `backend/scripts/run_evals.py` covering all 5 `docs/EVALS.md` tests with unique timestamped accounts/teams; verified `5/5 passed` against local `uvicorn` (`http://localhost:8000/api/v1`).
  - Made `backend/tests/test_auth.py` idempotent with UUID-suffixed email; all `17` backend `pytest` tests passing (`17 passed in 9.21s`).
  - Wrote submission-ready root `README.md` with live link placeholders, Mermaid architecture diagram, multi-agent/RAG design breakdown, and local/cloud setup instructions.
  - Added real-time SSE agent trace streaming (`POST /api/v1/incidents/triage/stream` via `on_trace` callbacks in `triage_agent.py`, `researcher_agent.py`, and `orchestrator.py`) and animated live step progress + ticking elapsed timer in `WarRoom.tsx`.
  - Added `.md` and `.pdf` post-mortem export (`web/src/lib/exportPostmortem.ts` using `jspdf` + `jspdf-autotable` with ASCII punctuation normalization, bordered tables, and dark code blocks) across the War Room resolve preview modal, published Post-Mortem card, and Incidents Archive drawer.
  - Code cleanup: removed `/auth/demo` endpoint, `demoLogin` flows across `backend/`, `web/`, and `mobile/`, unused imports in `backend/app/api/auth.py`, and updated `docs/API.md` and `backend/tests/test_auth.py`.
  - Security & optimization hardening: fixed password bypass in `backend/app/api/auth.py` (`401` on invalid credentials, `409` on duplicate signup), disabled `DEFAULT_DEV_JWT_SECRET` in `backend/app/core/auth.py` whenever `SUPABASE_JWT_SECRET` is configured, reused a singleton Supabase client in `backend/app/core/database.py`, and lazy-loaded `jspdf` / `jspdf-autotable` in `web/src/lib/exportPostmortem.ts`.
  - Inbound rate limiting (`backend/app/core/rate_limit.py`, `RATE_LIMIT_ENABLED` in `config.py`): pure-Python async sliding-window limiter returning `429` + `Retry-After` (`15 req / 60s` per IP on `/auth/signin` & `/auth/signup`; `12 req / 60s` per `user_id` on `/incidents/triage`, `/incidents/triage/stream`, & `/documents/upload`), with `autouse` `reset_rate_limits()` fixture in `conftest.py`.
  - Public-hosting guardrails: head-and-tail `raw_log` truncation at `4,000` chars before LLM triage (`orchestrator.py`, keeping full `raw_log` in SQL), `max_tokens` caps (`1500` default in `groq_client.py`, `2500` in `scribe_agent.py`), 25-document per-team cap (`documents.py`), and `65000` ms Axios timeout for Render cold starts (`web/src/lib/api.ts`).
  - Latency & mobile cold-start improvements: concurrent same-turn tool execution via `asyncio.gather` in `execute_tool_calls_parallel` (`groq_client.py`, wired in `triage_agent.py` and `researcher_agent.py` with per-tool error isolation and deterministic order preservation), and `Duration(seconds: 65)` HTTP timeout + `TimeoutException` handling in `mobile/lib/services/api_client.dart`.
  - Northflank container deployment: added `backend/.dockerignore` and `backend/Dockerfile` (`python:3.12-slim`, `FASTEMBED_CACHE_PATH=/app/.cache/fastembed`, pre-cached `BAAI/bge-small-en-v1.5`, non-root `appuser`, `EXPOSE 8000`, `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`), and updated `docs/TRD.md` and `README.md`.
  - GitHub Actions CI (`.github/workflows/ci.yml`): path-filtered (`dorny/paths-filter@v3`) 3-job pipeline (`backend-test` on Python 3.12, `web-build` on Node 20, `mobile-test` on Flutter `3.47.2` via `subosito/flutter-action@v2`) with CI status badge added to `README.md`.
  - Team Members & Leader Visibility: added `GET /api/v1/teams/me/members`, `DELETE /api/v1/teams/me/members/{target_user_id}` (leader-only), and `member_count`/`leader_email` on `GET /api/v1/teams/me`; added clickable Team pill with live member count + light-mode Team Roster Drawer in `web/src/components/Navbar.tsx` (cached in `WorkspaceDataContext.tsx`); added `TeamMember` model, `getTeamMembers()`, and pull-to-refresh Team Members card in `mobile/lib/screens/workspace_tab.dart`.
  - Continue with Google OAuth: updated `backend/app/core/auth.py` and `backend/app/schemas/auth.py` (`AuthenticatedUser.display_name`) to cleanly extract `user_metadata` from Supabase OAuth HS256 JWTs and added `GET /api/v1/auth/me`; added `signInWithGoogle()` and `supabase.auth.onAuthStateChange` hydration in `web/src/context/AuthContext.tsx` with a light-mode Google OAuth button in `web/src/pages/Login.tsx`; added `supabase_flutter` conditional initialization (`SUPABASE_URL` / `SUPABASE_ANON_KEY` `--dart-define`), Android deep-link intent filter (`io.supabase.traceline://login-callback/`), `signInWithGoogle()` in `mobile/lib/state/auth_controller.dart`, and matching Google button in `mobile/lib/screens/login_screen.dart`.
- **Testing:** 20 automated backend tests in `backend/tests/` (`pytest`, including `test_team_roster.py`, `test_rate_limit.py`, and auth/OAuth security regression tests), 5/5 end-to-end evals (`backend/scripts/run_evals.py`), `npm.cmd run build` in `web/`, and 3 Flutter tests in `mobile/test/widget_test.dart` passing cleanly.

- **Quality pass (2026-12-29):**
  - Measured the similarity cut-off: `0.45` let every unrelated incident through, now `0.70` in `retriever.py`.
  - Added `guardrails.py`, which removes commands and citations that are not in a retrieved runbook.
  - Replaced the tool-calling loops with concurrent lookups in code and one model call per agent. `groq_client.py` swaps models on a limit and raises `AILimitError`, returned as `503`.
  - Added `log_reader.py` for long logs, `backend/evals/` (40 incidents, scorer, results), a search check in CI, and public `/demo` and `/quality` pages fed by `web/src/data/quality.json`.
  - Security: read-only RLS (`docs/migrations/2026-12-29-lock-direct-writes.sql`, must be run in Supabase), random invite codes, per-account limits, `redact.py`, `http_guard.py`, strict JWT checks, `/auth/refresh`.
  - Reliability: resolve counts once, failed uploads leave nothing behind, SSE keep-alive, `/health/ready`, pinned requirements.
  - Web: `Dialog.tsx`, `ErrorBoundary.tsx`, `session.ts`, sample runbooks button, phone layout, security headers in `vercel.json`.
  - UI redesign: color tokens and dark mode (`index.css`), incident page at `/incidents/:id` with `SlaClock.tsx`, `TriageContext.tsx` keeps a triage running across pages, `CommandPalette.tsx`, `StepList.tsx`, `DocumentViewer.tsx`, runbook coverage in `KnowledgeHub.tsx`. Rules in `docs/Design.md`.
  - Mobile renews its session through `/auth/refresh` (`api_client.dart`, `session_renewal_test.dart`).
  - Mobile redesign: `Palette` tokens with dark mode, `sla_clock.dart`, runbooks tab, `document_screen.dart`, `resolve_screen.dart`, triage over the SSE stream. Plain http is allowed only in debug and profile builds. Tests: `widget_test.dart`, `logic_test.dart`, `session_renewal_test.dart`.
  - Eval run 2026-12-31 00:42 on the shipping code: 40 of 40 correct, main fix 18 of 18, 0 invented commands, 4 extra commands, median 1.8s, 1,923 tokens per incident.

## Locked Architectural Decisions
1. **Product Domain:** DevOps / SRE Incident Response & Post-Mortem SaaS ("TraceLine").
2. **Multi-Tenancy Model:** Team-based isolation (`team_id`). Every user belongs to a team (created on signup or joined via random `invite_code`). Every SQL query and `pgvector` similarity search filters strictly by `team_id`.
3. **Embedding Strategy:** Local `fastembed` with `BAAI/bge-small-en-v1.5` (384 dimensions) running inside FastAPI to avoid external embedding rate limits and keep hosting free.
4. **LLM Provider:** Groq Free API via `AsyncGroq`:
   - `openai/gpt-oss-20b` for fast structured log parsing (Agent 1).
   - `openai/gpt-oss-120b` for RAG synthesis and post-mortem generation (Agents 2 and 3). Either model takes over from the other on HTTP 429.
5. **Closed-Loop RAG:** Resolving an incident triggers Agent 3 to generate a structured Post-Mortem Markdown document, save it to SQL, and automatically chunk + embed it back into `document_chunks` with `doc_type = 'post_mortem'`.

## Directory Conventions
- `backend/app/agents/` -> `groq_client.py`, `triage_agent.py`, `researcher_agent.py`, `scribe_agent.py`, `orchestrator.py`
- `backend/app/tools/` -> `db_tools.py`, `rag_tools.py`, `metrics_tools.py`
- `backend/app/rag/` -> `chunker.py`, `embedder.py`, `retriever.py`
- `backend/app/api/` -> `auth.py`, `teams.py`, `services.py`, `documents.py`, `incidents.py`
- `web/src/pages/` -> `Login.tsx`, `WarRoom.tsx`, `KnowledgeHub.tsx`, `IncidentsArchive.tsx`, `IncidentPage.tsx`, `Demo.tsx`, `Quality.tsx`
- `web/src/components/` -> `Navbar.tsx`

## Known Constraints
- Free-tier deployment (Render/Railway for FastAPI, Vercel for React) has 512MB-1GB RAM limits; load the `fastembed` model once as a singleton on FastAPI startup (`lifespan`) and use ONNX quantized weights.
- Demo video must be 3 to 5 minutes showing: auth/multi-tenancy isolation, live tool-calling agent triage, cited RAG answers, zero-hallucination refusal on missing docs, post-mortem generation, and Flutter mobile sync.
