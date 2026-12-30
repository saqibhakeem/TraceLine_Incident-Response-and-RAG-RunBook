import React, { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, formatApiError } from "../lib/api";
import { DocumentChunk, DocumentItem } from "../types";
import { Dialog, ErrorNote } from "./Dialog";
import { Skeleton } from "./ui";

interface DocumentViewerProps {
  document: DocumentItem;
  section?: string;
  onClose: () => void;
}

// Sections are stored with a "Service | Doc | Section" line on top, which readers do not need
const withoutHeader = (text: string) => text.replace(/^Service:.*\| Section:.*\n+/, "");

export const DocumentViewer: React.FC<DocumentViewerProps> = ({ document, section, onClose }) => {
  const [chunks, setChunks] = useState<DocumentChunk[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const target = useRef<HTMLElement>(null);

  const load = useCallback(() => {
    setError(null);
    api
      .get<DocumentChunk[]>(`/documents/${document.id}/chunks`)
      .then((res) => setChunks(res.data))
      .catch((err) => setError(formatApiError(err)));
  }, [document.id]);

  useEffect(load, [load]);
  useEffect(() => {
    target.current?.scrollIntoView({ block: "start" });
  }, [chunks]);

  const cited = chunks?.findIndex((c) => c.section_title === section) ?? -1;

  return (
    <Dialog
      drawer
      width="max-w-2xl"
      title={document.file_name}
      subtitle={section ? `Cited section: ${section}` : "Split into sections, as TraceLine reads it"}
      onClose={onClose}
    >
      <div tabIndex={0} className="flex-1 overflow-y-auto -mx-4 px-4 sm:-mx-6 sm:px-6">
        {error ? (
          <ErrorNote onRetry={load}>{error}</ErrorNote>
        ) : !chunks ? (
          <Skeleton />
        ) : (
          <div className="space-y-4 pb-6">
            {chunks.map((chunk, i) => (
              <section
                key={chunk.id}
                ref={i === cited ? target : undefined}
                className={`rounded-lg p-4 scroll-mt-1 ${section && chunk.section_title === section ? "bg-link-soft ring-1 ring-link-line" : "bg-sunken"}`}
              >
                <h3 className="font-semibold mb-2">{chunk.section_title}</h3>
                {document.file_name.endsWith(".md") ? (
                  <div className="report">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{withoutHeader(chunk.content)}</ReactMarkdown>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed text-ink-soft">{withoutHeader(chunk.content)}</p>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
};
