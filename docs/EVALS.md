# Verification & Demo Evaluation Suite

Run these five verification tests before recording the submission video to guarantee full marks across RAG Quality, Agent Tool Use, and SaaS Multi-Tenancy.

## Test 1: Multi-Tenant Vector Isolation
1. Register User A (`alice@alpha.dev`) -> Create `Team Alpha`. Upload `pg-failover-runbook.md` containing a unique secret diagnostic flag (`--cluster-token=ALPHA-991`).
2. Register User B (`bob@beta.dev`) -> Create `Team Beta`. Upload zero documents.
3. Submit a PostgreSQL failover error log while logged in as User B.
4. **Expected Pass:** User B receives `runbook_found: false` and zero chunks from `Team Alpha`. `--cluster-token=ALPHA-991` never appears.

## Test 2: Code-Block Preservation in Chunking
1. Upload a Markdown runbook containing a 12-line SQL/Bash block under `## Emergency Pool Reset`.
2. Call `GET /api/v1/documents/{id}/chunks`.
3. **Expected Pass:** The opening and closing ` ``` ` fences appear together in the same chunk without mid-command truncation.

## Test 3: Multi-Agent Tool Call Observability
1. Submit a realistic stack trace for a registered service (`postgres-primary`).
2. **Expected Pass:** `agent_traces` contains at least 3 distinct tool calls across the pipeline (`lookup_service_registry`, `search_team_knowledge_base`, `create_incident_record`) with non-zero execution durations and valid JSON outputs.

## Test 4: Zero-Hallucination Refusal
1. Submit a Kafka broker error log when the team only has PostgreSQL runbooks uploaded.
2. **Expected Pass:** Similarity scores are below `0.45`; agent sets `runbook_found: false` and advises uploading a Kafka runbook rather than inventing `kafka-topics.sh` commands.

## Test 5: Closed-Loop Post-Mortem Indexing & Mobile Sync
1. Resolve the open PostgreSQL incident with root cause notes.
2. Verify a new document with `doc_type = 'post_mortem'` appears in `GET /api/v1/documents`.
3. Open the Flutter mobile app logged in as User A and verify the incident status shows `RESOLVED` with computed `mttr_minutes`.
