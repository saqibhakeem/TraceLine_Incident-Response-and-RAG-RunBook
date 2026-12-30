from datetime import datetime, timezone
import time
from typing import Awaitable, Callable, Optional
from supabase import Client

from app.agents.log_reader import condense_log
from app.agents.researcher_agent import run_researcher_agent
from app.agents.scribe_agent import run_scribe_agent
from app.agents.triage_agent import run_triage_agent
from app.core.redact import redact_secrets
from app.schemas.incident import (
    AgentTrace,
    IncidentSummary,
    ResolveResponse,
    TriageResponse,
)
from app.tools.db_tools import create_incident_record
from app.tools.rag_tools import AlreadyResolvedError


async def triage_and_mitigate(
    raw_log: str,
    team_id: str,
    client: Client,
    service_id_hint: Optional[str] = None,
    author_email: str = "system@traceline.dev",
    on_trace: Optional[Callable[[AgentTrace], Awaitable[None]]] = None,
) -> TriageResponse:
    raw_log = redact_secrets(raw_log)

    # 1. Triage Agent
    triage_report, triage_traces = await run_triage_agent(
        raw_log=condense_log(raw_log),
        team_id=team_id,
        client=client,
        service_id_hint=service_id_hint,
        on_trace=on_trace,
    )

    # 2. Researcher Agent
    mitigation_plan, researcher_traces = await run_researcher_agent(
        triage=triage_report,
        team_id=team_id,
        client=client,
        on_trace=on_trace,
    )

    # 3. Commander Agent (Incident Creation)
    start_t = time.perf_counter()
    all_traces = list(triage_traces) + list(researcher_traces)

    traces_payload = [t.model_dump() for t in all_traces]
    incident_record = create_incident_record(
        client=client,
        team_id=team_id,
        service_id=triage_report.service_id or service_id_hint,
        service_name=triage_report.service_name,
        title=triage_report.title,
        severity=triage_report.severity,
        error_signature=triage_report.error_signature,
        raw_log=raw_log,
        triage_json={
            "error_signature": triage_report.error_signature,
            "root_cause_hypothesis": triage_report.root_cause_hypothesis,
        },
        mitigation_json=mitigation_plan.model_dump(),
        agent_traces=traces_payload,
        author_email=author_email,
    )

    duration_ms = int((time.perf_counter() - start_t) * 1000)
    commander_trace = AgentTrace(
        agent="CommanderAgent",
        tool="create_incident_record",
        duration_ms=max(1, duration_ms),
        status="success",
    )
    all_traces.append(commander_trace)
    if on_trace:
        await on_trace(commander_trace)

    return TriageResponse(
        incident=IncidentSummary(
            id=str(incident_record.get("id")),
            title=incident_record.get("title", triage_report.title),
            severity=incident_record.get("severity", triage_report.severity),
            status=incident_record.get("status", "OPEN"),
            service_name=incident_record.get("service_name", triage_report.service_name),
            detected_at=incident_record.get("detected_at") or datetime.now(timezone.utc).isoformat(),
            resolved_at=None,
        ),
        triage={
            "error_signature": triage_report.error_signature,
            "root_cause_hypothesis": triage_report.root_cause_hypothesis,
        },
        mitigation=mitigation_plan,
        agent_traces=all_traces,
    )


async def resolve_incident_workflow(
    incident_id: str,
    root_cause: str,
    resolution_steps: str,
    team_id: str,
    client: Client,
) -> ResolveResponse:
    inc_res = (
        client.table("incidents")
        .select("id, title, status, service_id, service_name, severity, error_signature, detected_at, triage_json, mitigation_json")
        .eq("id", incident_id)
        .eq("team_id", team_id)
        .limit(1)
        .execute()
    )

    if not inc_res.data:
        raise ValueError("Incident not found or does not belong to team.")

    incident = inc_res.data[0]
    if incident.get("status") == "RESOLVED":
        raise AlreadyResolvedError
    return await run_scribe_agent(
        incident=incident,
        root_cause=redact_secrets(root_cause),
        resolution_steps=redact_secrets(resolution_steps),
        team_id=team_id,
        client=client,
    )
