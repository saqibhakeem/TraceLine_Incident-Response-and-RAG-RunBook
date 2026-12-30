import asyncio
import json
import logging
from typing import AsyncGenerator, List, Optional, Set
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from supabase import Client

from app.agents.groq_client import AILimitError
from app.agents.orchestrator import AlreadyResolvedError, resolve_incident_workflow, triage_and_mitigate
from app.core.auth import get_current_tenant
from app.core.database import get_supabase_client
from app.core.rate_limit import rate_limit_by_user
from app.core.redact import redact_secrets
from app.schemas.auth import TenantContext
from app.schemas.incident import (
    AgentTrace,
    IncidentDetailResponse,
    IncidentEventCreate,
    IncidentEventResponse,
    IncidentSummary,
    ResolveRequest,
    ResolveResponse,
    TriageRequest,
    TriageResponse,
)

router = APIRouter(prefix="/incidents", tags=["incidents"])
logger = logging.getLogger(__name__)
_running: Set[asyncio.Task] = set()

AI_LIMIT_MESSAGE = "The AI service has reached its usage limit. Your log was not saved. Try again in a few minutes."
KEEP_ALIVE_SECONDS = 15
MAX_LISTED = 200
TRIAGE_FAILED_MESSAGE = "Triage could not finish. Try again, and check the server log if it keeps failing."


@router.post(
    "/triage",
    response_model=TriageResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_by_user(max_requests=12, window_seconds=60))],
)
async def triage_incident(
    payload: TriageRequest,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> TriageResponse:
    try:
        return await triage_and_mitigate(
            raw_log=payload.raw_log,
            team_id=tenant.team_id,
            client=client,
            service_id_hint=payload.service_id,
            author_email=tenant.email,
        )
    except AILimitError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=AI_LIMIT_MESSAGE)
    except Exception:
        logger.exception("Triage failed")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=TRIAGE_FAILED_MESSAGE)


