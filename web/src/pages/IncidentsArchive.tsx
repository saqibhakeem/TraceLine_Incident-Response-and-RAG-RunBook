import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, X, ExternalLink } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api } from "../lib/api";
import { downloadPostmortemMarkdown, downloadPostmortemPdf } from "../lib/exportPostmortem";
import { useWorkspaceData, IncidentFilter } from "../context/WorkspaceDataContext";
import { IncidentSummary, IncidentDetail } from "../types";

function getSeverityBadgeClass(severity: string): string {
  switch (severity) {
    case "SEV-1":
      return "bg-red-50 text-red-700 border-red-200";
    case "SEV-2":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "SEV-3":
      return "bg-amber-50 text-amber-700 border-amber-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export const IncidentsArchive: React.FC = () => {
  const navigate = useNavigate();
  const {
    getIncidents,
    incidentsLoading,
    hasLoadedIncidents,
    refreshIncidents,
  } = useWorkspaceData();
  const [filter, setFilter] = useState<IncidentFilter>("ALL");

  const [selectedIncident, setSelectedIncident] = useState<IncidentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    refreshIncidents(filter);
  }, [filter, refreshIncidents]);

  const incidents = getIncidents(filter);
  const showSkeleton = incidentsLoading && !hasLoadedIncidents(filter);

  const totalCount = incidents.length;
  const openCount = incidents.filter((i) => i.status === "OPEN").length;
  const resolvedList = incidents.filter((i) => i.status === "RESOLVED");
  const slaMeasured = resolvedList.filter((i) => i.sla_breached !== null && i.sla_breached !== undefined);
  const slaPassedCount = slaMeasured.filter((i) => i.sla_breached === false).length;
  const slaComplianceLabel =
    slaMeasured.length === 0
      ? "--"
      : `${Math.round((slaPassedCount / slaMeasured.length) * 100)}%`;

  const handleRowClick = async (inc: IncidentSummary) => {
    if (inc.status === "OPEN") {
      navigate(`/war-room?incident=${inc.id}`);
    } else {
      setDetailLoading(true);
      try {
        const res = await api.get<IncidentDetail>(`/incidents/${inc.id}`);
        setSelectedIncident(res.data);
      } catch (err: any) {
        alert("Failed to load details: " + (err.response?.data?.detail || err.message));
      } finally {
        setDetailLoading(false);
      }
    }
  };

  const handleDownloadMarkdown = () => {
    if (!selectedIncident?.postmortem_md) return;
    downloadPostmortemMarkdown(selectedIncident.postmortem_md, selectedIncident.id);
  };

  const handleDownloadPdf = () => {
    if (!selectedIncident?.postmortem_md) return;
    downloadPostmortemPdf(selectedIncident.postmortem_md, {
      incidentId: selectedIncident.id,
      title: selectedIncident.title,
      serviceName: selectedIncident.service_name,
      mttrMinutes: selectedIncident.mttr_minutes,
      slaBreached: selectedIncident.sla_breached,
    });
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-6 space-y-6 flex-1">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
          Incidents Archive &amp; Post-Mortems
        </h1>
        <p className="text-xs text-[#64748B] mt-1">
          Audit operational incidents, inspect published root-cause reports, and review SLA metrics.
        </p>
      </div>

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1">
          <span className="text-xs font-medium text-[#64748B]">Total Logged</span>
          <div className="text-2xl font-semibold font-mono text-[#0F172A]">
            {totalCount}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1">
          <span className="text-xs font-medium text-[#64748B]">Active Incidents</span>
          <div className="text-2xl font-semibold font-mono text-amber-600">
            {openCount}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1">
          <span className="text-xs font-medium text-[#64748B]">Resolved</span>
          <div className="text-2xl font-semibold font-mono text-emerald-600">
            {resolvedList.length}
          </div>
        </div>

        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1">
          <span className="text-xs font-medium text-[#64748B]">SLA Compliance</span>
          <div className="text-2xl font-semibold font-mono text-[#0F172A]">
            {slaComplianceLabel}
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex items-center p-1 rounded-lg bg-[#F1F5F9] border border-slate-200">
        {(["ALL", "OPEN", "RESOLVED"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              filter === tab
                ? "bg-white text-[#0F172A] shadow-xs font-semibold"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Incidents Table */}
      {showSkeleton ? (
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs p-6 space-y-3 animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-0">
              <div className="flex items-center gap-3">
                <div className="h-5 w-12 bg-slate-200 rounded" />
                <div className="h-3.5 w-64 bg-slate-200 rounded" />
              </div>
              <div className="h-3.5 w-24 bg-slate-100 rounded" />
              <div className="h-5 w-16 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : incidents.length === 0 ? (
        <div className="p-8 rounded-xl bg-white border border-slate-200 shadow-xs text-center text-xs text-[#64748B]">
          No incidents found under {filter} filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F1F5F9] text-[#475569] text-[11px] font-medium uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Incident Title</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Detected</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {incidents.map((inc) => (
                <tr
                  key={inc.id}
                  onClick={() => handleRowClick(inc)}
                  className="hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${getSeverityBadgeClass(
                        inc.severity
                      )}`}
                    >
                      {inc.severity}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-[#0F172A] max-w-sm truncate">
                    {inc.title}
                  </td>
                  <td className="px-4 py-3 font-mono text-[#475569]">
                    {inc.service_name}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold border ${
                        inc.status === "RESOLVED"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-700 border-amber-200"
                      }`}
                    >
                      {inc.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[#64748B]">
                    {new Date(inc.detected_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {inc.status === "OPEN" ? (
                      <span className="text-[#2563EB] inline-flex items-center gap-1 hover:underline text-[11px] font-medium">
                        <span>Open War Room</span>
                        <ExternalLink size={12} />
                      </span>
                    ) : (
                      <span className="text-[#475569] inline-flex items-center gap-1 text-[11px] font-medium">
                        <span>View Post-Mortem</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Post-Mortem Drawer */}
      {selectedIncident && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px] z-50 flex justify-end">
          <div className="w-full max-w-2xl bg-white border-l border-slate-200 h-full p-6 flex flex-col gap-4 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <span className="text-[11px] font-mono font-semibold text-emerald-700 uppercase tracking-wider">
                  Post-Mortem Report
                </span>
                <h3 className="text-base font-semibold tracking-tight text-[#0F172A] truncate max-w-md mt-0.5">
                  {selectedIncident.title}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadMarkdown}
                  title="Download report as .md"
                  className="px-3 py-1.5 rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-xs font-medium text-[#0F172A] flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>.md</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  title="Download report as .pdf"
                  className="px-3 py-1.5 rounded-md bg-[#18181B] hover:bg-[#27272A] text-xs font-medium text-white flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>.pdf</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIncident(null)}
                  className="text-[#64748B] hover:text-[#0F172A]"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-5 text-xs font-mono text-[#64748B] pb-3 border-b border-slate-200">
              <span>
                Service:{" "}
                <strong className="text-[#0F172A]">
                  {selectedIncident.service_name}
                </strong>
              </span>
              <span>
                MTTR:{" "}
                <strong className="text-[#0F172A]">
                  {selectedIncident.mttr_minutes ?? "N/A"}m
                </strong>
              </span>
              <span>
                SLA:{" "}
                <strong
                  className={
                    selectedIncident.sla_breached
                      ? "text-red-700"
                      : "text-emerald-700"
                  }
                >
                  {selectedIncident.sla_breached ? "Breached" : "Passed"}
                </strong>
              </span>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              {detailLoading ? (
                <div className="p-8 text-center text-xs text-[#64748B] font-mono">
                  Loading report...
                </div>
              ) : selectedIncident.postmortem_md ? (
                <div className="prose prose-slate max-w-none">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{selectedIncident.postmortem_md}</ReactMarkdown>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  No post-mortem was generated for this record.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
