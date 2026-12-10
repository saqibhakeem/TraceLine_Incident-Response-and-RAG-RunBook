from typing import Optional
from pydantic import BaseModel, Field


class TeamCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)


class TeamCreateResponse(BaseModel):
    id: str
    name: str
    invite_code: str
    role: str = "admin"


class TeamJoin(BaseModel):
    invite_code: str = Field(..., min_length=4, max_length=32)


class TeamJoinResponse(BaseModel):
    team_id: str
    name: str
    role: str = "member"


class TeamStats(BaseModel):
    services_count: int = 0
    documents_count: int = 0
    open_incidents: int = 0
    avg_mttr_minutes: float = 0.0


class TeamMemberResponse(BaseModel):
    user_id: str
    email: str
    display_name: str
    role: str
    is_current_user: bool
    joined_at: str


class TeamMeResponse(BaseModel):
    team_id: str
    team_name: str
    invite_code: str
    member_count: int = 1
    leader_email: Optional[str] = None
    stats: TeamStats
