from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class TriageRequest(BaseModel):
    raw_log: str = Field(..., min_length=5, max_length=400_000)
    service_id: Optional[str] = None


class IncidentSummary(BaseModel):
    id: str
    title: str
    severity: str
    status: str
    service_name: str
    detected_at: str
    resolved_at: Optional[str] = None
    mttr_minutes: Optional[float] = None
    sla_breached: Optional[bool] = None


class Citation(BaseModel):
    source_file: str
    section_title: str
    similarity: float


class MitigationStep(BaseModel):
    step_number: int
    action: str
    command: str = ""
    citation: Optional[Citation] = None


class PastIncidentMatch(BaseModel):
    incident_id: str
    title: str
    resolution_summary: str


class TriageReport(BaseModel):
    service_id: Optional[str] = None
    service_name: str = "general"
    title: str
    severity: str = "SEV-2"
    error_signature: str
    root_cause_hypothesis: str
    rag_queries: List[str] = Field(default_factory=list)


class MitigationPlan(BaseModel):
    runbook_found: bool = False
    summary: str
    steps: List[MitigationStep] = Field(default_factory=list)
    past_incident_matches: List[PastIncidentMatch] = Field(default_factory=list)


class AgentTrace(BaseModel):
    agent: str
    tool: str
    duration_ms: int
    status: str


class TriageResponse(BaseModel):
    incident: IncidentSummary
    triage: Dict[str, Any]
    mitigation: MitigationPlan
    agent_traces: List[AgentTrace]


class IncidentEventCreate(BaseModel):
    note: str = Field(..., min_length=1, max_length=4000)


class IncidentEventResponse(BaseModel):
    id: str
    incident_id: str
    team_id: str
    author_email: str
    note: str
    created_at: str


class IncidentDetailResponse(BaseModel):
    id: str
    team_id: str
    service_id: Optional[str] = None
    service_name: str
    title: str
    severity: str
    status: str
    error_signature: str = ""
    raw_log: str = ""
    triage_json: Dict[str, Any] = Field(default_factory=dict)
    mitigation_json: Dict[str, Any] = Field(default_factory=dict)
    agent_traces: List[Dict[str, Any]] = Field(default_factory=list)
    postmortem_md: Optional[str] = None
    mttr_minutes: Optional[float] = None
    sla_breached: Optional[bool] = None
    detected_at: str
    resolved_at: Optional[str] = None
    events: List[IncidentEventResponse] = Field(default_factory=list)


class ResolveRequest(BaseModel):
    root_cause: str = Field(..., min_length=5, max_length=8000)
    resolution_steps: str = Field(..., min_length=5, max_length=8000)


class ResolveResponse(BaseModel):
    incident_id: str
    status: str = "RESOLVED"
    mttr_minutes: float
    sla_breached: bool
    postmortem_md: str
    indexed_chunks: int
