from typing import Optional
from pydantic import BaseModel


class DocumentUploadResponse(BaseModel):
    document_id: str
    file_name: str
    chunk_count: int
    status: str = "indexed"


class DocumentResponse(BaseModel):
    id: str
    team_id: str
    service_id: Optional[str] = None
    file_name: str
    doc_type: str
    chunk_count: int
    uploaded_at: Optional[str] = None


class DocumentChunkResponse(BaseModel):
    id: str
    document_id: str
    team_id: str
    service_name: str
    doc_type: str
    section_title: str
    content: str
