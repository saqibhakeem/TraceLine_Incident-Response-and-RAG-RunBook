import asyncio
import logging
import re
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from supabase import Client

from app.core.auth import get_current_tenant
from app.core.database import get_supabase_client
from app.core.rate_limit import rate_limit_by_user
from app.rag.chunker import chunk_document
from app.rag.embedder import get_embedder
from app.schemas.auth import TenantContext
from app.schemas.document import DocumentChunkResponse, DocumentResponse, DocumentUploadResponse

router = APIRouter(prefix="/documents", tags=["documents"])
logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {"md", "txt", "pdf"}
ALLOWED_DOC_TYPES = {"runbook", "architecture", "post_mortem"}
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
MAX_DOCUMENTS = 25
MAX_CHUNKS = 400
INSERT_BATCH = 100


def _safe_filename(name: str) -> str:
    base = re.split(r"[\\/]", name)[-1]
    return re.sub(r"[^\w .()-]", "_", base).strip()[-150:] or "document.txt"


@router.post(
    "/upload",
    response_model=DocumentUploadResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_by_user(max_requests=12, window_seconds=60))],
)
async def upload_document(
    file: UploadFile = File(...),
    service_id: Optional[str] = Form(None),
    doc_type: str = Form("runbook"),
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> DocumentUploadResponse:
    filename = _safe_filename(file.filename or "unknown.txt")
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type .{ext}. Only .md, .txt, and .pdf files are permitted.",
        )

    if doc_type not in ALLOWED_DOC_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid doc_type '{doc_type}'. Allowed types: {sorted(list(ALLOWED_DOC_TYPES))}.",
        )

    content = await file.read(MAX_FILE_SIZE_BYTES + 1)
    if len(content) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=getattr(status, "HTTP_413_CONTENT_TOO_LARGE", 413),
            detail="File size exceeds the 10 MB maximum limit.",
        )

    existing_docs = (
        client.table("documents")
        .select("id, doc_type")
        .eq("team_id", tenant.team_id)
        .execute()
    )
    # Generated post-mortems must not use up the space for runbooks
    doc_count = sum(d.get("doc_type") != "post_mortem" for d in existing_docs.data or [])
    if doc_count >= MAX_DOCUMENTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Team document limit (25) reached. Delete unused documents before uploading more.",
        )

    service_name = "general"
    if service_id:
        svc_res = (
            client.table("services")
            .select("id, name")
            .eq("id", service_id)
            .eq("team_id", tenant.team_id)
            .limit(1)
            .execute()
        )
        if not svc_res.data:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Specified service does not belong to your team.",
            )
        service_name = svc_res.data[0]["name"]

    try:
        chunks = await asyncio.to_thread(chunk_document, content, filename, service_name)
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This file could not be read. It may be damaged or password-protected.")
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Document contains no extractable text.",
        )
    if len(chunks) > MAX_CHUNKS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This document is too long ({len(chunks)} sections, the limit is {MAX_CHUNKS}). Split it into smaller files.",
        )

    embedder = get_embedder()
    embed_texts = [c.embed_text for c in chunks]
    embeddings = await embedder.embed_texts(embed_texts)

    doc_insert = (
        client.table("documents")
        .insert(
            {
                "team_id": tenant.team_id,
                "service_id": service_id,
                "file_name": filename,
                "doc_type": doc_type,
                "chunk_count": len(chunks),
            }
        )
        .execute()
    )

    if not doc_insert.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to record document metadata.",
        )

    doc_record = doc_insert.data[0]
    document_id = str(doc_record["id"])

    chunk_rows = [
        {
            "document_id": document_id,
            "team_id": tenant.team_id,
            "service_name": service_name,
            "doc_type": doc_type,
            "section_title": c.section_title,
            "content": c.content,
            "embedding": emb,
        }
        for c, emb in zip(chunks, embeddings)
    ]

    try:
        for i in range(0, len(chunk_rows), INSERT_BATCH):
            client.table("document_chunks").insert(chunk_rows[i : i + INSERT_BATCH]).execute()
    except Exception:
        logger.exception("Could not store document sections")
        client.table("documents").delete().eq("id", document_id).eq("team_id", tenant.team_id).execute()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="The document could not be saved. Try again in a minute.")

    return DocumentUploadResponse(
        document_id=document_id,
        file_name=filename,
        chunk_count=len(chunks),
        status="indexed",
    )


@router.get("", response_model=List[DocumentResponse], status_code=status.HTTP_200_OK)
async def list_documents(
    service_id: Optional[str] = Query(None),
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> List[DocumentResponse]:
    query = (
        client.table("documents")
        .select("id, team_id, service_id, file_name, doc_type, chunk_count, uploaded_at")
        .eq("team_id", tenant.team_id)
    )

    if service_id:
        query = query.eq("service_id", service_id)

    res = query.order("uploaded_at", desc=True).execute()
    docs = res.data or []

    return [
        DocumentResponse(
            id=d["id"],
            team_id=d["team_id"],
            service_id=d.get("service_id"),
            file_name=d["file_name"],
            doc_type=d["doc_type"],
            chunk_count=d.get("chunk_count", 0),
            uploaded_at=d.get("uploaded_at"),
        )
        for d in docs
    ]


@router.get("/{document_id}/chunks", response_model=List[DocumentChunkResponse], status_code=status.HTTP_200_OK)
async def get_document_chunks(
    document_id: str,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> List[DocumentChunkResponse]:
    doc_res = (
        client.table("documents")
        .select("id")
        .eq("id", document_id)
        .eq("team_id", tenant.team_id)
        .limit(1)
        .execute()
    )
    if not doc_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    chunks_res = (
        client.table("document_chunks")
        .select("id, document_id, team_id, service_name, doc_type, section_title, content")
        .eq("document_id", document_id)
        .eq("team_id", tenant.team_id)
        .execute()
    )

    chunks = chunks_res.data or []
    return [
        DocumentChunkResponse(
            id=c["id"],
            document_id=c["document_id"],
            team_id=c["team_id"],
            service_name=c.get("service_name", "general"),
            doc_type=c.get("doc_type", "runbook"),
            section_title=c.get("section_title", "General"),
            content=c.get("content", ""),
        )
        for c in chunks
    ]


@router.delete("/{document_id}", status_code=status.HTTP_200_OK)
async def delete_document(
    document_id: str,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> dict:
    doc_res = (
        client.table("documents")
        .select("id")
        .eq("id", document_id)
        .eq("team_id", tenant.team_id)
        .limit(1)
        .execute()
    )
    if not doc_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    client.table("document_chunks").delete().eq("document_id", document_id).eq("team_id", tenant.team_id).execute()
    client.table("documents").delete().eq("id", document_id).eq("team_id", tenant.team_id).execute()

    return {"status": "deleted", "document_id": document_id}
