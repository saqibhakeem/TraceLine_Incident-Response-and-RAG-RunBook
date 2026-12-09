# Technical Requirements Document (TRD)

## 1. RAG Ingestion & Retrieval Specification
- **Supported Formats:** `.md`, `.txt`, `.pdf`.
- **PDF Extraction:** Use `pymupdf` (`fitz`) page by page, preserving page numbers in chunk metadata (`Page 4`) when headings are absent.
- **Chunking Rules:**
  - Target chunk size: 600 to 900 characters (~150 to 220 tokens).
  - Overlap: 100 characters between prose paragraphs; zero split inside fenced code blocks (` ``` `). If a single code block exceeds 900 characters, keep it intact up to 1,800 characters.
  - Prepend context header to each chunk before embedding:
    `Service: {service_name} | Doc: {file_name} | Section: {section_title}\n\n{chunk_body}`
- **Vector Search Query:**
  - Distance metric: Cosine distance (`<=>` operator in `pgvector`).
  - Similarity score: `1 - (embedding <=> query_embedding)`.
  - Mandatory filter: `WHERE team_id = $1` (plus optional `AND service_name = $2` if service confidence is high; fallback to team-wide search if service filter returns fewer than 2 chunks above `0.45`).
  - Top-K: Retrieve top 5 chunks, deduplicate overlapping sections, pass to Agent 2.

## 2. Groq Tool-Calling Loop Implementation
Implement a deterministic bounded tool loop (`max_iterations = 4` per agent) using `AsyncGroq`:
1. Send `messages` + `tools` JSON schema to Groq with `tool_choice="auto"` and `temperature=0.1`.
2. If `message.tool_calls` is present:
   - Execute each requested Python function asynchronously.
   - Inject `team_id` server-side from the authenticated JWT context (never trust `team_id` from LLM tool arguments).
   - Append `{"role": "tool", "tool_call_id": call.id, "content": json.dumps(result)}` to `messages`.
   - Record trace event `{agent, tool, args, duration_ms, status}`.
3. When `message.tool_calls` is empty, parse `message.content` into the agent's target Pydantic schema (using `response_format={"type": "json_object"}` on the final synthesis turn).

## 3. Error Handling & Resilience
- **Groq Rate Limits (HTTP 429):** Implement exponential backoff retry (1s, 2s, 4s) up to 3 attempts. If `openai/gpt-oss-120b` hits daily token quota or rate limit, automatically fall back to `openai/gpt-oss-20b`.
- **Empty Knowledge Base:** If a team has zero uploaded documents, Agent 2 skips vector retrieval and returns a structured warning: `"No runbooks indexed for this team. Upload runbooks in the Knowledge Hub to enable grounded remediation."`

## 4. Deployment Configuration
- **Backend (Northflank Container / Render Web Service):**
  - **Northflank (Docker):** Build context `backend/`, Dockerfile `backend/Dockerfile` (`python:3.12-slim`, pre-caches `BAAI/bge-small-en-v1.5` into `/app/.cache/fastembed`, runs as non-root `appuser`, exposes port `8000` via `${PORT:-8000}`).
  - **Render / Railway:** Build command `pip install -r requirements.txt && python -c "from fastembed import TextEmbedding; TextEmbedding('BAAI/bge-small-en-v1.5')"`, start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- **Frontend (Vercel):**
  - Root directory: `web/`, Framework: Vite, Env vars: `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- **Mobile (Flutter):**
  - Build release APK (`flutter build apk --release --dart-define=API_BASE_URL=<LIVE_BACKEND_URL>/api/v1`) pointing `API_BASE_URL` to the live Northflank or Render backend URL for physical device testing.
