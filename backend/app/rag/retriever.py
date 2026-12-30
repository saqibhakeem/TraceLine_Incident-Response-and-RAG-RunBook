from dataclasses import dataclass
from typing import Any, Dict, List, Optional
from supabase import Client

from app.rag.embedder import get_embedder

# Measured with scripts/check_threshold.py on bge-small-en-v1.5. Unrelated incidents score up to
# about 0.69 with this model, so 0.45 let every one of them through. Measure again if the model changes.
SIMILARITY_THRESHOLD = 0.70


@dataclass
class RetrievedChunk:
    id: str
    document_id: str
    service_name: str
    doc_type: str
    section_title: str
    content: str
    similarity: float
    source_file: str


async def retrieve_relevant_chunks(
    query: str,
    team_id: str,
    client: Client,
    service_name: Optional[str] = None,
    match_count: int = 5,
) -> List[RetrievedChunk]:
    embedder = get_embedder()
    query_vector = await embedder.embed_query(query)

    params: Dict[str, Any] = {
        "query_embedding": query_vector,
        "filter_team_id": team_id,
        "match_count": match_count,
    }
    if service_name:
        params["filter_service_name"] = service_name

    rpc_res = client.rpc("match_team_chunks", params).execute()
    raw_chunks = rpc_res.data or []

    filtered = [c for c in raw_chunks if float(c.get("similarity", 0.0)) >= SIMILARITY_THRESHOLD]

    if service_name and len(filtered) < 2:
        fallback_params: Dict[str, Any] = {
            "query_embedding": query_vector,
            "filter_team_id": team_id,
            "match_count": match_count,
        }
        fallback_res = client.rpc("match_team_chunks", fallback_params).execute()
        fallback_raw = fallback_res.data or []
        fallback_filtered = [c for c in fallback_raw if float(c.get("similarity", 0.0)) >= SIMILARITY_THRESHOLD]

        seen_ids = {c["id"] for c in filtered}
        for c in fallback_filtered:
            if c["id"] not in seen_ids:
                filtered.append(c)
                seen_ids.add(c["id"])

    if not filtered:
        return []

    filtered.sort(key=lambda x: float(x.get("similarity", 0.0)), reverse=True)
    filtered = filtered[:match_count]

    doc_ids = list({str(c["document_id"]) for c in filtered if "document_id" in c})
    doc_map: Dict[str, str] = {}
    if doc_ids:
        docs_res = client.table("documents").select("id, file_name").in_("id", doc_ids).execute()
        for doc in docs_res.data or []:
            doc_map[str(doc["id"])] = doc.get("file_name", "unknown_document")

    results: List[RetrievedChunk] = []
    for c in filtered:
        doc_id = str(c.get("document_id", ""))
        results.append(
            RetrievedChunk(
                id=str(c.get("id", "")),
                document_id=doc_id,
                service_name=c.get("service_name", "general"),
                doc_type=c.get("doc_type", "runbook"),
                section_title=c.get("section_title", "General"),
                content=c.get("content", ""),
                similarity=round(float(c.get("similarity", 0.0)), 4),
                source_file=doc_map.get(doc_id, "unknown_document"),
            )
        )

    return results
