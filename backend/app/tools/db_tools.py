import re
from typing import Any, Dict, List, Optional, Set
from supabase import Client


def lookup_service_registry(
    client: Client,
    team_id: str,
    service_keyword: str = "",
) -> List[Dict[str, Any]]:
    res = (
        client.table("services")
        .select("id, name, stack, sla_minutes, owner_email")
        .eq("team_id", team_id)
        .execute()
    )

    services = res.data or []
    if not service_keyword:
        return services

    kw = service_keyword.lower().strip()
    matched = [
        s for s in services
        if kw in s.get("name", "").lower() or kw in s.get("stack", "").lower()
    ]
    return matched if matched else services


COMMON_WORDS = {"error", "failed", "failure", "service", "incident", "alert", "the", "and", "for", "with", "from", "not", "was", "are"}


def _words(text: str) -> Set[str]:
    return {w for w in re.findall(r"[a-z]{3,}", text.lower()) if w not in COMMON_WORDS}


def query_past_incidents(
    client: Client,
    team_id: str,
    service_name: Optional[str] = None,
    error_signature: Optional[str] = None,
) -> List[Dict[str, Any]]:
    query = (
        client.table("incidents")
        .select("id, title, service_name, error_signature, mitigation_json, postmortem_md")
        .eq("team_id", team_id)
        .eq("status", "RESOLVED")
        .order("detected_at", desc=True)
        .limit(50)
    )

    if service_name:
        query = query.eq("service_name", service_name)

    res = query.execute()
    incidents = res.data or []

    wanted = _words(error_signature or "")
    if wanted:
        scored = [(len(wanted & _words(f"{i['title']} {i.get('error_signature') or ''}")), i) for i in incidents]
        needed = 2 if len(wanted) > 2 else 1
        incidents = [i for score, i in sorted(scored, key=lambda pair: -pair[0]) if score >= needed]

    matches: List[Dict[str, Any]] = []
    for inc in incidents[:3]:
        mitigation = inc.get("mitigation_json") or {}
        summary = mitigation.get("summary")
        if not summary:
            postmortem = inc.get("postmortem_md") or ""
            summary = postmortem[:250].replace("\n", " ").strip() if postmortem else "Resolved past incident."

        matches.append({
            "incident_id": inc["id"],
            "title": inc["title"],
            "service_name": inc.get("service_name", "general"),
            "resolution_summary": summary,
        })

    return matches


def create_incident_record(
    client: Client,
    team_id: str,
    service_id: Optional[str],
    service_name: str,
    title: str,
    severity: str,
    error_signature: str,
    raw_log: str,
    triage_json: Dict[str, Any],
    mitigation_json: Dict[str, Any],
    agent_traces: List[Dict[str, Any]],
    author_email: str = "system@traceline.dev",
) -> Dict[str, Any]:
    from datetime import datetime, timezone
    incident_data = {
        "team_id": team_id,
        "service_id": service_id,
        "service_name": service_name,
        "title": title,
        "severity": severity,
        "status": "OPEN",
        "error_signature": error_signature,
        "raw_log": raw_log,
        "triage_json": triage_json,
        "mitigation_json": mitigation_json,
        "agent_traces": agent_traces,
        "detected_at": datetime.now(timezone.utc).isoformat(),
    }

    res = client.table("incidents").insert(incident_data).execute()
    created = res.data[0] if res.data else incident_data
    incident_id = created.get("id")

    if incident_id:
        from datetime import datetime, timezone
        client.table("incident_events").insert({
            "incident_id": incident_id,
            "team_id": team_id,
            "author_email": author_email,
            "note": f"Incident detected and triaged as {severity} for {service_name}.",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }).execute()

    return created
