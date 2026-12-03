import json
import uuid
import pytest
from app.agents.groq_client import set_groq_client_override
from tests.conftest import create_token


class MockChoiceMessage:
    def __init__(self, content=None, tool_calls=None):
        self.content = content
        self.tool_calls = tool_calls or []


class MockChoice:
    def __init__(self, message):
        self.message = message


class MockCompletion:
    def __init__(self, message):
        self.choices = [MockChoice(message)]


class MockToolCall:
    def __init__(self, call_id, func_name, func_args):
        self.id = call_id
        class Func:
            name = func_name
            arguments = func_args
        self.function = Func()


class MockGroqChatCompletions:
    def __init__(self):
        self.call_count = 0

    async def create(self, **kwargs):
        self.call_count += 1
        tools = kwargs.get("tools")
        response_format = kwargs.get("response_format")
        model = kwargs.get("model", "")
        messages = kwargs.get("messages", [])

        # Scribe post-mortem generation (no tools, Markdown response)
        if "Post-Mortem Scribe" in str(messages):
            return MockCompletion(MockChoiceMessage(content="""# Incident Post-Mortem: DB Saturation
## Executive Summary
Resolved idle connection leak.
## Root Cause Analysis
Unindexed background query saturated active connections.
## Remediation Steps Executed
Terminated idle sessions and reloaded PgBouncer.
## Action Items & Preventive Measures
Add pooling alert.
"""))

        # Triage agent
        if "Log Triage Agent" in str(messages):
            if tools:
                tc = MockToolCall("call_triage_1", "lookup_service_registry", json.dumps({"service_keyword": "postgres"}))
                return MockCompletion(MockChoiceMessage(content=None, tool_calls=[tc]))
            if response_format:
                return MockCompletion(MockChoiceMessage(content=json.dumps({
                    "service_id": None,
                    "service_name": "postgres-primary",
                    "title": "PostgreSQL Connection Saturation",
                    "severity": "SEV-1",
                    "error_signature": "OperationalError: remaining connection slots reserved",
                    "root_cause_hypothesis": "Active client connections exceeded max threshold.",
                    "rag_queries": ["connection slots reserved", "terminate idle connections"]
                })))

        # Researcher agent
        if "Runbook Researcher Agent" in str(messages):
            if tools:
                # First turn: call search_team_knowledge_base
                tc = MockToolCall("call_research_1", "search_team_knowledge_base", json.dumps({"query": "connection slots reserved", "service_name": "postgres-primary"}))
                return MockCompletion(MockChoiceMessage(content=None, tool_calls=[tc]))
            if response_format:
                return MockCompletion(MockChoiceMessage(content=json.dumps({
                    "runbook_found": True,
                    "summary": "Terminate idle transactions in postgres-primary.",
                    "steps": [
                        {
                            "step_number": 1,
                            "action": "Terminate idle-in-transaction connections",
                            "command": "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'idle in transaction';",
                            "citation": {
                                "source_file": "postgres-runbook.md",
                                "section_title": "Connection Exhaustion Mitigation",
                                "similarity": 0.88
                            }
                        }
                    ],
                    "past_incident_matches": []
                })))

        return MockCompletion(MockChoiceMessage(content="{}"))


class MockGroqClient:
    def __init__(self):
        self.chat = type("Chat", (), {"completions": MockGroqChatCompletions()})()


@pytest.fixture(autouse=True)
def setup_mock_groq():
    mock_client = MockGroqClient()
    set_groq_client_override(mock_client)
    yield mock_client
    set_groq_client_override(None)


def test_triage_flow_and_agent_traces(client, mock_supabase):
    user_id = str(uuid.uuid4())
    token = create_token(user_id, "sre@acme.dev")

    # Setup team and service
    team_res = client.post("/api/v1/teams", headers={"Authorization": f"Bearer {token}"}, json={"name": "Data Infrastructure"})
    team_id = team_res.json()["id"]

    client.post(
        "/api/v1/services",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "postgres-primary", "stack": "PostgreSQL 16", "sla_minutes": 15},
    )

    # Seed runbook chunk into mock Supabase
    doc_id = str(uuid.uuid4())
    mock_supabase.store["documents"].append({
        "id": doc_id,
        "team_id": team_id,
        "file_name": "postgres-runbook.md",
        "doc_type": "runbook",
    })
    mock_supabase.store["document_chunks"].append({
        "id": str(uuid.uuid4()),
        "document_id": doc_id,
        "team_id": team_id,
        "service_name": "postgres-primary",
        "doc_type": "runbook",
        "section_title": "Connection Exhaustion Mitigation",
        "content": "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE state = 'idle in transaction';",
        "similarity": 0.88,
    })

    # Trigger triage endpoint
    res = client.post(
        "/api/v1/incidents/triage",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "raw_log": "ERROR: psycopg2.OperationalError: FATAL: remaining connection slots are reserved for non-replication superuser connections"
        },
    )
    assert res.status_code == 201
    data = res.json()

    # Verify incident summary
    incident = data["incident"]
    assert incident["status"] == "OPEN"
    assert incident["severity"] == "SEV-1"
    assert incident["service_name"] == "postgres-primary"

    # Verify triage report
    triage = data["triage"]
    assert "remaining connection slots" in triage["error_signature"]

    # Verify mitigation with citations
    mitigation = data["mitigation"]
    assert mitigation["runbook_found"] is True
    assert len(mitigation["steps"]) >= 1
    assert mitigation["steps"][0]["citation"]["source_file"] == "postgres-runbook.md"

    # Verify agent execution traces
    traces = data["agent_traces"]
    trace_agents = [t["agent"] for t in traces]
    assert "TriageAgent" in trace_agents
    assert "ResearcherAgent" in trace_agents
    assert "CommanderAgent" in trace_agents


