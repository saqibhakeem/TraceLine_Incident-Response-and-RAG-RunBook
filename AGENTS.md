# AGENTS.md - Coding Agent Operating Rules

## Project Identity
- **Product Name:** TraceLine
- **Goal:** Multi-tenant SaaS for Incident Response, Runbook RAG, and Automated Post-Mortem Generation.
- **Hard Deadline:** Friday, December 4, 2026, 11:59 PM.

## Mandatory Code & Style Rules
1. **No Emojis:** Never use emojis in code, UI copy, logs, seed data, or Markdown files.
2. **Minimal Comments:** Keep code self-explanatory via clear naming and Pydantic types. Only add comments for non-obvious concurrency, SQL vector filtering, or security boundaries.
3. **No Heavy Agent Frameworks:** Do NOT install LangChain, LlamaIndex, CrewAI, or AutoGen. Implement the multi-agent pipeline directly using Python `asyncio`, `pydantic`, and `groq.AsyncGroq`.
4. **No No-Code Tools:** Everything must be programmatic code.
5. **Strict Grounding:** Every RAG answer must cite `source_file` and `section_title`. If retrieval similarity is below threshold or returns zero chunks for the user's `team_id`, agents must explicitly state that no matching runbook exists rather than inventing commands.
6. **Single Backend Contract:** Both `web/` (React) and `mobile/` (Flutter) must consume the exact same FastAPI REST endpoints defined in `docs/API.md`.

## Tech Stack Locks
- **Backend:** Python 3.12, FastAPI, Uvicorn, Pydantic v2, `asyncpg` or `supabase-py`, `groq` (`AsyncGroq`), `fastembed` (`BAAI/bge-small-en-v1.5`, 384 dims), `pymupdf` (`fitz`).
- **Database & Auth:** Supabase PostgreSQL + `pgvector` + Supabase Auth (JWT).
- **Web Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons.
- **Mobile Frontend (Bonus):** Flutter (Dart), `http`/`dio`, `supabase_flutter`.

## Before Writing Any Code
1. Read `memory.md` to check completed modules and active blockers.
2. Check `docs/DATABASE.sql` and `docs/API.md` before creating models or routes so field names match identically across SQL, Python, TypeScript, and Dart.
3. Follow `docs/Design.md` (and use Google Stitch MCP / Mobbin patterns if connected) when building UI components.
4. Update `memory.md` and check off items in `Tasks.md` after completing each milestone.
