import React, { useEffect, useState } from "react";
import {
  Upload,
  Server,
  FileText,
  Trash2,
  Eye,
  Plus,
  CheckCircle,
  AlertCircle,
  X,
  FileCode,
} from "lucide-react";
import { api } from "../lib/api";
import { useWorkspaceData } from "../context/WorkspaceDataContext";
import { DocumentItem, DocumentChunk } from "../types";

export const KnowledgeHub: React.FC = () => {
  const {
    services,
    documents,
    knowledgeLoading,
    hasLoadedKnowledge,
    refreshKnowledge,
    removeDocumentFromCache,
  } = useWorkspaceData();

  const [showAddService, setShowAddService] = useState(false);
  const [svcName, setSvcName] = useState("");
  const [svcStack, setSvcStack] = useState("");
  const [svcSla, setSvcSla] = useState(30);
  const [svcOwner, setSvcOwner] = useState("");
  const [serviceSaving, setServiceSaving] = useState(false);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadServiceId, setUploadServiceId] = useState("");
  const [uploadDocType, setUploadDocType] = useState<"runbook" | "architecture" | "post_mortem">("runbook");
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);
  const [chunksLoading, setChunksLoading] = useState(false);

  useEffect(() => {
    refreshKnowledge();
  }, [refreshKnowledge]);

  const handleCreateService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim()) return;

    setServiceSaving(true);
    try {
      await api.post("/services", {
        name: svcName.trim(),
        stack: svcStack.trim(),
        sla_minutes: svcSla,
        owner_email: svcOwner.trim(),
      });
      setSvcName("");
      setSvcStack("");
      setSvcOwner("");
      setShowAddService(false);
      await refreshKnowledge(true);
    } catch (err: any) {
      alert("Failed to create service: " + (err.response?.data?.detail || err.message));
    } finally {
      setServiceSaving(false);
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    setUploading(true);
    setUploadError(null);
    setUploadMessage(null);

    const formData = new FormData();
    formData.append("file", uploadFile);
    formData.append("doc_type", uploadDocType);
    if (uploadServiceId) {
      formData.append("service_id", uploadServiceId);
    }

    try {
      const res = await api.post("/documents/upload", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setUploadMessage(`Indexed ${res.data.chunk_count} chunks into pgvector.`);
      setUploadFile(null);
      await refreshKnowledge(true);
    } catch (err: any) {
      setUploadError(err.response?.data?.detail || err.message || "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDocument = async (id: string) => {
    if (!confirm("Are you sure you want to delete this document and all its indexed vector chunks?")) return;
    try {
      await api.delete(`/documents/${id}`);
      removeDocumentFromCache(id);
      if (selectedDoc?.id === id) {
        setSelectedDoc(null);
      }
    } catch (err: any) {
      alert("Delete failed: " + (err.response?.data?.detail || err.message));
    }
  };

  const handleViewChunks = async (doc: DocumentItem) => {
    setSelectedDoc(doc);
    setChunksLoading(true);
    try {
      const res = await api.get<DocumentChunk[]>(`/documents/${doc.id}/chunks`);
      setChunks(res.data);
    } catch (err: any) {
      alert("Failed to fetch chunks: " + (err.response?.data?.detail || err.message));
    } finally {
      setChunksLoading(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-6 space-y-6 flex-1">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
            Knowledge Hub &amp; Services
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Manage your service registry, SLA targets, and tenant-isolated runbooks (.md, .txt, .pdf).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddService(!showAddService)}
          className="px-3.5 py-2 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shrink-0"
        >
          <Plus size={14} />
          <span>{showAddService ? "Close Form" : "Register Service"}</span>
        </button>
      </div>

      {/* Inline Register Service Form */}
      {showAddService && (
        <form
          onSubmit={handleCreateService}
          className="p-6 rounded-xl bg-white border border-slate-200 shadow-xs space-y-4"
        >
          <h3 className="text-sm font-semibold tracking-tight text-[#0F172A]">
            Register New Service
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Service Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. postgres-primary"
                value={svcName}
                onChange={(e) => setSvcName(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] placeholder-slate-400 font-mono focus:outline-none focus:border-slate-900 focus:ring-0"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Tech Stack
              </label>
              <input
                type="text"
                placeholder="e.g. PostgreSQL 16"
                value={svcStack}
                onChange={(e) => setSvcStack(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                SLA Target (Minutes)
              </label>
              <input
                type="number"
                min={1}
                max={10080}
                required
                value={svcSla}
                onChange={(e) => setSvcSla(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] font-mono focus:outline-none focus:border-slate-900 focus:ring-0"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Owner Email
              </label>
              <input
                type="email"
                placeholder="oncall@acme.dev"
                value={svcOwner}
                onChange={(e) => setSvcOwner(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] placeholder-slate-400 focus:outline-none focus:border-slate-900 focus:ring-0"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={serviceSaving}
              className="px-4 py-2 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold disabled:opacity-50"
            >
              {serviceSaving ? "Saving..." : "Save Service"}
            </button>
          </div>
        </form>
      )}

      {/* Services Grid */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold tracking-tight text-[#0F172A] flex items-center gap-2">
          <Server size={15} className="text-[#475569]" />
          <span>Active Services ({services.length})</span>
        </h2>
        {knowledgeLoading && !hasLoadedKnowledge ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs space-y-2 animate-pulse"
              >
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-28 bg-slate-200 rounded" />
                  <div className="h-4 w-14 bg-slate-100 rounded" />
                </div>
                <div className="h-3 w-24 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : services.length === 0 ? (
          <div className="p-6 rounded-xl bg-white border border-slate-200 shadow-xs text-center text-xs text-[#64748B]">
            No services registered yet. Click Register Service above to add your infrastructure components.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {services.map((s) => (
              <div
                key={s.id}
                className="p-4 rounded-xl bg-white border border-slate-200 shadow-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#0F172A] truncate">
                    {s.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-[#F1F5F9] border border-slate-200 text-[#475569] shrink-0">
                    SLA {s.sla_minutes}m
                  </span>
                </div>
                <div className="text-xs text-[#475569]">
                  {s.stack || "General Stack"}
                </div>
                {s.owner_email && (
                  <div className="text-[11px] text-[#64748B] font-mono truncate">
                    {s.owner_email}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upload Document Zone */}
      <div className="p-6 rounded-xl bg-white border border-slate-200 shadow-xs space-y-4">
        <h2 className="text-sm font-semibold tracking-tight text-[#0F172A] flex items-center gap-2">
          <Upload size={15} className="text-[#475569]" />
          <span>Ingest Runbooks &amp; Architecture Documents</span>
        </h2>

        {uploadMessage && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
            <CheckCircle size={15} className="shrink-0" />
            <span>{uploadMessage}</span>
          </div>
        )}
        {uploadError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        <form onSubmit={handleUploadDocument} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                File (.md, .txt, .pdf)
              </label>
              <input
                type="file"
                required
                accept=".md,.txt,.pdf"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-[#475569] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-medium file:bg-[#F1F5F9] file:text-[#0F172A] hover:file:bg-slate-200/70"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Target Service
              </label>
              <select
                value={uploadServiceId}
                onChange={(e) => setUploadServiceId(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] focus:outline-none focus:border-slate-900 focus:ring-0"
              >
                <option value="">General / Shared Documentation</option>
                {services.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Document Type
              </label>
              <select
                value={uploadDocType}
                onChange={(e) => setUploadDocType(e.target.value as any)}
                className="w-full px-3 py-2 rounded-md bg-white border border-slate-300 text-xs text-[#0F172A] focus:outline-none focus:border-slate-900 focus:ring-0"
              >
                <option value="runbook">Runbook (Remediation Procedures)</option>
                <option value="architecture">Architecture (Topology &amp; Specs)</option>
                <option value="post_mortem">Post-Mortem (Past Incident Analysis)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={uploading || !uploadFile}
              className="px-4 py-2 rounded-md bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Upload size={13} />
              <span>{uploading ? "Chunking & Embedding..." : "Upload & Vectorize"}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Indexed Documents Table */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold tracking-tight text-[#0F172A] flex items-center gap-2">
          <FileText size={15} className="text-[#475569]" />
          <span>Indexed Documents ({documents.length})</span>
        </h2>

        {knowledgeLoading && !hasLoadedKnowledge ? (
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs p-6 space-y-3 animate-pulse">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0">
                <div className="h-3.5 w-48 bg-slate-200 rounded" />
                <div className="h-3.5 w-20 bg-slate-100 rounded" />
                <div className="h-3.5 w-16 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div className="p-8 rounded-xl bg-white border border-slate-200 shadow-xs text-center text-xs text-[#64748B]">
            No documents indexed. Upload .md or .pdf runbooks to enable grounded agent triage.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F1F5F9] text-[#475569] text-[11px] font-medium uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">File Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Vector Chunks</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-mono font-medium text-[#0F172A]">
                      <div className="flex items-center gap-2">
                        <FileCode size={14} className="text-[#64748B] shrink-0" />
                        <span className="truncate max-w-xs">{doc.file_name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-[#F1F5F9] border border-slate-200 text-[#475569]">
                        {doc.doc_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[#475569]">
                      {doc.chunk_count} chunks
                    </td>
                    <td className="px-4 py-3 font-mono text-[#64748B]">
                      {new Date(doc.uploaded_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleViewChunks(doc)}
                          className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[#0F172A] text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <Eye size={12} className="text-[#64748B]" />
                          <span>Chunks</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDocument(doc.id)}
                          className="px-2.5 py-1 rounded-md bg-red-50 border border-red-200 hover:bg-red-100/70 text-red-700 text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <Trash2 size={12} />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Slide-over Chunks Drawer */}
      {selectedDoc && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px] z-50 flex justify-end">
          <div className="w-full max-w-xl bg-white border-l border-slate-200 h-full p-6 flex flex-col gap-4 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold font-mono text-[#0F172A] truncate max-w-md">
                  {selectedDoc.file_name}
                </h3>
                <span className="text-[11px] font-mono text-[#64748B]">
                  {chunks.length} Vector Chunks (384-dimensional embeddings)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDoc(null)}
                className="text-[#64748B] hover:text-[#0F172A]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {chunksLoading ? (
                <div className="p-8 text-center text-xs text-[#64748B] font-mono">
                  Loading chunks...
                </div>
              ) : chunks.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B] font-mono">
                  No parsed chunks found.
                </div>
              ) : (
                chunks.map((c, i) => (
                  <div
                    key={c.id || i}
                    className="p-3.5 rounded-lg bg-[#F8FAFC] border border-slate-200 space-y-2"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[#2563EB] font-semibold">
                        Chunk #{i + 1}
                      </span>
                      <span className="text-[#64748B] truncate max-w-xs">
                        {c.section_title}
                      </span>
                    </div>
                    <pre className="text-xs text-[#0F172A] whitespace-pre-wrap font-mono leading-relaxed">
                      {c.content}
                    </pre>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
