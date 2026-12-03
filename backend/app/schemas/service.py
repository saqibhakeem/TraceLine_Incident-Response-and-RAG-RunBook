from typing import Optional
from pydantic import BaseModel, Field


class ServiceCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    stack: str = Field(default="", max_length=100)
    sla_minutes: int = Field(default=30, ge=1, le=10080)
    owner_email: str = Field(default="", max_length=255)


class ServiceResponse(BaseModel):
    id: str
    name: str
    stack: str = ""
    sla_minutes: int = 30
    owner_email: str = ""
    team_id: Optional[str] = None
    created_at: Optional[str] = None
