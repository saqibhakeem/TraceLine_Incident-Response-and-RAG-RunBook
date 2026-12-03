from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.core.auth import get_current_tenant
from app.core.database import get_supabase_client
from app.schemas.auth import TenantContext
from app.schemas.service import ServiceCreate, ServiceResponse

router = APIRouter(prefix="/services", tags=["services"])


@router.get("", response_model=List[ServiceResponse], status_code=status.HTTP_200_OK)
async def list_services(
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> List[ServiceResponse]:
    res = (
        client.table("services")
        .select("id, team_id, name, stack, sla_minutes, owner_email, created_at")
        .eq("team_id", tenant.team_id)
        .order("name")
        .execute()
    )

    services_data = res.data or []
    return [
        ServiceResponse(
            id=s["id"],
            name=s["name"],
            stack=s.get("stack", ""),
            sla_minutes=int(s.get("sla_minutes", 30)),
            owner_email=s.get("owner_email", ""),
            team_id=s.get("team_id"),
            created_at=s.get("created_at"),
        )
        for s in services_data
    ]


@router.post("", response_model=ServiceResponse, status_code=status.HTTP_201_CREATED)
async def create_service(
    payload: ServiceCreate,
    tenant: TenantContext = Depends(get_current_tenant),
    client: Client = Depends(get_supabase_client),
) -> ServiceResponse:
    service_name = payload.name.strip()

    existing = (
        client.table("services")
        .select("id")
        .eq("team_id", tenant.team_id)
        .eq("name", service_name)
        .limit(1)
        .execute()
    )
    if existing.data:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Service with name '{service_name}' already exists in this team",
        )

    insert_data = {
        "team_id": tenant.team_id,
        "name": service_name,
        "stack": payload.stack.strip(),
        "sla_minutes": payload.sla_minutes,
        "owner_email": payload.owner_email.strip(),
    }

    res = client.table("services").insert(insert_data).execute()
    if not res.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to register service",
        )

    created = res.data[0]
    return ServiceResponse(
        id=created["id"],
        name=created["name"],
        stack=created.get("stack", ""),
        sla_minutes=int(created.get("sla_minutes", 30)),
        owner_email=created.get("owner_email", ""),
        team_id=created.get("team_id"),
        created_at=created.get("created_at"),
    )
