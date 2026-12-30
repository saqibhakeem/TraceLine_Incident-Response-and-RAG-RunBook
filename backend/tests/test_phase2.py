import io
import uuid
import pytest
from app.rag.chunker import chunk_document
from app.rag.retriever import SIMILARITY_THRESHOLD, retrieve_relevant_chunks
from tests.conftest import create_token


def test_chunker_keeps_fenced_code_blocks_intact():
    doc_text = """# PostgreSQL Recovery Runbook

Here is standard troubleshooting prose before the command.
We need to monitor active connections and check if connection limits are exceeded.

```sql
SELECT pid, usename, client_addr, state, query, age(clock_timestamp(), query_start)
FROM pg_stat_activity
WHERE state != 'idle' AND query NOT ILIKE '%pg_stat_activity%'
ORDER BY query_start ASC
LIMIT 20;
```

And here is the failover execution procedure:

```bash
pg_ctl stop -m fast -D /var/lib/postgresql/data
touch /var/lib/postgresql/data/promote.trigger
systemctl restart postgresql@16-main
```
"""
    chunks = chunk_document(doc_text.encode("utf-8"), "postgres-runbook.md", service_name="postgres-primary")
    assert len(chunks) > 0

    # Ensure SQL code block is complete within a single chunk
    sql_chunks = [c for c in chunks if "SELECT pid, usename" in c.content]
    assert len(sql_chunks) == 1
    assert "LIMIT 20;" in sql_chunks[0].content
    assert sql_chunks[0].content.startswith("```sql") or "```sql\nSELECT" in sql_chunks[0].content
    assert sql_chunks[0].content.count("```") >= 2

    # Ensure context header format
    assert sql_chunks[0].embed_text.startswith("Service: postgres-primary | Doc: postgres-runbook.md | Section: PostgreSQL Recovery Runbook\n\n")


def test_chunker_handles_plain_text_and_pdf():
    # Plain text without headings
    txt_content = "Simple service description text with some lines.\n\nAnother paragraph here."
    txt_chunks = chunk_document(txt_content.encode("utf-8"), "readme.txt", service_name="general")
    assert len(txt_chunks) == 1
    assert txt_chunks[0].section_title == "General"

    # PDF generation in memory
    import pymupdf
    pdf_doc = pymupdf.open()
    page1 = pdf_doc.new_page()
    page1.insert_text((50, 72), "First page content for failover instructions.")
    page2 = pdf_doc.new_page()
    page2.insert_text((50, 72), "Second page content with backup restoration.")
    pdf_bytes = pdf_doc.tobytes()
    pdf_doc.close()

    pdf_chunks = chunk_document(pdf_bytes, "manual.pdf", service_name="redis-cache")
    assert len(pdf_chunks) >= 2
    assert pdf_chunks[0].page_number == 1
    assert "Page 1" in pdf_chunks[0].section_title
    assert pdf_chunks[1].page_number == 2


def test_document_upload_validation(client):
    user_id = str(uuid.uuid4())
    token = create_token(user_id, "admin@acme.dev")

    # Setup team
    create_res = client.post("/api/v1/teams", headers={"Authorization": f"Bearer {token}"}, json={"name": "Storage Ops"})
    team_id = create_res.json()["id"]

    # 1. Invalid file extension -> 400
    invalid_file = io.BytesIO(b"binary content")
    res = client.post(
        "/api/v1/documents/upload",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("malicious.exe", invalid_file, "application/octet-stream")},
        data={"doc_type": "runbook"},
    )
    assert res.status_code == 400
    assert "Unsupported file type" in res.json()["detail"]

    # 2. Invalid doc_type -> 400
    valid_file = io.BytesIO(b"# Valid Runbook\nSample content")
    res = client.post(
        "/api/v1/documents/upload",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("sample.md", valid_file, "text/markdown")},
        data={"doc_type": "invalid_doc_type"},
    )
    assert res.status_code == 400
    assert "Invalid doc_type" in res.json()["detail"]

    # 3. Oversized file (> 10 MB) -> 413
    huge_data = b"a" * (10 * 1024 * 1024 + 100)
    res = client.post(
        "/api/v1/documents/upload",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("huge.txt", io.BytesIO(huge_data), "text/plain")},
        data={"doc_type": "runbook"},
    )
    assert res.status_code == 413


