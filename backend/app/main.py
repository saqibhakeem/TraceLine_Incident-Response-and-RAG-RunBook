import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator, Dict
from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, documents, incidents, services, teams
from app.core.config import settings
from app.core.database import get_supabase_client
from app.core.http_guard import HttpGuard
from app.rag.embedder import init_embedder, is_embedder_loaded


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    try:
        init_embedder()
    except Exception:
        logging.getLogger(__name__).exception("The embedding model did not load")
    yield


app = FastAPI(
    title="TraceLine API",
    description="Incident Response, Runbook RAG, and Automated Post-Mortem SaaS API",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS is added last so that it also covers the answers of the guard
app.add_middleware(HttpGuard)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"https://traceline(-[a-z0-9-]+)?\.vercel\.app",
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-Team-ID"],
)

app.include_router(auth.router, prefix="/api/v1")
app.include_router(teams.router, prefix="/api/v1")
app.include_router(services.router, prefix="/api/v1")
app.include_router(documents.router, prefix="/api/v1")
app.include_router(incidents.router, prefix="/api/v1")


@app.get("/api/v1/health", tags=["health"])
async def health_check() -> Dict[str, object]:
    return {"status": "ok", "embedder_loaded": is_embedder_loaded()}


@app.get("/api/v1/health/ready", tags=["health"])
def readiness_check(response: Response) -> Dict[str, bool]:
    """Checks what triage really needs. The plain health check only says the server is running."""
    try:
        get_supabase_client().table("teams").select("id").limit(1).execute()
        database = True
    except Exception:
        logging.getLogger(__name__).exception("The database did not answer")
        database = False
    ready = database and is_embedder_loaded()
    response.status_code = 200 if ready else 503
    return {"ready": ready, "database": database, "embedder": is_embedder_loaded()}
