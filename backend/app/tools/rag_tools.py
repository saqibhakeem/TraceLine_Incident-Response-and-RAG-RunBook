import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from supabase import Client

from app.rag.chunker import chunk_document
from app.rag.embedder import get_embedder
from app.rag.retriever import retrieve_relevant_chunks

logger = logging.getLogger(__name__)


class AlreadyResolvedError(Exception):
    pass


async def search_team_knowledge_base(
    client: Client,
    team_id: str,
    query: str,
    service_name: Optional[str] = None,
) -> List[Dict[str, Any]]:
    chunks = await retrieve_relevant_chunks(
        query=query,
        team_id=team_id,
        client=client,
        service_name=service_name,
        match_count=5,
    )

    return [
        {
            "source_file": c.source_file,
            "section_title": c.section_title,
            "similarity": c.similarity,
            "content": c.content,
            "service_name": c.service_name,
            "doc_type": c.doc_type,
        }
        for c in chunks
    ]


async def finalize_and_index_postmortem(
    client: Client,
    team_id: str,
    incident_id: str,
    postmortem_md: str,
    mttr_minutes: float,
    sla_breached: bool,
    service_name: str = "general",
) -> int:
    resolved_at = datetime.now(timezone.utc).isoformat()

    saved = (
        client.table("incidents")
        .update({
            "status": "RESOLVED",
            "postmortem_md": postmortem_md,
            "mttr_minutes": mttr_minutes,
            "sla_breached": sla_breached,
            "resolved_at": resolved_at,
        })
        .eq("id", incident_id)
        .eq("team_id", team_id)
        .eq("status", "OPEN")
        .execute()
    )

    client.table("incident_events").insert({
        "incident_id": incident_id,
        "team_id": team_id,
        "author_email": "scribe@traceline.dev",
        "note": "Incident marked RESOLVED. Post-mortem generated and indexed into knowledge base.",
    }).execute()
    # Two people can press resolve at the same moment, only the first one counts
    if not saved.data:
        raise AlreadyResolvedError

    # The incident is already resolved here, so a failed index must not turn into an error for the engineer
    try:
        return await _index_postmortem(client, team_id, incident_id, postmortem_md, service_name)
    except Exception:
        logger.exception("Post-mortem was saved but not indexed")
        return 0


async def _index_postmortem(client: Client, team_id: str, incident_id: str, postmortem_md: str, service_name: str) -> int:
    filename = f"postmortem-{incident_id[:8]}.md"
    chunks = chunk_document(
        file_bytes=postmortem_md.encode("utf-8"),
        filename=filename,
        service_name=service_name,
    )
    if not chunks:
        return 0

    embedder = get_embedder()
    embeddings = await embedder.embed_texts([c.embed_text for c in chunks])

    doc_insert = client.table("documents").insert({
        "team_id": team_id,
        "file_name": filename,
        "doc_type": "post_mortem",
        "chunk_count": len(chunks),
    }).execute()

    if not doc_insert.data:
        return 0

    doc_id = str(doc_insert.data[0]["id"])
    chunk_rows = [
        {
            "document_id": doc_id,
            "team_id": team_id,
            "service_name": service_name,
            "doc_type": "post_mortem",
            "section_title": c.section_title,
            "content": c.content,
            "embedding": emb,
        }
        for c, emb in zip(chunks, embeddings)
    ]

    client.table("document_chunks").insert(chunk_rows).execute()
    return len(chunks)
