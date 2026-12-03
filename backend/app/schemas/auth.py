from pydantic import BaseModel


class AuthenticatedUser(BaseModel):
    user_id: str
    email: str = ""


class TenantContext(BaseModel):
    team_id: str
    team_name: str
    role: str
    user_id: str
    email: str = ""