def test_zero_hallucination_refusal_on_empty_knowledge_base(client, mock_supabase):
    user_id = str(uuid.uuid4())
    token = create_token(user_id, "noc@acme.dev")

    # Team with zero uploaded runbooks
    client.post("/api/v1/teams", headers={"Authorization": f"Bearer {token}"}, json={"name": "New Team Without Docs"})

    res = client.post(
        "/api/v1/incidents/triage",
        headers={"Authorization": f"Bearer {token}"},
        json={"raw_log": "Fatal Redis read timeout connecting to cluster node 10.0.1.4"},
    )
    assert res.status_code == 201
    mitigation = res.json()["mitigation"]

    # Must refuse to invent commands
    assert mitigation["runbook_found"] is False
    assert mitigation["steps"] == []
    assert "No matching runbook found" in mitigation["summary"]


def test_incident_timeline_and_events(client):
    user_id = str(uuid.uuid4())
    token = create_token(user_id, "oncall@acme.dev")

    client.post("/api/v1/teams", headers={"Authorization": f"Bearer {token}"}, json={"name": "Edge Operations"})

    # Trigger incident
    triage_res = client.post(
        "/api/v1/incidents/triage",
        headers={"Authorization": f"Bearer {token}"},
        json={"raw_log": "CRITICAL 504 Gateway Timeout on ingress-controller"},
    )
    incident_id = triage_res.json()["incident"]["id"]

    # Post timeline event
    event_res = client.post(
        f"/api/v1/incidents/{incident_id}/events",
        headers={"Authorization": f"Bearer {token}"},
        json={"note": "Scaled ingress replicas from 2 to 6; error rate dropped to 0.1%."},
    )
    assert event_res.status_code == 201
    assert "Scaled ingress replicas" in event_res.json()["note"]

    # Fetch incident detail with timeline events
    detail_res = client.get(f"/api/v1/incidents/{incident_id}", headers={"Authorization": f"Bearer {token}"})
    assert detail_res.status_code == 200
    detail = detail_res.json()
    assert detail["id"] == incident_id
    assert len(detail["events"]) >= 2  # Initial system event + added manual event


def test_incident_resolution_and_closed_loop_indexing(client, mock_supabase):
    user_id = str(uuid.uuid4())
    token = create_token(user_id, "lead@acme.dev")

    client.post("/api/v1/teams", headers={"Authorization": f"Bearer {token}"}, json={"name": "Payments SRE"})

    triage_res = client.post(
        "/api/v1/incidents/triage",
        headers={"Authorization": f"Bearer {token}"},
        json={"raw_log": "FATAL: connection timeout on Stripe webhook ingestion endpoint"},
    )
    incident_id = triage_res.json()["incident"]["id"]

    # Resolve incident
    resolve_res = client.post(
        f"/api/v1/incidents/{incident_id}/resolve",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "root_cause": "Deadlock in stripe-webhook consumer queue workers.",
            "resolution_steps": "Flushed dead-letter queue and increased consumer thread pool to 16.",
        },
    )
    assert resolve_res.status_code == 200
    resolve_data = resolve_res.json()
    assert resolve_data["status"] == "RESOLVED"
    assert resolve_data["incident_id"] == incident_id
    assert isinstance(resolve_data["mttr_minutes"], float)
    assert resolve_data["indexed_chunks"] >= 1
    assert "Post-Mortem" in resolve_data["postmortem_md"]

    # Verify post-mortem is indexed into document_chunks with doc_type="post_mortem"
    pm_chunks = [c for c in mock_supabase.store["document_chunks"] if c.get("doc_type") == "post_mortem"]
    assert len(pm_chunks) >= 1
