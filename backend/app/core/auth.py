from typing import Optional
import jwt
from fastapi import Depends, Header, HTTPException, Security, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client

from app.core.config import settings
from app.core.database import get_supabase_client
from app.schemas.auth import AuthenticatedUser, TenantContext

security = HTTPBearer(auto_error=False)


DEFAULT_DEV_JWT_SECRET = "traceline-dev-jwt-secret-minimum-32-chars-long"


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Security(security),
    client: Client = Depends(get_supabase_client),
) -> AuthenticatedUser:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid authentication credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials
    user_id: Optional[str] = None
    email: str = ""

    # Strategy 1: Decode HS256 using configured SUPABASE_JWT_SECRET
    has_configured_secret = bool(
        settings.SUPABASE_JWT_SECRET and "your_supabase" not in settings.SUPABASE_JWT_SECRET
    )
    if has_configured_secret:
        try:
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
            user_id = payload.get("sub")
            email = payload.get("email", "")
        except jwt.PyJWTError:
            user_id = None

    # Strategy 2: Only allow development JWT secret when SUPABASE_JWT_SECRET is not configured
    if not user_id and not has_configured_secret:
        try:
            payload = jwt.decode(
                token,
                DEFAULT_DEV_JWT_SECRET,
                algorithms=["HS256"],
                options={"verify_aud": False},
            )
            user_id = payload.get("sub")
            email = payload.get("email", "")
        except jwt.PyJWTError:
            user_id = None

    if not user_id:
        try:
            user_response = client.auth.get_user(token)
            if user_response and getattr(user_response, "user", None):
                user_id = str(user_response.user.id)
                email = getattr(user_response.user, "email", "") or ""
        except Exception:
            user_id = None

    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return AuthenticatedUser(user_id=user_id, email=email)


async def get_current_tenant(
    user: AuthenticatedUser = Depends(get_current_user),
    team_id_header: Optional[str] = Header(None, alias="X-Team-ID"),
    client: Client = Depends(get_supabase_client),
) -> TenantContext:
    query = client.table("team_members").select("team_id, role").eq("user_id", user.user_id)
    if team_id_header:
        query = query.eq("team_id", team_id_header)

    res = query.execute()
    memberships = res.data or []
    if not memberships:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User does not belong to any team. Create or join a team first.",
        )

    membership = memberships[0]
    team_id = membership["team_id"]
    role = membership["role"]

    team_res = client.table("teams").select("id, name").eq("id", team_id).limit(1).execute()
    team_name = "Unknown Team"
    if team_res.data:
        team_name = team_res.data[0].get("name", team_name)

    return TenantContext(
        team_id=team_id,
        team_name=team_name,
        role=role,
        user_id=user.user_id,
        email=user.email,
    )
