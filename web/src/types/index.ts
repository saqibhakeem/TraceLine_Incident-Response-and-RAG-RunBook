export interface TeamStats {
  services_count: number;
  documents_count: number;
  open_incidents: number;
  avg_mttr_minutes: number;
}

export interface TeamMember {
  user_id: string;
  email: string;
  display_name: string;
  role: "leader" | "member";
  is_current_user: boolean;
  joined_at: string;
}

export interface TeamMeResponse {
  team_id: string;
  team_name: string;
  invite_code: string;
  member_count?: number;
  leader_email?: string | null;
  stats: TeamStats;
}

export interface Service {
  id: string;
  name: string;
  stack: string;
  sla_minutes: number;
  owner_email: string;
  team_id?: string;
  created_at?: string;
}

export interface DocumentItem {
  id: string;
  team_id: string;
  service_id: string | null;
  file_name: string;
  doc_type: "runbook" | "architecture" | "post_mortem";
  chunk_count: number;
  uploaded_at: string;
}

export interface DocumentChunk {
  id: string;
  document_id: string;
  team_id: string;
  service_name: string;
  doc_type: string;
  section_title: string;
  content: string;
}

export interface Citation {
  source_file: string;
  section_title: string;
  similarity: number;
}

export interface MitigationStep {
  step_number: number;
  action: string;
  command: string;
  citation?: Citation;
}

export interface PastIncidentMatch {
  incident_id: string;
  title: string;
  resolution_summary: string;
}

export interface AgentTrace {
  agent: string;
  tool: string;
  duration_ms: number;
  status: string;
}

export interface IncidentSummary {
  id: string;
  title: string;
  severity: "SEV-1" | "SEV-2" | "SEV-3" | "SEV-4";
  status: "OPEN" | "RESOLVED";
  service_name: string;
  detected_at: string;
  resolved_at?: string | null;
  mttr_minutes?: number | null;
  sla_breached?: boolean | null;
}

export interface IncidentEvent {
  id: string;
  incident_id: string;
  team_id: string;
  author_email: string;
  note: string;
  created_at: string;
}

export interface IncidentDetail extends IncidentSummary {
  team_id: string;
  service_id?: string | null;
  error_signature: string;
  raw_log: string;
  triage_json: {
    error_signature?: string;
    root_cause_hypothesis?: string;
  };
  mitigation_json: {
    runbook_found?: boolean;
    summary?: string;
    steps?: MitigationStep[];
    past_incident_matches?: PastIncidentMatch[];
  };
  agent_traces: AgentTrace[];
  postmortem_md?: string | null;
  mttr_minutes?: number | null;
  sla_breached?: boolean | null;
  events: IncidentEvent[];
}

export interface TriageResponse {
  incident: IncidentSummary;
  triage: {
    error_signature: string;
    root_cause_hypothesis: string;
  };
  mitigation: {
    runbook_found: boolean;
    summary: string;
    steps: MitigationStep[];
    past_incident_matches: PastIncidentMatch[];
  };
  agent_traces: AgentTrace[];
}

export interface ResolveResponse {
  incident_id: string;
  status: string;
  mttr_minutes: number;
  sla_breached: boolean;
  postmortem_md: string;
  indexed_chunks: number;
}
