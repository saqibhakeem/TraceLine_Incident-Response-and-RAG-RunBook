import uuid
import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app


@pytest.mark.asyncio
async def test_auth_signup_and_team_onboarding():
    unique_email = f"new-engineer-{uuid.uuid4().hex[:8]}@traceline.internal"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # Signup
        res = await ac.post("/api/v1/auth/signup", json={"email": unique_email, "password": "Password123!"})
        assert res.status_code == 201
        data = res.json()
        token = data.get("access_token")
        assert token is not None

        # New user has no team yet -> 403 Forbidden
        res_me = await ac.get("/api/v1/teams/me", headers={"Authorization": f"Bearer {token}"})
        assert res_me.status_code == 403

        # Create team
        res_team = await ac.post("/api/v1/teams", json={"name": "Platform Engineering"}, headers={"Authorization": f"Bearer {token}"})
        assert res_team.status_code == 201
        team = res_team.json()
        assert team["name"] == "Platform Engineering"
        assert "invite_code" in team

        # Now teams/me succeeds
        res_me_after = await ac.get("/api/v1/teams/me", headers={"Authorization": f"Bearer {token}"})
        assert res_me_after.status_code == 200
        stats = res_me_after.json()
        assert stats["team_name"] == "Platform Engineering"
        assert stats["stats"]["services_count"] == 0


@pytest.mark.asyncio
async def test_auth_demo_login():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.post("/api/v1/auth/demo")
        assert res.status_code == 200
        data = res.json()
        token = data.get("access_token")
        assert token is not None

        # Demo session already has a seeded team workspace
        res_me = await ac.get("/api/v1/teams/me", headers={"Authorization": f"Bearer {token}"})
        assert res_me.status_code == 200
        team_data = res_me.json()
        assert team_data["team_name"] == "Core Infrastructure SRE"
