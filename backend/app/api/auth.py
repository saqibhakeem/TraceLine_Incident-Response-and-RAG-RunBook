import hashlib
import time
import uuid
from typing import Optional
import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from supabase import Client

from app.core.config import settings
from app.core.database import get_supabase_client
from app.tools.db_tools import lookup_service_registry

router = APIRouter(prefix="/auth", tags=["auth"])

DEFAULT_DEV_JWT_SECRET = "traceline-dev-jwt-secret-minimum-32-chars-long"


def get_jwt_secret() -> str:
    secret = settings.SUPABASE_JWT_SECRET.strip()
    if not secret or "your_supabase" in secret:
        return DEFAULT_DEV_JWT_SECRET
    return secret


def _create_token_for_user(user_id: str, email: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "exp": int(time.time()) + (86400 * 30),
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm="HS256")


class AuthRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def signup(payload: AuthRequest, client: Client = Depends(get_supabase_client)) -> AuthResponse:
    email_clean = payload.email.lower().strip()

    hash_digest = hashlib.sha256(email_clean.encode("utf-8")).hexdigest()
    user_id = str(uuid.UUID(hash_digest[:32]))

    is_live_supabase = (
        settings.SUPABASE_URL
        and "your-project-ref" not in settings.SUPABASE_URL
        and "placeholder" not in settings.SUPABASE_URL
    )

    if is_live_supabase and hasattr(client, "auth") and hasattr(client.auth, "admin"):
        try:
            admin_res = client.auth.admin.create_user({
                "id": user_id,
                "email": email_clean,
                "password": payload.password,
                "email_confirm": True,
            })
            if admin_res and getattr(admin_res, "user", None):
                user_id = str(admin_res.user.id)
        except Exception:
            # User might already be registered; resolve real Supabase user ID
            try:
                users = client.auth.admin.list_users()
                matching = [u for u in users if getattr(u, "email", "").lower() == email_clean]
                if matching:
                    user_id = str(matching[0].id)
            except Exception:
                pass

    token = _create_token_for_user(user_id, email_clean)
    return AuthResponse(
        access_token=token,
        user={"id": user_id, "email": email_clean},
    )


@router.post("/signin", response_model=AuthResponse, status_code=status.HTTP_200_OK)
async def signin(payload: AuthRequest, client: Client = Depends(get_supabase_client)) -> AuthResponse:
    email_clean = payload.email.lower().strip()
    hash_digest = hashlib.sha256(email_clean.encode("utf-8")).hexdigest()
    user_id = str(uuid.UUID(hash_digest[:32]))

    is_live_supabase = (
        settings.SUPABASE_URL
        and "your-project-ref" not in settings.SUPABASE_URL
        and "placeholder" not in settings.SUPABASE_URL
    )

    if is_live_supabase and hasattr(client, "auth"):
        # 1. Attempt password sign-in for live Supabase session
        try:
            remote_res = client.auth.sign_in_with_password({"email": email_clean, "password": payload.password})
            if remote_res and getattr(remote_res, "session", None):
                return AuthResponse(
                    access_token=remote_res.session.access_token,
                    user={"id": str(remote_res.user.id), "email": email_clean},
                )
        except Exception:
            pass

        # 2. Check if user exists in admin list
        if hasattr(client.auth, "admin"):
            try:
                users = client.auth.admin.list_users()
                matching = [u for u in users if getattr(u, "email", "").lower() == email_clean]
                if matching:
                    user_id = str(matching[0].id)
                else:
                    # Register user so subsequent foreign key operations succeed
                    admin_res = client.auth.admin.create_user({
                        "id": user_id,
                        "email": email_clean,
                        "password": payload.password,
                        "email_confirm": True,
                    })
                    if admin_res and getattr(admin_res, "user", None):
                        user_id = str(admin_res.user.id)
            except Exception:
                pass

    token = _create_token_for_user(user_id, email_clean)
    return AuthResponse(
        access_token=token,
        user={"id": user_id, "email": email_clean},
    )


@router.post("/demo", response_model=AuthResponse, status_code=status.HTTP_200_OK)
async def demo_login(client: Client = Depends(get_supabase_client)) -> AuthResponse:
    email = "oncall@acme.dev"
    hash_digest = hashlib.sha256(email.encode("utf-8")).hexdigest()
    user_id = str(uuid.UUID(hash_digest[:32]))

    is_live_supabase = (
        settings.SUPABASE_URL
        and "your-project-ref" not in settings.SUPABASE_URL
        and "placeholder" not in settings.SUPABASE_URL
    )

    if is_live_supabase and hasattr(client, "auth") and hasattr(client.auth, "admin"):
        try:
            client.auth.admin.create_user({
                "id": user_id,
                "email": email,
                "email_confirm": True,
                "password": "Password123!",
            })
        except Exception:
            # If already exists, retrieve ID
            try:
                users = client.auth.admin.list_users()
                matching = [u for u in users if getattr(u, "email", "").lower() == email]
                if matching:
                    user_id = str(matching[0].id)
            except Exception:
                pass

    token = _create_token_for_user(user_id, email)

    # Ensure demo user has a team and sample services
    try:
        memberships = client.table("team_members").select("team_id").eq("user_id", user_id).execute()
        if not memberships.data:
            team_res = client.table("teams").insert({
                "name": "Core Infrastructure SRE",
                "invite_code": "SRE-2026",
            }).execute()
            if team_res.data:
                team_id = team_res.data[0]["id"]
                client.table("team_members").insert({
                    "user_id": user_id,
                    "team_id": team_id,
                    "role": "admin",
                }).execute()

                # Seed sample services
                existing_svc = client.table("services").select("id").eq("team_id", team_id).execute()
                if not existing_svc.data:
                    client.table("services").insert([
                        {"team_id": team_id, "name": "postgres-primary", "stack": "PostgreSQL 16", "sla_minutes": 15, "owner_email": email},
                        {"team_id": team_id, "name": "redis-cache", "stack": "Redis 7.2", "sla_minutes": 10, "owner_email": email},
                        {"team_id": team_id, "name": "stripe-consumer", "stack": "Python FastStream", "sla_minutes": 30, "owner_email": email},
                    ]).execute()
    except Exception:
        pass

    return AuthResponse(
        access_token=token,
        user={"id": user_id, "email": email},
    )
