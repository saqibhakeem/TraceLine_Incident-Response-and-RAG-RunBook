import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "./AuthContext";
import { Service, DocumentItem, IncidentSummary, TeamMember } from "../types";

export type IncidentFilter = "ALL" | "OPEN" | "RESOLVED";

interface WorkspaceDataContextType {
  services: Service[];
  documents: DocumentItem[];
  knowledgeLoading: boolean;
  hasLoadedKnowledge: boolean;
  knowledgeError: string | null;
  refreshKnowledge: (force?: boolean) => Promise<void>;
  removeDocumentFromCache: (id: string) => void;

  members: TeamMember[];
  membersLoading: boolean;
  hasLoadedMembers: boolean;
  refreshMembers: (force?: boolean) => Promise<void>;
  removeMemberFromCache: (userId: string) => void;

  getIncidents: (filter: IncidentFilter) => IncidentSummary[];
  incidentsLoading: boolean;
  hasLoadedIncidents: (filter: IncidentFilter) => boolean;
  incidentsError: string | null;
  refreshIncidents: (filter?: IncidentFilter, force?: boolean) => Promise<void>;
  invalidateIncidents: () => void;
}

const WorkspaceDataContext = createContext<WorkspaceDataContextType | undefined>(undefined);

export const WorkspaceDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeTeam } = useAuth();
  const teamId = activeTeam?.team_id ?? null;

  const [services, setServices] = useState<Service[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [knowledgeLoading, setKnowledgeLoading] = useState(false);
  const [hasLoadedKnowledge, setHasLoadedKnowledge] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState<string | null>(null);
  const [incidentsError, setIncidentsError] = useState<string | null>(null);
  const hasLoadedKnowledgeRef = useRef(false);

  const [incidentsByFilter, setIncidentsByFilter] = useState<Partial<Record<IncidentFilter, IncidentSummary[]>>>({});
  const [incidentsLoading, setIncidentsLoading] = useState(false);
  const incidentsByFilterRef = useRef<Partial<Record<IncidentFilter, IncidentSummary[]>>>({});

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [hasLoadedMembers, setHasLoadedMembers] = useState(false);
  const hasLoadedMembersRef = useRef(false);

  useEffect(() => {
    setServices([]);
    setDocuments([]);
    setHasLoadedKnowledge(false);
    hasLoadedKnowledgeRef.current = false;
    setIncidentsByFilter({});
    incidentsByFilterRef.current = {};
    setMembers([]);
    setHasLoadedMembers(false);
    hasLoadedMembersRef.current = false;
  }, [teamId]);

  const refreshKnowledge = useCallback(
    async (force = false) => {
      if (!teamId) return;
      const alreadyLoaded = hasLoadedKnowledgeRef.current;

      if (!alreadyLoaded || force) {
        if (!alreadyLoaded) {
          setKnowledgeLoading(true);
        }
        try {
          const [svcRes, docRes] = await Promise.all([
            api.get<Service[]>("/services"),
            api.get<DocumentItem[]>("/documents"),
          ]);
          setServices(svcRes.data);
          setDocuments(docRes.data);
          setHasLoadedKnowledge(true);
          hasLoadedKnowledgeRef.current = true;
          setKnowledgeError(null);
        } catch (err) {
          setKnowledgeError(formatApiError(err));
        } finally {
          setKnowledgeLoading(false);
        }
      }
    },
    [teamId]
  );

  const removeDocumentFromCache = useCallback((id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const refreshMembers = useCallback(
    async (force = false) => {
      if (!teamId) return;
      const alreadyLoaded = hasLoadedMembersRef.current;
      if (alreadyLoaded && !force) return;

      if (!alreadyLoaded) {
        setMembersLoading(true);
      }
      try {
        const res = await api.get<TeamMember[]>("/teams/me/members");
        setMembers(res.data);
        setHasLoadedMembers(true);
        hasLoadedMembersRef.current = true;
      } catch (err) {
        console.error("Failed to fetch team members", err);
      } finally {
        setMembersLoading(false);
      }
    },
    [teamId]
  );

  const removeMemberFromCache = useCallback((userId: string) => {
    setMembers((prev) => prev.filter((m) => m.user_id !== userId));
  }, []);

  const refreshIncidents = useCallback(
    async (filter: IncidentFilter = "ALL", force = false) => {
      if (!teamId) return;
      const alreadyCached = incidentsByFilterRef.current[filter] !== undefined;
      if (alreadyCached && !force) return;

      const param = filter === "ALL" ? "" : `?status=${filter}`;
      if (!alreadyCached) {
        setIncidentsLoading(true);
      }
      try {
        const res = await api.get<IncidentSummary[]>(`/incidents${param}`);
        incidentsByFilterRef.current = { ...incidentsByFilterRef.current, [filter]: res.data };
        setIncidentsByFilter(incidentsByFilterRef.current);
        setIncidentsError(null);
      } catch (err) {
        setIncidentsError(formatApiError(err));
      } finally {
        setIncidentsLoading(false);
      }
    },
    [teamId]
  );

  const invalidateIncidents = useCallback(() => {
    incidentsByFilterRef.current = {};
    setIncidentsByFilter({});
  }, []);

  const getIncidents = useCallback(
    (filter: IncidentFilter) => incidentsByFilter[filter] ?? [],
    [incidentsByFilter]
  );

  const hasLoadedIncidents = useCallback(
    (filter: IncidentFilter) => incidentsByFilter[filter] !== undefined,
    [incidentsByFilter]
  );

  return (
    <WorkspaceDataContext.Provider
      value={{
        services,
        documents,
        knowledgeLoading,
        hasLoadedKnowledge,
        knowledgeError,
        refreshKnowledge,
        removeDocumentFromCache,
        members,
        membersLoading,
        hasLoadedMembers,
        refreshMembers,
        removeMemberFromCache,
        getIncidents,
        incidentsLoading,
        hasLoadedIncidents,
        incidentsError,
        refreshIncidents,
        invalidateIncidents,
      }}
    >
      {children}
    </WorkspaceDataContext.Provider>
  );
};

export const useWorkspaceData = () => {
  const ctx = useContext(WorkspaceDataContext);
  if (!ctx) {
    throw new Error("useWorkspaceData must be used within a WorkspaceDataProvider");
  }
  return ctx;
};
