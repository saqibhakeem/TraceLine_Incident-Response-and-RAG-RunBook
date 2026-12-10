from datetime import datetime, timezone
from typing import Any, Dict
from supabase import Client

from app.agents.groq_client import execute_groq_completion
from app.core.config import settings
from app.schemas.incident import ResolveResponse
from app.tools.metrics_tools import calculate_sla_and_mttr
from app.tools.rag_tools import finalize_and_index_postmortem

POSTMORTEM_PROMPT = """You are the Post-Mortem Scribe Agent for TraceLine.
Your role is to write a concise, high-signal, blame-free post-mortem in Markdown format (300 to 450 words total) based on the incident timeline, triage findings, root cause, and remediation steps.

Structure the Markdown with:
# Incident Post-Mortem: <Title>
## Executive Summary
## Incident Timeline & SLA Metrics
## Root Cause Analysis
## Remediation Steps Executed
## Action Items & Preventive Measures
"""


async def run_scribe_agent(
    incident: Dict[str, Any],
    root_cause: str,
    resolution_steps: str,
    team_id: str,
    client: Client,
) -> ResolveResponse:
    incident_id = str(incident["id"])
    title = incident.get("title", "Service Outage")
    detected_at = incident.get("detected_at") or datetime.now(timezone.utc).isoformat()
    service_name = incident.get("service_name", "general")

    # Fetch SLA target for service if available
    sla_minutes = 30
    service_id = incident.get("service_id")
    if service_id:
        svc_res = client.table("services").select("sla_minutes").eq("id", service_id).limit(1).execute()
        if svc_res.data:
            sla_minutes = int(svc_res.data[0].get("sla_minutes", 30))

    metrics = calculate_sla_and_mttr(
        detected_at_str=detected_at,
        sla_minutes=sla_minutes,
    )
    mttr = metrics["mttr_minutes"]
    breached = metrics["sla_breached"]

    prompt_content = f"""Incident Details:
Title: {title}
Service: {service_name}
Severity: {incident.get('severity', 'SEV-2')}
Detected At: {detected_at}
MTTR: {mttr} minutes
SLA Target: {sla_minutes} minutes
SLA Breached: {breached}
Root Cause: {root_cause}
Resolution Steps Executed: {resolution_steps}
Error Signature: {incident.get('error_signature', '')}
Triage Hypothesis: {(incident.get('triage_json') or {}).get('root_cause_hypothesis', '')}

Generate a clear, professional SRE post-mortem in Markdown format."""

    try:
        completion = await execute_groq_completion(
            messages=[
                {"role": "system", "content": POSTMORTEM_PROMPT},
                {"role": "user", "content": prompt_content},
            ],
            model=settings.GROQ_REASONING_MODEL,
            max_tokens=3000,
        )
        postmortem_md = completion.choices[0].message.content or ""
    except Exception:
        postmortem_md = f"""# Incident Post-Mortem: {title}

## Executive Summary
Incident detected at {detected_at} on service {service_name}.

## Incident Timeline & SLA Metrics
- Detected: {detected_at}
- MTTR: {mttr} minutes
- SLA Target: {sla_minutes} minutes
- SLA Breached: {breached}

## Root Cause Analysis
{root_cause}

## Remediation Steps Executed
{resolution_steps}

## Action Items & Preventive Measures
- Update health checks and monitors for {service_name}.
"""

    indexed_chunks = await finalize_and_index_postmortem(
        client=client,
        team_id=team_id,
        incident_id=incident_id,
        postmortem_md=postmortem_md,
        mttr_minutes=mttr,
        sla_breached=breached,
        service_name=service_name,
    )

    return ResolveResponse(
        incident_id=incident_id,
        status="RESOLVED",
        mttr_minutes=mttr,
        sla_breached=breached,
        postmortem_md=postmortem_md,
        indexed_chunks=indexed_chunks,
    )
