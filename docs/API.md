# REST API Specification - TraceLine

Base URL: `/api/v1`  
Authentication: Protected endpoints require `Authorization: Bearer <supabase_access_token>`.

---

## 0. Authentication & Onboarding
### `POST /auth/signup`
Register a new engineering user. Creates local JWT session or delegates to configured Supabase Auth.
- **Request:** `{"email": "oncall@acme.dev", "password": "Password123!"}`
- **Response `201`:** `{"access_token": "<jwt>", "token_type": "bearer", "user": {"id": "uuid", "email": "oncall@acme.dev"}}`

### `POST /auth/signin`
Authenticate an existing engineering user.
- **Request:** `{"email": "oncall@acme.dev", "password": "Password123!"}`
- **Response `200`:** `{"access_token": "<jwt>", "token_type": "bearer", "user": {"id": "uuid", "email": "oncall@acme.dev"}}`

### `POST /auth/refresh`
Exchange a refresh token for a new session. Sign-in and sign-up return `refresh_token` when Supabase is connected.
- **Request:** `{"refresh_token": "..."}`
- **Response `200`:** same shape as sign-in. `401` means the person must sign in again.

### `GET /auth/me`
Verify the current session (including Supabase Auth Google OAuth HS256 JWTs containing `aud: "authenticated"`, `sub`, `email`, and `user_metadata`) and hydrate user profile state.
- **Response `200`:** `{"user_id": "uuid", "email": "oncall@acme.dev", "display_name": "Jane Doe"}`

---

## 1. Health & Workspace
### `GET /health`
- **Response `200`:** `{"status": "ok", "embedder_loaded": true}`

### `GET /health/ready`
`200` when the database answers and the embedding model is loaded, otherwise `503`: `{"ready": false, "database": false, "embedder": true}`

### `POST /teams`
Create a new engineering team for the current user.
- **Request:** `{"name": "Core Payments SRE"}`
- **Response `201`:** `{"id": "uuid", "name": "Core Payments SRE", "invite_code": "PAY-7K2M-Q9XD", "role": "admin"}`

### `POST /teams/join`
Join an existing team via invite code.
- **Request:** `{"invite_code": "PAY-7K2M-Q9XD"}`
- **Response `200`:** `{"team_id": "uuid", "name": "Core Payments SRE", "role": "member"}`

### `GET /teams/me`
Get current user's active team, member count, leader email, and summary metrics.
- **Response `200`:**
  ```json
  {
    "team_id": "uuid",
    "team_name": "Core Payments SRE",
    "invite_code": "PAY-7K2M-Q9XD",
    "member_count": 3,
    "leader_email": "leader@acme.dev",
    "stats": {
      "services_count": 4,
      "documents_count": 9,
      "open_incidents": 1,
      "avg_mttr_minutes": 14.5
    }
  }
  ```

### `GET /teams/me/members`
List all members belonging to the authenticated user's active `team_id`, sorted with the team leader first followed by members ordered by `joined_at`.
- **Response `200`:**
  ```json
  [
    {
      "user_id": "uuid",
      "email": "leader@acme.dev",
      "display_name": "Leader",
      "role": "leader",
      "is_current_user": true,
      "joined_at": "2026-12-01T10:00:00Z"
    }
  ]
  ```

### `DELETE /teams/me/members/{target_user_id}`
Remove a member from the active team. Only the team leader (`role == "leader"`) can remove another member (`403` for non-leaders, `400` if attempting to remove self).
- **Response `200`:** `{"status": "removed", "user_id": "uuid"}`

---

### `POST /teams/me/invite-code`
Leader only. Replaces the invite code: `{"invite_code": "PAY-X3HD-8WTN"}`. Removing a member does the same.

## 2. Services Registry
### `GET /services`
- **Response `200`:** `[{"id": "uuid", "name": "postgres-primary", "stack": "PostgreSQL 16", "sla_minutes": 15, "owner_email": "oncall@acme.dev"}]`

### `POST /services`
- **Request:** `{"name": "postgres-primary", "stack": "PostgreSQL 16", "sla_minutes": 15, "owner_email": "oncall@acme.dev"}`
- **Response `201`:** Created service object.

---

## 3. RAG Knowledge Base
### `POST /documents/upload`
Multipart form upload (`file`, `service_id`, `doc_type`).
- **Form Fields:**
  - `file`: `.md`, `.txt`, or `.pdf`
  - `service_id`: UUID
  - `doc_type`: `"runbook"` | `"architecture"` | `"post_mortem"`
