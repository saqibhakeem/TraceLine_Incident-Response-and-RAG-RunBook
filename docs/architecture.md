# System Architecture - TraceLine

## 1. High-Level Topology

```text
+-------------------+       +-------------------+
|  React Web App    |       | Flutter Mobile    |
|  (Vercel)         |       | (Android / iOS)   |
+---------+---------+       +---------+---------+
          |                           |
          +-------------+-------------+
                        | HTTPS + Bearer JWT
                        v
          +---------------------------+
          |   FastAPI Backend         |
          |   (Render / Railway)      |
          +-------------+-------------+
                        |
        +---------------+---------------+
        |                               |
        v                               v
+---------------+               +---------------+
| Multi-Agent   |               | RAG Pipeline  |
| Orchestrator  |               | (fastembed +  |
| (AsyncGroq)   |               |  pymupdf)     |
+-------+-------+               +-------+-------+
        |                               |
        +---------------+---------------+
                        |
                        v
          +---------------------------+
          | Supabase PostgreSQL       |
          | - Auth (Users / JWT)      |
          | - Relational Tables       |
          | - pgvector (384-dim)      |
          +---------------------------+
```

## 2. Multi-Agent Execution Sequence

```text
User Submits Raw Error Log + Optional Service Hint
                       |
                       v
+----------------------------------------------+
| AGENT 1: Log Triage Agent (llama-3.1-8b)     |
| - Tool: lookup_service_registry(team_id)     |
| - Output: TriageReport (service, severity,   |
|   error_signature, 2-3 search queries)       |
+----------------------+-----------------------+
                       |
                       v
+----------------------------------------------+
| AGENT 2: Runbook Researcher (llama-3.3-70b)  |
| - Tool: search_team_knowledge_base(team_id)  |
| - Tool: query_past_incidents(team_id)        |
| - Output: MitigationPlan (cited steps, CLI   |
|   commands, precedent_ids, confidence)       |
+----------------------+-----------------------+
                       |
                       v
+----------------------------------------------+
| AGENT 3: Incident Commander (llama-3.3-70b)  |
| - Tool: create_incident_record(team_id)      |
| - Output: IncidentRecord + ExecutionTrace    |
+----------------------------------------------+
```

## 3. Closed-Loop Resolution Flow

```text
Engineer Clicks "Resolve Incident" + Enters Root Cause & Fix Notes
                       |
                       v
+----------------------------------------------+
| AGENT 3: Post-Mortem Scribe (llama-3.3-70b)  |
| - Tool: calculate_sla_and_mttr()             |
| - Tool: finalize_and_index_postmortem()      |
|   1. Updates incident status -> RESOLVED     |
|   2. Saves postmortem_md in incidents table  |
|   3. Chunks & embeds report into pgvector    |
|      with doc_type = 'post_mortem'           |
+----------------------------------------------+
```

## 4. Module Responsibilities
- `backend/app/core/auth.py`: Verifies Supabase JWT, extracts `user_id`, resolves active `team_id` from `team_members`.
- `backend/app/rag/chunker.py`: Splits Markdown/PDF text by heading boundaries (`#` to `###`) with max 900 characters per chunk, never splitting inside ` ``` ` fenced blocks.
- `backend/app/rag/embedder.py`: Singleton wrapper around `TextEmbedding("BAAI/bge-small-en-v1.5")`.
- `backend/app/agents/orchestrator.py`: Runs Agents 1, 2, and 3, records every tool invocation (tool name, arguments, latency, result summary) into `agent_traces` so the frontend renders live reasoning steps.
