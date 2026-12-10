import time
import uuid
import jwt
import pytest
from httpx import AsyncClient, ASGITransport
from app.core.auth import DEFAULT_DEV_JWT_SECRET
from app.core.config import settings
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

        # Signin returns valid token for the same user
        res_signin = await ac.post("/api/v1/auth/signin", json={"email": unique_email, "password": "Password123!"})
        assert res_signin.status_code == 200
        assert res_signin.json().get("access_token") is not None

        # Wrong password must return 401 Unauthorized
        res_bad_pw = await ac.post("/api/v1/auth/signin", json={"email": unique_email, "password": "WrongPassword999!"})
        assert res_bad_pw.status_code == 401

        # Duplicate signup must return 409 Conflict
        res_dup = await ac.post("/api/v1/auth/signup", json={"email": unique_email, "password": "Password123!"})
        assert res_dup.status_code == 409


@pytest.mark.asyncio
async def test_dev_jwt_rejected_when_supabase_secret_configured(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "prod-supabase-jwt-secret-minimum-32-chars")
    forged_token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "email": "attacker@traceline.internal",
            "aud": "authenticated",
            "exp": int(time.time()) + 3600,
        },
        DEFAULT_DEV_JWT_SECRET,
        algorithm="HS256",
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get("/api/v1/teams/me", headers={"Authorization": f"Bearer {forged_token}"})
        assert res.status_code == 401


@pytest.mark.asyncio
async def test_supabase_oauth_jwt_authenticates_me_and_teams(monkeypatch):
    oauth_secret = "supabase-oauth-jwt-secret-minimum-32-chars"
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", oauth_secret)
    oauth_user_id = str(uuid.uuid4())
    oauth_email = f"oauth-{uuid.uuid4().hex[:8]}@gmail.com"
    oauth_token = jwt.encode(
        {
            "sub": oauth_user_id,
            "email": oauth_email,
            "aud": "authenticated",
            "user_metadata": {"full_name": "Jane OAuth"},
            "exp": int(time.time()) + 3600,
        },
        oauth_secret,
        algorithm="HS256",
    )
    headers = {"Authorization": f"Bearer {oauth_token}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res_me = await ac.get("/api/v1/auth/me", headers=headers)
        assert res_me.status_code == 200
        profile = res_me.json()
        assert profile["user_id"] == oauth_user_id
        assert profile["email"] == oauth_email
        assert profile["display_name"] == "Jane OAuth"

        res_no_team = await ac.get("/api/v1/teams/me", headers=headers)
        assert res_no_team.status_code == 403

        res_create = await ac.post("/api/v1/teams", json={"name": "OAuth SRE"}, headers=headers)
        assert res_create.status_code == 201

        res_team = await ac.get("/api/v1/teams/me", headers=headers)
        assert res_team.status_code == 200
        assert res_team.json()["team_name"] == "OAuth SRE"