def test_document_lifecycle_and_tenant_isolation(client, mock_supabase):
    user_a = str(uuid.uuid4())
    user_b = str(uuid.uuid4())
    token_a = create_token(user_a, "user_a@acme.dev")
    token_b = create_token(user_b, "user_b@acme.dev")

    # Team A and Team B
    res_a = client.post("/api/v1/teams", headers={"Authorization": f"Bearer {token_a}"}, json={"name": "Team A"})
    team_a_id = res_a.json()["id"]
    res_b = client.post("/api/v1/teams", headers={"Authorization": f"Bearer {token_b}"}, json={"name": "Team B"})
    team_b_id = res_b.json()["id"]

    # Service for Team A
    svc_res = client.post(
        "/api/v1/services",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"name": "redis-prod", "stack": "Redis", "sla_minutes": 10},
    )
    svc_a_id = svc_res.json()["id"]

    # User A uploads document
    file_bytes = b"# Redis Recovery\n\nRun `redis-cli FLUSHDB` in emergency."
    upload_res = client.post(
        "/api/v1/documents/upload",
        headers={"Authorization": f"Bearer {token_a}"},
        files={"file": ("redis-runbook.md", io.BytesIO(file_bytes), "text/markdown")},
        data={"service_id": svc_a_id, "doc_type": "runbook"},
    )
    assert upload_res.status_code == 201
    doc_data = upload_res.json()
    doc_a_id = doc_data["document_id"]
    assert doc_data["status"] == "indexed"
    assert doc_data["chunk_count"] >= 1

    # User B cannot list or access User A's documents
    b_list = client.get("/api/v1/documents", headers={"Authorization": f"Bearer {token_b}"})
    assert b_list.status_code == 200
    assert len(b_list.json()) == 0

    # User B cannot get User A's chunks -> 404
    b_chunks = client.get(f"/api/v1/documents/{doc_a_id}/chunks", headers={"Authorization": f"Bearer {token_b}"})
    assert b_chunks.status_code == 404

    # User B cannot delete User A's document -> 404
    b_delete = client.delete(f"/api/v1/documents/{doc_a_id}", headers={"Authorization": f"Bearer {token_b}"})
    assert b_delete.status_code == 404

    # User A can inspect chunks
    a_chunks = client.get(f"/api/v1/documents/{doc_a_id}/chunks", headers={"Authorization": f"Bearer {token_a}"})
    assert a_chunks.status_code == 200
    chunks = a_chunks.json()
    assert len(chunks) >= 1
    assert "redis-cli FLUSHDB" in chunks[0]["content"]

    # User A deletes document
    a_delete = client.delete(f"/api/v1/documents/{doc_a_id}", headers={"Authorization": f"Bearer {token_a}"})
    assert a_delete.status_code == 200
    assert a_delete.json()["status"] == "deleted"


@pytest.mark.asyncio
async def test_retriever_similarity_threshold_and_fallback(mock_supabase):
    team_id = str(uuid.uuid4())
    doc_id = str(uuid.uuid4())

    # Add document record for enrichment
    mock_supabase.store["documents"].append({
        "id": doc_id,
        "team_id": team_id,
        "file_name": "postgres-runbook.md",
    })

    # High similarity chunk (matches query)
    mock_supabase.store["document_chunks"].append({
        "id": str(uuid.uuid4()),
        "document_id": doc_id,
        "team_id": team_id,
        "service_name": "postgres-primary",
        "doc_type": "runbook",
        "section_title": "Connection Exhaustion",
        "content": "Kill idle connections using pg_terminate_backend.",
        "similarity": 0.88,
    })

    # Low similarity chunk (below the threshold)
    mock_supabase.store["document_chunks"].append({
        "id": str(uuid.uuid4()),
        "document_id": doc_id,
        "team_id": team_id,
        "service_name": "postgres-primary",
        "doc_type": "runbook",
        "section_title": "Unrelated Section",
        "content": "Change company logo colors in css.",
        "similarity": 0.25,
    })

    # General chunk for fallback
    mock_supabase.store["document_chunks"].append({
        "id": str(uuid.uuid4()),
        "document_id": doc_id,
        "team_id": team_id,
        "service_name": "general",
        "doc_type": "runbook",
        "section_title": "General Incident Protocol",
        "content": "Page the secondary on-call engineer.",
        "similarity": 0.72,
    })

    # Query with service_name="postgres-primary"
    # postgres-primary has only 1 chunk above the threshold -> triggers fallback to team-wide search!
    results = await retrieve_relevant_chunks(
        query="database connection saturated",
        team_id=team_id,
        client=mock_supabase,
        service_name="postgres-primary",
        match_count=5,
    )

    # Low similarity chunk must be filtered out
    assert all(r.similarity >= SIMILARITY_THRESHOLD for r in results)

    # Fallback retrieved the general chunk too because postgres-primary had only 1 result above the threshold
    assert len(results) == 2
    assert any(r.service_name == "general" for r in results)

    # Check enrichment with source_file
    for r in results:
        assert r.source_file == "postgres-runbook.md"