@router.post(
    "/triage/stream",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit_by_user(max_requests=12, window_seconds=60))],
)
async def triage_incident_stream(
    payload: TriageRequest,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> StreamingResponse:
    queue: asyncio.Queue[Optional[str]] = asyncio.Queue()

    async def on_trace(trace: AgentTrace) -> None:
        event = json.dumps({"type": "trace", "trace": trace.model_dump()})
        await queue.put(f"data: {event}\n\n")

    async def run_pipeline() -> None:
        try:
            result = await triage_and_mitigate(
                raw_log=payload.raw_log,
                team_id=tenant.team_id,
                client=client,
                service_id_hint=payload.service_id,
                author_email=tenant.email,
                on_trace=on_trace,
            )
            event = json.dumps({"type": "result", "data": result.model_dump()})
            await queue.put(f"data: {event}\n\n")
        except Exception as exc:
            limited = isinstance(exc, AILimitError)
            if not limited:
                logger.exception("Triage failed")
            event = json.dumps({"type": "error", "detail": AI_LIMIT_MESSAGE if limited else TRIAGE_FAILED_MESSAGE})
            await queue.put(f"data: {event}\n\n")
        finally:
            await queue.put(None)

    # Keep a reference, or Python may discard the task before it finishes
    task = asyncio.create_task(run_pipeline())
    _running.add(task)
    task.add_done_callback(_running.discard)

    async def event_generator() -> AsyncGenerator[str, None]:
        while True:
            try:
                item = await asyncio.wait_for(queue.get(), KEEP_ALIVE_SECONDS)
            except asyncio.TimeoutError:
                yield ": still working\n\n"
                continue
            if item is None:
                break
            yield item

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("", response_model=List[IncidentSummary], status_code=status.HTTP_200_OK)
async def list_incidents(
    status_filter: Optional[str] = Query(None, alias="status"),
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> List[IncidentSummary]:
    query = (
        client.table("incidents")
        .select("id, title, severity, status, service_name, detected_at, resolved_at, mttr_minutes, sla_breached")
        .eq("team_id", tenant.team_id)
    )

    if status_filter:
        query = query.eq("status", status_filter.upper())

    res = query.order("detected_at", desc=True).limit(MAX_LISTED).execute()
    incidents = res.data or []

    return [
        IncidentSummary(
            id=i["id"],
            title=i["title"],
            severity=i["severity"],
            status=i["status"],
            service_name=i.get("service_name", "general"),
            detected_at=i["detected_at"],
            resolved_at=i.get("resolved_at"),
            mttr_minutes=i.get("mttr_minutes"),
            sla_breached=i.get("sla_breached"),
        )
        for i in incidents
    ]


@router.get("/{incident_id}", response_model=IncidentDetailResponse, status_code=status.HTTP_200_OK)
async def get_incident_detail(
    incident_id: str,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> IncidentDetailResponse:
    inc_res = (
        client.table("incidents")
        .select("*")
        .eq("id", incident_id)
        .eq("team_id", tenant.team_id)
        .limit(1)
        .execute()
    )

    if not inc_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )

    inc = inc_res.data[0]

    events_res = (
        client.table("incident_events")
        .select("id, incident_id, team_id, author_email, note, created_at")
        .eq("incident_id", incident_id)
        .eq("team_id", tenant.team_id)
        .order("created_at")
        .execute()
    )

    events_data = events_res.data or []
    events = [
        IncidentEventResponse(
            id=e["id"],
            incident_id=e["incident_id"],
            team_id=e["team_id"],
            author_email=e.get("author_email", ""),
            note=e["note"],
            created_at=e.get("created_at") or "",
        )
        for e in events_data
    ]

    return IncidentDetailResponse(
        id=inc["id"],
        team_id=inc["team_id"],
        service_id=inc.get("service_id"),
        service_name=inc.get("service_name", "general"),
        title=inc["title"],
        severity=inc["severity"],
        status=inc["status"],
        error_signature=inc.get("error_signature", ""),
        raw_log=inc.get("raw_log", ""),
        triage_json=inc.get("triage_json") or {},
        mitigation_json=inc.get("mitigation_json") or {},
        agent_traces=inc.get("agent_traces") or [],
        postmortem_md=inc.get("postmortem_md"),
        mttr_minutes=inc.get("mttr_minutes"),
        sla_breached=inc.get("sla_breached"),
        detected_at=inc.get("detected_at") or "",
        resolved_at=inc.get("resolved_at"),
        events=events,
    )


@router.post("/{incident_id}/events", response_model=IncidentEventResponse, status_code=status.HTTP_201_CREATED)
async def add_incident_event(
    incident_id: str,
    payload: IncidentEventCreate,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> IncidentEventResponse:
    inc_res = (
        client.table("incidents")
        .select("id")
        .eq("id", incident_id)
        .eq("team_id", tenant.team_id)
        .limit(1)
        .execute()
    )

    if not inc_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Incident not found.",
        )

    res = (
        client.table("incident_events")
        .insert({
            "incident_id": incident_id,
            "team_id": tenant.team_id,
            "author_email": tenant.email or "engineer@traceline.dev",
            "note": redact_secrets(payload.note.strip()),
        })
        .execute()
    )

    if not res.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to record timeline event.",
        )

    created = res.data[0]
    return IncidentEventResponse(
        id=created["id"],
        incident_id=created["incident_id"],
        team_id=created["team_id"],
        author_email=created.get("author_email", ""),
        note=created["note"],
        created_at=created.get("created_at", ""),
    )


@router.post(
    "/{incident_id}/resolve",
    response_model=ResolveResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit_by_user(max_requests=12, window_seconds=60))],
)
async def resolve_incident(
    incident_id: str,
    payload: ResolveRequest,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> ResolveResponse:
    try:
        return await resolve_incident_workflow(
            incident_id=incident_id,
            root_cause=payload.root_cause,
            resolution_steps=payload.resolution_steps,
            team_id=tenant.team_id,
            client=client,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        )
    except AlreadyResolvedError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This incident is already resolved.")
    except Exception:
        logger.exception("Resolve failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="The incident could not be resolved. Try again in a minute.",
        )
