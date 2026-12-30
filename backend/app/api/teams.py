import secrets
import string
from typing import Any, Dict, List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.core.auth import get_current_tenant, get_current_user
from app.core.database import get_supabase_client
from app.core.rate_limit import rate_limit_by_ip, rate_limit_by_login
from app.schemas.auth import AuthenticatedUser, TenantContext
from app.schemas.team import (
    TeamCreate,
    TeamCreateResponse,
    TeamJoin,
    TeamJoinResponse,
    TeamMemberResponse,
    TeamMeResponse,
    TeamStats,
)

router = APIRouter(prefix="/teams", tags=["teams"])


CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def _generate_invite_code(name: str) -> str:
    cleaned = "".join(c for c in name.upper() if c in string.ascii_uppercase)
    prefix = (cleaned + "TEAM")[:3]
    secret = "".join(secrets.choice(CODE_LETTERS) for _ in range(8))
    return f"{prefix}-{secret[:4]}-{secret[4:]}"


def _replace_invite_code(client: Client, team_id: str, team_name: str) -> str:
    code = _generate_invite_code(team_name)
    client.table("teams").update({"invite_code": code}).eq("id", team_id).execute()
    return code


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


@router.post(
    "",
    response_model=TeamCreateResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_by_login(max_requests=10, window_seconds=3600))],
)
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


@router.post(
    "/join",
    response_model=TeamJoinResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[
        Depends(rate_limit_by_ip(max_requests=20, window_seconds=600)),
        Depends(rate_limit_by_login(max_requests=10, window_seconds=600)),
    ],
)
async def join_team(
    payload: TeamJoin,
    user: AuthenticatedUser = Depends(get_current_user),
    client: Client = Depends(get_supabase_client),
) -> TeamJoinResponse:
    code = payload.invite_code.strip().upper()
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


def _derive_display_name(email: str, metadata: Optional[Dict[str, Any]] = None) -> str:
    if metadata:
        for key in ("full_name", "name", "display_name"):
            val = metadata.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
    prefix = email.split("@")[0] if "@" in email else email
    cleaned = prefix.replace(".", " ").replace("_", " ").replace("-", " ").strip()
    return " ".join(part.capitalize() for part in cleaned.split()) or "Team Member"


def _fetch_auth_user_directory(client: Client) -> Dict[str, Tuple[str, Dict[str, Any]]]:
    directory: Dict[str, Tuple[str, Dict[str, Any]]] = {}
    if hasattr(client, "auth") and hasattr(client.auth, "admin"):
        try:
            users = client.auth.admin.list_users() or []
            for u in users:
                uid = str(getattr(u, "id", ""))
                email = str(getattr(u, "email", "") or "")
                meta = getattr(u, "user_metadata", None) or {}
                if uid and email:
                    directory[uid] = (email, meta if isinstance(meta, dict) else {})
        except Exception:
            pass

    # Include local dev-mode users if present
    try:
        from app.api.auth import _DEV_USERS
        for dev_email, rec in _DEV_USERS.items():
            uid = str(rec.get("user_id", ""))
            if uid and uid not in directory:
                directory[uid] = (dev_email, {})
    except Exception:
        pass

    return directory


def _resolve_member_identity(
    client: Client,
    user_id: str,
    tenant: TenantContext,
    directory: Dict[str, Tuple[str, Dict[str, Any]]],
) -> Tuple[str, str]:
    if user_id in directory:
        email, meta = directory[user_id]
        return email, _derive_display_name(email, meta)

    if user_id == tenant.user_id and tenant.email:
        return tenant.email, _derive_display_name(tenant.email)

    if hasattr(client, "auth") and hasattr(client.auth, "admin"):
        try:
            res = client.auth.admin.get_user_by_id(user_id)
            u = getattr(res, "user", None)
            if u:
                email = str(getattr(u, "email", "") or "")
                meta = getattr(u, "user_metadata", None) or {}
                if email:
                    return email, _derive_display_name(email, meta if isinstance(meta, dict) else {})
        except Exception:
            pass

    fallback_email = f"member-{user_id[:8]}@traceline.internal"
    return fallback_email, _derive_display_name(fallback_email)


def _get_sorted_team_members(
    client: Client,
    tenant: TenantContext,
    created_by: Optional[str] = None,
) -> List[TeamMemberResponse]:
    res = (
        client.table("team_members")
        .select("user_id, role, joined_at")
        .eq("team_id", tenant.team_id)
        .execute()
    )
    rows = res.data or []
    directory = _fetch_auth_user_directory(client)

    members: List[TeamMemberResponse] = []
    for row in rows:
        uid = str(row.get("user_id", ""))
        raw_role = str(row.get("role", "member")).lower()
        is_leader = raw_role in ("admin", "leader") or (created_by is not None and uid == str(created_by))
        role = "leader" if is_leader else "member"
        joined_at = str(row.get("joined_at") or row.get("created_at") or "")
        email, display_name = _resolve_member_identity(client, uid, tenant, directory)
        members.append(
            TeamMemberResponse(
                user_id=uid,
                email=email,
                display_name=display_name,
                role=role,
                is_current_user=(uid == tenant.user_id),
                joined_at=joined_at,
            )
        )

    members.sort(key=lambda m: (0 if m.role == "leader" else 1, m.joined_at))
    return members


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
    members = _get_sorted_team_members(client, tenant, created_by=team.get("created_by"))
    leader_email = next((m.email for m in members if m.role == "leader"), None)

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
        member_count=len(members),
        leader_email=leader_email,
        stats=TeamStats(
            services_count=services_count,
            documents_count=documents_count,
            open_incidents=open_incidents,
            avg_mttr_minutes=avg_mttr_minutes,
        ),
    )


@router.get("/me/members", response_model=List[TeamMemberResponse], status_code=status.HTTP_200_OK)
async def list_team_members(
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> List[TeamMemberResponse]:
    return _get_sorted_team_members(client, tenant)


@router.delete("/me/members/{target_user_id}", status_code=status.HTTP_200_OK)
async def remove_team_member(
    target_user_id: str,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> Dict[str, str]:
    if tenant.role.lower() not in ("admin", "leader"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the team leader can remove members.",
        )

    if target_user_id == tenant.user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Team leader cannot remove themselves.",
        )

    existing = (
        client.table("team_members")
        .select("user_id")
        .eq("team_id", tenant.team_id)
        .eq("user_id", target_user_id)
        .limit(1)
        .execute()
    )
    if not existing.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Member not found in this team.",
        )

    (
        client.table("team_members")
        .delete()
        .eq("team_id", tenant.team_id)
        .eq("user_id", target_user_id)
        .execute()
    )
    # The removed person knows the old code
    invite_code = _replace_invite_code(client, tenant.team_id, tenant.team_name)
    return {"status": "removed", "user_id": target_user_id, "invite_code": invite_code}


@router.post("/me/invite-code", status_code=status.HTTP_200_OK)
async def replace_invite_code(
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> Dict[str, str]:
    if tenant.role.lower() not in ("admin", "leader"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the team leader can change the invite code.")
    return {"invite_code": _replace_invite_code(client, tenant.team_id, tenant.team_name)}
