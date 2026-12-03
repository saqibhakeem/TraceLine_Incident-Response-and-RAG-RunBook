import secrets
import string
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.core.auth import get_current_tenant, get_current_user
from app.core.database import get_supabase_client
from app.schemas.auth import AuthenticatedUser, TenantContext
from app.schemas.team import (
    TeamCreate,
    TeamCreateResponse,
    TeamJoin,
    TeamJoinResponse,
    TeamMeResponse,
    TeamStats,
)

router = APIRouter(prefix="/teams", tags=["teams"])


def _generate_invite_code(name: str) -> str:
    cleaned = "".join(c for c in name.upper() if c in string.ascii_uppercase)
    prefix = cleaned[:3] if len(cleaned) >= 3 else "".join(secrets.choice(string.ascii_uppercase) for _ in range(3))
    digits = f"{secrets.randbelow(9000) + 1000}"
    return f"{prefix}-{digits}"


def _ensure_auth_user_exists(client: Client, user_id: str, email: str = "") -> None:
    try:
        if hasattr(client, "auth") and hasattr(client.auth, "admin"):
            try:
                client.auth.admin.get_user_by_id(user_id)
            except Exception:
                clean_email = email if email else f"user-{user_id[:8]}@traceline.internal"
                client.auth.admin.create_user({
                    "id": user_id,
                    "email": clean_email,
                    "email_confirm": True,
                    "password": secrets.token_urlsafe(16),
                })
    except Exception:
        pass


@router.post("", response_model=TeamCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_team(
    payload: TeamCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    client: Client = Depends(get_supabase_client),
) -> TeamCreateResponse:
    invite_code = _generate_invite_code(payload.name)
    team_data = {
        "name": payload.name.strip(),
        "invite_code": invite_code,
    }

    team_insert = client.table("teams").insert(team_data).execute()
    if not team_insert.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create team record",
        )

    team = team_insert.data[0]
    team_id = team["id"]

    _ensure_auth_user_exists(client, user.user_id, user.email)

    member_data = {
        "user_id": user.user_id,
        "team_id": team_id,
        "role": "admin",
    }
    member_insert = client.table("team_members").insert(member_data).execute()
    if not member_insert.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to link team admin membership",
        )

    return TeamCreateResponse(
        id=team_id,
        name=team["name"],
        invite_code=team["invite_code"],
        role="admin",
    )


@router.post("/join", response_model=TeamJoinResponse, status_code=status.HTTP_200_OK)
async def join_team(
    payload: TeamJoin,
    user: AuthenticatedUser = Depends(get_current_user),
    client: Client = Depends(get_supabase_client),
) -> TeamJoinResponse:
    code = payload.invite_code.strip()
    team_res = client.table("teams").select("id, name, invite_code").eq("invite_code", code).limit(1).execute()
    if not team_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Team with specified invite code not found",
        )

    team = team_res.data[0]
    team_id = team["id"]

    existing = (
        client.table("team_members")
        .select("role")
        .eq("user_id", user.user_id)
        .eq("team_id", team_id)
        .limit(1)
        .execute()
    )

    if existing.data:
        return TeamJoinResponse(
            team_id=team_id,
            name=team["name"],
            role=existing.data[0]["role"],
        )

    _ensure_auth_user_exists(client, user.user_id, user.email)

    member_insert = (
        client.table("team_members")
        .insert({"user_id": user.user_id, "team_id": team_id, "role": "member"})
        .execute()
    )

    if not member_insert.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to join team",
        )

    return TeamJoinResponse(
        team_id=team_id,
        name=team["name"],
        role="member",
    )


@router.get("/me", response_model=TeamMeResponse, status_code=status.HTTP_200_OK)
async def get_my_team(
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> TeamMeResponse:
    team_res = (
        client.table("teams")
        .select("id, name, invite_code")
        .eq("id", tenant.team_id)
        .limit(1)
        .execute()
    )
    if not team_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active team not found",
        )

    team = team_res.data[0]

    services_count = 0
    try:
        res = client.table("services").select("id", count="exact").eq("team_id", tenant.team_id).execute()
        services_count = res.count if res.count is not None else len(res.data or [])
    except Exception:
        services_count = 0

    documents_count = 0
    try:
        res = client.table("documents").select("id", count="exact").eq("team_id", tenant.team_id).execute()
        documents_count = res.count if res.count is not None else len(res.data or [])
    except Exception:
        documents_count = 0

    open_incidents = 0
    try:
        res = (
            client.table("incidents")
            .select("id", count="exact")
            .eq("team_id", tenant.team_id)
            .eq("status", "OPEN")
            .execute()
        )
        open_incidents = res.count if res.count is not None else len(res.data or [])
    except Exception:
        open_incidents = 0

    avg_mttr_minutes = 0.0
    try:
        res = (
            client.table("incidents")
            .select("mttr_minutes")
            .eq("team_id", tenant.team_id)
            .eq("status", "RESOLVED")
            .not_.is_("mttr_minutes", "null")
            .execute()
        )
        data = res.data or []
        values = [float(row["mttr_minutes"]) for row in data if row.get("mttr_minutes") is not None]
        if values:
            avg_mttr_minutes = round(sum(values) / len(values), 1)
    except Exception:
        avg_mttr_minutes = 0.0

    return TeamMeResponse(
        team_id=tenant.team_id,
        team_name=team["name"],
        invite_code=team["invite_code"],
        stats=TeamStats(
            services_count=services_count,
            documents_count=documents_count,
            open_incidents=open_incidents,
            avg_mttr_minutes=avg_mttr_minutes,
        ),
    )
