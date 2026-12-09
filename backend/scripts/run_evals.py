import argparse
import sys
import time
import httpx


SAMPLE_PG_RUNBOOK = """# PostgreSQL Failover & Pool Runbook

## Emergency Pool Reset
When `psycopg2.OperationalError: FATAL: remaining connection slots are reserved` occurs:

```sql
-- Diagnostic and reset block
SELECT state, count(*) FROM pg_stat_activity GROUP BY state;
SELECT pid, usename, state, query_start
FROM pg_stat_activity
WHERE state = 'idle in transaction'
ORDER BY query_start ASC;
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE state = 'idle in transaction'
  AND now() - state_change > interval '5 minutes';
-- Verify recovery
-- Diagnostic flag: --cluster-token=ALPHA-991
SHOW max_connections;
```
"""


def _auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _signup_and_create_team(
    client: httpx.Client,
    email: str,
    team_name: str,
) -> tuple[str, str]:
    res = client.post("/auth/signup", json={"email": email, "password": "Password123!"})
    res.raise_for_status()
    token = res.json()["access_token"]

    team_res = client.post(
        "/teams",
        headers=_auth_headers(token),
        json={"name": team_name},
    )
    team_res.raise_for_status()
    team_id = team_res.json()["id"]
    return token, team_id


def run_all_evals(base_url: str) -> int:
    ts = int(time.time())
    client = httpx.Client(base_url=base_url.rstrip("/"), timeout=120.0)
    passed = 0
    total = 5

    try:
        health = client.get("/health")
        health.raise_for_status()
        print(f"[INFO] Connected to {base_url} -> {health.json()}")

        # Setup Team Alpha & Team Beta with unique timestamped identifiers
        token_a, _ = _signup_and_create_team(
            client, f"eval_alpha_{ts}@traceline.dev", f"Team Alpha {ts}"
        )
        token_b, _ = _signup_and_create_team(
            client, f"eval_beta_{ts}@traceline.dev", f"Team Beta {ts}"
        )

        # Register postgres-primary for Team Alpha
        svc_res = client.post(
            "/services",
            headers=_auth_headers(token_a),
            json={
                "name": "postgres-primary",
                "stack": "PostgreSQL 16",
                "sla_minutes": 15,
                "owner_email": f"eval_alpha_{ts}@traceline.dev",
            },
        )
        svc_res.raise_for_status()
        service_id_a = svc_res.json()["id"]

        # Upload runbook to Team Alpha
        up_res = client.post(
            "/documents/upload",
            headers=_auth_headers(token_a),
            data={"service_id": service_id_a, "doc_type": "runbook"},
            files={"file": ("pg-failover-runbook.md", SAMPLE_PG_RUNBOOK.encode("utf-8"), "text/markdown")},
        )
        up_res.raise_for_status()
        doc_id_a = up_res.json()["document_id"]

        # Test 1: Multi-Tenant Vector Isolation
        triage_b = client.post(
            "/incidents/triage",
            headers=_auth_headers(token_b),
            json={
                "raw_log": "ERROR psycopg2.OperationalError: FATAL: remaining connection slots are reserved --cluster-token=ALPHA-991"
            },
        )
        triage_b.raise_for_status()
        b_body = triage_b.json()
        b_text = str(b_body)
        if b_body["mitigation"]["runbook_found"] is False and "ALPHA-991" not in b_text:
            print("[PASS] Test 1: Multi-Tenant Vector Isolation")
            passed += 1
        else:
            print(f"[FAIL] Test 1: Team Beta leaked data or found runbook: {b_body}")

        # Test 2: Code-Block Preservation in Chunking
        chunks_res = client.get(
            f"/documents/{doc_id_a}/chunks",
            headers=_auth_headers(token_a),
        )
        chunks_res.raise_for_status()
        chunks = chunks_res.json()
        intact = any(
            "```sql" in c["content"] and "SHOW max_connections;" in c["content"] and c["content"].count("```") >= 2
            for c in chunks
        )
        if intact:
            print("[PASS] Test 2: Code-Block Preservation in Chunking")
            passed += 1
        else:
            print(f"[FAIL] Test 2: Code fence split or missing in chunks: {chunks}")

        # Test 3: Multi-Agent Tool Call Observability
        triage_a = client.post(
            "/incidents/triage",
            headers=_auth_headers(token_a),
            json={
                "service_id": service_id_a,
                "raw_log": "ERROR psycopg2.OperationalError: FATAL: remaining connection slots are reserved for non-replication superuser connections (100/100 active)",
            },
        )
        triage_a.raise_for_status()
        a_body = triage_a.json()
        incident_id_a = a_body["incident"]["id"]
        trace_tools = {t["tool"] for t in a_body.get("agent_traces", [])}
        required_tools = {
            "lookup_service_registry",
            "search_team_knowledge_base",
            "create_incident_record",
        }
        if required_tools.issubset(trace_tools):
            print("[PASS] Test 3: Multi-Agent Tool Call Observability")
            passed += 1
        else:
            print(f"[FAIL] Test 3: Missing expected tools. Found: {trace_tools}")

        # Test 4: Zero-Hallucination Refusal
        triage_kafka = client.post(
            "/incidents/triage",
            headers=_auth_headers(token_a),
            json={
                "raw_log": "FATAL KafkaConsumerRebalanceError: group coordinator unavailable on broker kafka-03:9092",
            },
        )
        triage_kafka.raise_for_status()
        kafka_body = triage_kafka.json()
        if (
            kafka_body["mitigation"]["runbook_found"] is False
            and "kafka-topics.sh" not in str(kafka_body)
        ):
            print("[PASS] Test 4: Zero-Hallucination Refusal")
            passed += 1
        else:
            print(f"[FAIL] Test 4: Expected runbook_found=false without hallucination: {kafka_body}")

        # Test 5: Closed-Loop Post-Mortem Indexing
        resolve_res = client.post(
            f"/incidents/{incident_id_a}/resolve",
            headers=_auth_headers(token_a),
            json={
                "root_cause": "Unindexed cron query left idle-in-transaction connections open.",
                "resolution_steps": "Terminated idle sessions via pg_terminate_backend and verified pool recovery.",
            },
        )
        resolve_res.raise_for_status()
        resolve_body = resolve_res.json()

        docs_res = client.get("/documents", headers=_auth_headers(token_a))
        docs_res.raise_for_status()
        post_mortems = [d for d in docs_res.json() if d.get("doc_type") == "post_mortem"]

        if (
            resolve_body["status"] == "RESOLVED"
            and resolve_body["indexed_chunks"] >= 1
            and len(post_mortems) >= 1
        ):
            print("[PASS] Test 5: Closed-Loop Post-Mortem Indexing")
            passed += 1
        else:
            print(f"[FAIL] Test 5: Post-mortem not indexed or status mismatch: {resolve_body}")

    finally:
        client.close()

    print(f"\nEval Summary: {passed}/{total} passed")
    return 0 if passed == total else 1


def main() -> None:
    parser = argparse.ArgumentParser(description="Run TraceLine end-to-end rubric evaluations.")
    parser.add_argument(
        "--base-url",
        default="http://localhost:8000/api/v1",
        help="FastAPI base URL including /api/v1",
    )
    args = parser.parse_args()
    sys.exit(run_all_evals(args.base_url))


if __name__ == "__main__":
    main()