- **Response `201`:**
  ```json
  {
    "document_id": "uuid",
    "file_name": "pg-failover-runbook.md",
    "chunk_count": 12,
    "status": "indexed"
  }
  ```

### `GET /documents`
List all uploaded documents for the user's `team_id` (optional query param `?service_id=uuid`).

### `GET /documents/{document_id}/chunks`
Inspect parsed chunks and section headings for verification during demos.

### `DELETE /documents/{document_id}`
Delete document and cascade-delete its vector chunks.

---

## 4. Incidents & Multi-Agent Execution
### `POST /incidents/triage`
Triggers the 3-agent pipeline on a raw error log or alert.
- **Request:**
  ```json
  {
    "raw_log": "ERROR 2026-11-25T14:02:11Z psycopg2.OperationalError: FATAL: remaining connection slots are reserved for non-replication superuser connections",
    "service_id": "uuid-optional"
  }
  ```
- **Response `201`:**
  ```json
  {
    "incident": {
      "id": "uuid",
      "title": "PostgreSQL Connection Pool Exhaustion",
      "severity": "SEV-1",
      "status": "OPEN",
      "service_name": "postgres-primary",
      "detected_at": "2026-11-25T14:02:15Z"
    },
    "triage": {
      "error_signature": "psycopg2.OperationalError: remaining connection slots reserved",
      "root_cause_hypothesis": "Active client connections exceeded max_connections threshold."
    },
    "mitigation": {
      "runbook_found": true,
      "summary": "Terminate idle-in-transaction connections and reload PgBouncer pool limits.",
      "steps": [
        {
          "step_number": 1,
          "action": "Inspect active connections by state",
          "command": "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;",
          "citation": {
            "source_file": "pg-failover-runbook.md",
            "section_title": "Connection Exhaustion Mitigation",
            "similarity": 0.86
          }
        }
      ],
      "past_incident_matches": [
        {
          "incident_id": "uuid",
          "title": "Checkout DB Pool Saturation",
          "resolution_summary": "Killed idle sessions > 5m and increased PgBouncer default_pool_size to 40."
        }
      ]
    },
    "agent_traces": [
      {"agent": "TriageAgent", "tool": "lookup_service_registry", "duration_ms": 42, "status": "success"},
      {"agent": "ResearcherAgent", "tool": "search_team_knowledge_base", "duration_ms": 118, "status": "success"},
      {"agent": "ResearcherAgent", "tool": "query_past_incidents", "duration_ms": 35, "status": "success"},
      {"agent": "CommanderAgent", "tool": "create_incident_record", "duration_ms": 51, "status": "success"}
    ]
  }
  ```

### `POST /incidents/triage/stream`
Streaming Server-Sent Events (`text/event-stream`) variant of `POST /incidents/triage`. Accepts the same request body and emits `data: <json>\n\n` events as each agent tool completes:
- `{"type": "trace", "trace": {"agent": "...", "tool": "...", "duration_ms": 42, "status": "success"}}`
- `{"type": "result", "data": <TriageResponse>}`
- `{"type": "error", "detail": "..."}`

### `GET /incidents`
List incidents for the team (`?status=OPEN` or `?status=RESOLVED`).

### `GET /incidents/{incident_id}`
Get full incident details, timeline events, mitigation steps, and post-mortem Markdown.

### `POST /incidents/{incident_id}/events`
Append a manual timeline note (used from both Web and Flutter Mobile).
- **Request:** `{"note": "Terminated 48 idle sessions; connection count dropped to 32%."}`
- **Response `201`:** Updated timeline event.

### `POST /incidents/{incident_id}/resolve`
Returns `409` when the incident is already resolved.
Triggers Agent 3 (Post-Mortem Scribe) to compute MTTR/SLA, generate post-mortem Markdown, and index it into `pgvector`.
- **Request:**
  ```json
  {
    "root_cause": "Unclosed database sessions in batch invoice worker v2.4.1.",
    "resolution_steps": "Terminated idle connections via pg_terminate_backend and rolled back batch worker to v2.4.0."
  }
  ```
- **Response `200`:**
  ```json
  {
    "incident_id": "uuid",
    "status": "RESOLVED",
    "mttr_minutes": 11.2,
    "sla_breached": false,
    "postmortem_md": "# Post-Mortem: PostgreSQL Connection Pool Exhaustion...",
    "indexed_chunks": 4
  }
  ```
