from contextlib import asynccontextmanager
from typing import AsyncGenerator, Dict
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth, documents, incidents, services, teams
from app.core.config import settings
from app.rag.embedder import init_embedder, is_embedder_loaded


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    try:
        init_embedder()
    except Exception:
        pass
    yield


app = FastAPI(
    title="TraceLine API",
    description="Incident Response, Runbook RAG, and Automated Post-Mortem SaaS API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api/v1")
app.include_router(teams.router, prefix="/api/v1")
app.include_router(services.router, prefix="/api/v1")
app.include_router(documents.router, prefix="/api/v1")
app.include_router(incidents.router, prefix="/api/v1")


@app.get("/api/v1/health", tags=["health"])
async def health_check() -> Dict[str, object]:
    return {"status": "ok", "embedder_loaded": is_embedder_loaded()}
