import hashlib
import time
import uuid
from typing import Dict
import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from supabase import Client

from app.core.auth import get_current_user
from app.core.config import settings
from app.core.database import create_ephemeral_auth_client, get_supabase_client
from app.core.rate_limit import rate_limit_by_ip
from app.schemas.auth import AuthenticatedUser

router = APIRouter(prefix="/auth", tags=["auth"])

DEFAULT_DEV_JWT_SECRET = "traceline-dev-jwt-secret-minimum-32-chars-long"

# Local-only credential store used strictly when live Supabase is not configured
_DEV_USERS: Dict[str, Dict[str, str]] = {}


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


def _is_live_supabase() -> bool:
    return bool(
        settings.SUPABASE_URL
        and "your-project-ref" not in settings.SUPABASE_URL
        and "placeholder" not in settings.SUPABASE_URL
        and "example.supabase.co" not in settings.SUPABASE_URL
    )


class AuthRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


@router.post(
    "/signup",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_by_ip(max_requests=15, window_seconds=60))],
)
async def signup(payload: AuthRequest, client: Client = Depends(get_supabase_client)) -> AuthResponse:
    email_clean = payload.email.lower().strip()
    hash_digest = hashlib.sha256(email_clean.encode("utf-8")).hexdigest()
    user_id = str(uuid.UUID(hash_digest[:32]))

    if _is_live_supabase() and hasattr(client, "auth") and hasattr(client.auth, "admin"):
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
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists",
            )
    else:
        if email_clean in _DEV_USERS:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists",
            )
        _DEV_USERS[email_clean] = {
            "user_id": user_id,
            "password_hash": hashlib.sha256(payload.password.encode("utf-8")).hexdigest(),
        }

    token = _create_token_for_user(user_id, email_clean)
    return AuthResponse(
        access_token=token,
        user={"id": user_id, "email": email_clean},
    )


@router.post(
    "/signin",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit_by_ip(max_requests=15, window_seconds=60))],
)
async def signin(payload: AuthRequest, client: Client = Depends(get_supabase_client)) -> AuthResponse:
    email_clean = payload.email.lower().strip()

    if _is_live_supabase():
        try:
            auth_client = create_ephemeral_auth_client() or client
            remote_res = auth_client.auth.sign_in_with_password({"email": email_clean, "password": payload.password})
            if remote_res and getattr(remote_res, "session", None):
                return AuthResponse(
                    access_token=remote_res.session.access_token,
                    user={"id": str(remote_res.user.id), "email": email_clean},
                )
        except Exception:
            pass
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    record = _DEV_USERS.get(email_clean)
    pw_hash = hashlib.sha256(payload.password.encode("utf-8")).hexdigest()
    if not record or record["password_hash"] != pw_hash:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = _create_token_for_user(record["user_id"], email_clean)
    return AuthResponse(
        access_token=token,
        user={"id": record["user_id"], "email": email_clean},
    )


@router.get("/me", response_model=AuthenticatedUser, status_code=status.HTTP_200_OK)
async def get_auth_me(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    return user
