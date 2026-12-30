import hashlib
import hmac
import logging
import time
import uuid
from typing import Dict, Optional
import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from supabase import Client

from app.core.auth import DEFAULT_DEV_JWT_SECRET, get_current_user
from app.core.config import settings
from app.core.database import create_ephemeral_auth_client, get_supabase_client
from app.core.rate_limit import limit_account, rate_limit_by_ip
from app.schemas.auth import AuthenticatedUser

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)

TOKEN_SECONDS = 86400

# Local-only credential store used strictly when live Supabase is not configured
_DEV_USERS: Dict[str, Dict[str, str]] = {}


def _create_token_for_user(user_id: str, email: str) -> str:
    if settings.is_live_supabase and not settings.has_jwt_secret:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Sign-in is not configured on the server.")
    payload = {
        "sub": user_id,
        "email": email,
        "aud": "authenticated",
        "role": "authenticated",
        "exp": int(time.time()) + TOKEN_SECONDS,
    }
    secret = settings.SUPABASE_JWT_SECRET.strip() if settings.has_jwt_secret else DEFAULT_DEV_JWT_SECRET
    return jwt.encode(payload, secret, algorithm="HS256")


def _hash_password(password: str, salt: str) -> str:
    return hashlib.scrypt(password.encode(), salt=salt.encode(), n=2**14, r=8, p=1).hex()


def _supabase_session(client: Client, email: str, password: str) -> Optional["AuthResponse"]:
    auth_client = create_ephemeral_auth_client() or client
    result = auth_client.auth.sign_in_with_password({"email": email, "password": password})
    if not result or not getattr(result, "session", None):
        return None
    return AuthResponse(
        access_token=result.session.access_token,
        refresh_token=result.session.refresh_token,
        user={"id": str(result.user.id), "email": email},
    )


class AuthRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=72)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=1, max_length=2000)


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: Optional[str] = None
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
    taken = HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")

    if settings.is_live_supabase:
        try:
            created = client.auth.admin.create_user({"email": email_clean, "password": payload.password, "email_confirm": True})
            user_id = str(created.user.id)
        except Exception as exc:
            message = str(exc).lower()
            if "already" in message or "exists" in message:
                raise taken
            if "password" in message or "email" in message:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Use a valid email and a stronger password.")
            logger.exception("Sign-up failed")
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Could not create the account. Try again in a minute.")
        try:
            session = _supabase_session(client, email_clean, payload.password)
            if session:
                return session
        except Exception:
            logger.warning("Account created, but the first sign-in failed")
    else:
        if email_clean in _DEV_USERS:
            raise taken
        user_id, salt = str(uuid.uuid4()), uuid.uuid4().hex
        _DEV_USERS[email_clean] = {"user_id": user_id, "salt": salt, "password_hash": _hash_password(payload.password, salt)}

    return AuthResponse(access_token=_create_token_for_user(user_id, email_clean), user={"id": user_id, "email": email_clean})


@router.post(
    "/signin",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit_by_ip(max_requests=15, window_seconds=60))],
)
async def signin(payload: AuthRequest, client: Client = Depends(get_supabase_client)) -> AuthResponse:
    email_clean = payload.email.lower().strip()
    # The IP address can be forged, so guesses are also limited for each account
    await limit_account("signin", email_clean, max_requests=30, window_seconds=900)
    wrong = HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    if settings.is_live_supabase:
        try:
            session = _supabase_session(client, email_clean, payload.password)
        except Exception as exc:
            if "invalid" in str(exc).lower() or "credential" in str(exc).lower():
                raise wrong
            logger.exception("Sign-in failed")
            raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Could not reach the sign-in service. Try again in a minute.")
        if not session:
            raise wrong
        return session

    record = _DEV_USERS.get(email_clean)
    if not record or not hmac.compare_digest(record["password_hash"], _hash_password(payload.password, record["salt"])):
        raise wrong
    return AuthResponse(
        access_token=_create_token_for_user(record["user_id"], email_clean),
        user={"id": record["user_id"], "email": email_clean},
    )


@router.post(
    "/refresh",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit_by_ip(max_requests=30, window_seconds=60))],
)
async def refresh(payload: RefreshRequest) -> AuthResponse:
    expired = HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Your session has ended. Sign in again.")
    auth_client = create_ephemeral_auth_client() if settings.is_live_supabase else None
    if auth_client is None:
        raise expired
    try:
        result = auth_client.auth.refresh_session(payload.refresh_token)
    except Exception as exc:
        message = str(exc).lower()
        if "refresh" in message or "invalid" in message or "session" in message:
            raise expired
        logger.exception("Session refresh failed")
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Could not reach the sign-in service. Try again in a minute.")
    if not result or not result.session or not result.user:
        raise expired
    return AuthResponse(
        access_token=result.session.access_token,
        refresh_token=result.session.refresh_token,
        user={"id": str(result.user.id), "email": result.user.email or ""},
    )


@router.get("/me", response_model=AuthenticatedUser, status_code=status.HTTP_200_OK)
async def get_auth_me(
    user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    return user
