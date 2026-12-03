# System Requirements Specification

## 1. Functional Requirements
- **FR-01 Authentication & Teams:** Users must register/login via email and password. Users must create a team or join an existing team via invite code before accessing workspaces.
- **FR-02 Tenant Data Isolation:** Users must only view, query, upload, and modify services, documents, vector chunks, and incidents belonging to their `team_id`.
- **FR-03 Service Registry:** Teams can create and list services with `name`, `tech_stack`, `sla_target_minutes`, and `owner_email`.
- **FR-04 Document Ingestion:** Teams can upload `.md`, `.txt`, and `.pdf` files (up to 10 MB per file) mapped to a `service_id` and `doc_type` (`runbook`, `architecture`, `post_mortem`).
- **FR-05 Structure-Aware Chunking:** System must split documents along section headings while keeping fenced code blocks (` ``` `) intact inside a single chunk.
- **FR-06 Multi-Agent Triage Pipeline:** Submitting raw error logs must trigger a 3-step agent execution pipeline with observable tool calls and structured outputs.
- **FR-07 Grounded Citations:** Mitigation steps returned by the agent must attach `source_file`, `section_title`, and `similarity_score` from retrieved chunks.
- **FR-08 Hallucination Guardrail:** If maximum cosine similarity for a query is below `0.45`, the Researcher Agent must flag `runbook_found = false` and instruct the user to upload documentation rather than fabricating shell commands.
- **FR-09 Incident Lifecycle & Post-Mortem:** Users can add timeline updates to active incidents and resolve them. Resolving triggers automated SLA/MTTR calculation, Markdown post-mortem generation, and vector re-indexing.
- **FR-10 Mobile Client Sync:** Flutter mobile app must authenticate with the same backend, list active incidents, trigger mobile triage, and post timeline notes.

## 2. Non-Functional Requirements
- **NFR-01 Latency:** Document upload + embedding under 8 seconds for a 20-page PDF; full 3-agent triage pipeline under 10 seconds via Groq inference.
- **NFR-02 Memory Footprint:** Backend RAM usage under 450 MB at idle so it runs reliably on free-tier cloud containers.
- **NFR-03 Determinism:** All agent tool arguments and final responses must validate against Pydantic v2 schemas.

## 3. Package Dependencies

### Backend (`backend/requirements.txt`)
```text
fastapi==0.115.0
uvicorn[standard]==0.30.6
pydantic==2.9.2
pydantic-settings==2.5.2
groq==0.11.0
supabase==2.9.0
asyncpg==0.29.0
pgvector==0.3.5
fastembed==0.3.6
pymupdf==1.24.10
python-multipart==0.0.12
pyjwt[crypto]==2.9.0
httpx==0.27.2
```

### Web (`web/package.json` key packages)
```text
react, react-dom, react-router-dom, @supabase/supabase-js, axios, lucide-react, react-markdown, tailwindcss
```

### Mobile (`mobile/pubspec.yaml` key packages)
```text
flutter, supabase_flutter, http, flutter_markdown, intl, provider
```
