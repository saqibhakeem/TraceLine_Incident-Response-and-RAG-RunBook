# TraceLine

[![CI](https://github.com/saqibhakeem/TraceLine_Incident-Response-and-RAG-RunBook/actions/workflows/ci.yml/badge.svg)](https://github.com/saqibhakeem/TraceLine_Incident-Response-and-RAG-RunBook/actions/workflows/ci.yml)

Multi-tenant SaaS for Incident Response, Grounded Runbook RAG, and Automated Post-Mortem Generation.

## Live Deployment & Demo Links

- **Demo, no sign-in:** https://traceline-rose.vercel.app/demo
- **Test results:** https://traceline-rose.vercel.app/quality
- **Live Web App:** https://traceline-rose.vercel.app/
- **Live API Health:** https://traceline-incident-response-and-rag.onrender.com/api/v1/health

---

## Project Overview & Problem Statement

**Problem:** During production outages, on-call engineers waste critical MTTR searching scattered Markdown runbooks, PDFs, and past incident notes, while generic AI assistants hallucinate dangerous CLI or SQL commands.

**Solution:** TraceLine provides a tenant-isolated incident war room powered by a 3-agent Groq pipeline and local `pgvector` retrieval. Every remediation command is strictly grounded in the team's uploaded runbooks with explicit source citations (`source_file` and `section_title`), a measured similarity cut-off, and a check in code that removes any command or citation the runbooks do not contain.

---

## System Architecture

```mermaid
flowchart TD
    Web["React 18 Web Console (web/)"] --> API["FastAPI Backend (backend/)"]
    Mobile["Flutter Mobile Companion (mobile/)"] --> API
    API --> Auth["JWT & Multi-Tenant Guard (team_id)"]
    API --> Pipeline["3-Agent AsyncGroq Pipeline"]
    Pipeline --> Agent1["Agent 1: Triage (openai/gpt-oss-20b)"]
    Pipeline --> Agent2["Agent 2: Researcher (openai/gpt-oss-120b)"]
    Pipeline --> Agent3["Agent 3: Scribe (openai/gpt-oss-120b)"]
    API --> Embedder["FastEmbed Singleton (BAAI/bge-small-en-v1.5, 384d)"]
    Agent1 --> Tools["6 Server-Scoped Tools"]
    Agent2 --> Tools
    Agent3 --> Tools
    Tools --> DB["Supabase PostgreSQL + pgvector + RLS"]
    Embedder --> DB
```

---

## Multi-Agent & RAG Design Breakdown

1. **Structure-Aware Chunking (`backend/app/rag/chunker.py`):**
   - Parses `.md`, `.txt`, and `.pdf` (`pymupdf`) files while keeping fenced code blocks intact (up to 1,800 chars) and prefixing each chunk with `Service: {service} | Doc: {file} | Section: {section}`.
2. **Local Embeddings & Strict Grounding (`backend/app/rag/embedder.py`, `retriever.py`):**
   - Loads `BAAI/bge-small-en-v1.5` (384 dimensions) once as a FastAPI lifespan singleton.
   - Queries `match_team_chunks` RPC filtered by `team_id` and enforces a `0.70` cosine similarity threshold. If zero chunks meet the threshold, the agent returns `runbook_found: false` instead of fabricating commands.
3. **3-Agent Pipeline & 6 Tools (`backend/app/agents/`, `backend/app/tools/`):**
   - **Triage Agent (`openai/gpt-oss-20b`):** Extracts error signature, severity (`SEV-1` to `SEV-4`), the affected service, and the runbook searches to run. Long logs are shortened first, keeping every distinct error line wherever it is.
   - **Researcher Agent (`openai/gpt-oss-120b`):** Runs those searches and `query_past_incidents` at the same time, then writes cited mitigation steps from the merged results. If nothing passes the cut-off, no model is called.
   - Code runs the lookups and each agent makes one model call. When a model reaches its Groq limit, the other one takes over.
   - **Command check (`guardrails.py`):** A step is kept only when a retrieved runbook contains its full command. Shortened, edited and invented commands are removed, including ones written inside a sentence. Commands in generated post-mortems do not count as proof.
   - **Post-Mortem Scribe (`openai/gpt-oss-120b`):** Calls `calculate_sla_and_mttr` and `finalize_and_index_postmortem` to generate Markdown post-mortems and index them back into `document_chunks` (`doc_type = 'post_mortem'`) for closed-loop RAG.

---

## Local & Cloud Setup

### 1. Database (Supabase)
1. Create a Supabase project and run `docs/DATABASE.sql` in the SQL Editor.
   A project created before 29 Dec 2026 also needs `docs/migrations/2026-12-29-lock-direct-writes.sql`.
2. Copy your `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and `GROQ_API_KEY` into `.env`.

### 2. Backend (FastAPI)
```powershell
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
**Cloud Deployment (Northflank / Render / Railway):**
- **Northflank (Container):** Set build context to `backend` and Dockerfile path to `backend/Dockerfile` (pre-caches `BAAI/bge-small-en-v1.5` during build, runs as non-root `appuser`, and binds `${PORT:-8000}`). Configure `GROQ_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, and `ALLOWED_ORIGINS`.
- **Render / Railway:** Uses `backend/render.yaml` and `backend/Procfile`.
  - Build Command: `pip install -r requirements.txt && python -c "from fastembed import TextEmbedding; TextEmbedding('BAAI/bge-small-en-v1.5')"`
  - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`

### 3. Web Frontend (React + Vite)
```powershell
cd web
npm install
npm run dev
```
**Cloud Deployment (Vercel):**
- Root directory: `web`
- Set `VITE_API_BASE_URL` to your deployed Northflank or Render backend URL (`https://<your-api-domain>/api/v1`).
- `web/vercel.json` handles SPA route rewrites and security headers.

### 4. Mobile Companion App (Flutter)
```powershell
cd mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://<YOUR_LAN_IP>:8000/api/v1 --dart-define=SUPABASE_URL=<YOUR_SUPABASE_URL> --dart-define=SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_KEY>
```
**Release Android APK:**
```powershell
cd mobile
flutter build apk --release --dart-define=API_BASE_URL=<LIVE_BACKEND_URL>/api/v1 --dart-define=SUPABASE_URL=<YOUR_SUPABASE_URL> --dart-define=SUPABASE_ANON_KEY=<YOUR_SUPABASE_ANON_KEY>
```
Note: `SUPABASE_URL` and `SUPABASE_ANON_KEY` enable "Continue with Google" OAuth via `supabase_flutter` (`io.supabase.traceline://login-callback/`). Email/password sign-in works without them.

### 5. Verification & Evals
```powershell
cd backend
pytest
python -m evals.run --search --check   # runbook search only, no API key, runs on every pull request
python -m evals.run --pause 20         # 40 incidents through the real models, needs GROQ_API_KEY
python -m evals.publish                # writes the results shown on /demo and /quality
python scripts/run_evals.py --base-url http://localhost:8000/api/v1
```

---

## Repository Structure

```text
traceline/
├── backend/
│   ├── app/
│   │   ├── agents/          # AsyncGroq triage, researcher, scribe, orchestrator
│   │   ├── api/             # FastAPI routers (auth, teams, services, documents, incidents)
│   │   ├── core/            # Config, auth/tenant isolation, Supabase client
│   │   ├── rag/             # Structure-aware chunker, FastEmbed singleton, pgvector retriever
│   │   ├── schemas/         # Pydantic v2 request/response models
│   │   └── tools/           # 6 server-scoped agent tools
│   ├── evals/               # 40 test incidents, scorer, saved results
│   ├── scripts/
│   │   └── run_evals.py     # 5-test end-to-end evaluation script
│   ├── tests/               # Pytest suite
│   ├── .dockerignore
│   ├── Dockerfile
│   ├── Procfile
│   ├── render.yaml
│   └── requirements.txt
├── web/
│   ├── src/                 # React 18 + TypeScript + Tailwind Light Mode SaaS Console
│   ├── package.json
│   └── vercel.json
├── mobile/
│   ├── lib/                 # Flutter 3-tab mobile companion app
│   └── pubspec.yaml
├── sample_data/             # Sample runbooks (PostgreSQL, Redis, Stripe)
├── docs/                    # API.md, DATABASE.sql, Design.md, EVALS.md, TRD.md
├── Tasks.md
├── memory.md
└── README.md
```
