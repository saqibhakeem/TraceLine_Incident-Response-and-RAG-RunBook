import pytest
from httpx import AsyncClient, ASGITransport
from app.core.config import settings
from app.main import app


@pytest.mark.asyncio
async def test_signin_rate_limit_returns_429_with_retry_after(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        headers = {"X-Forwarded-For": "203.0.113.10"}
        for _ in range(15):
            res = await ac.post(
                "/api/v1/auth/signin",
                headers=headers,
                json={"email": "nonexistent@traceline.internal", "password": "Password123!"},
            )
            assert res.status_code == 401

        blocked = await ac.post(
            "/api/v1/auth/signin",
            headers=headers,
            json={"email": "nonexistent@traceline.internal", "password": "Password123!"},
        )
        assert blocked.status_code == 429
        assert "Retry-After" in blocked.headers
        assert int(blocked.headers["Retry-After"]) >= 1

        # A different client IP is not blocked
        other_ip = await ac.post(
            "/api/v1/auth/signin",
            headers={"X-Forwarded-For": "203.0.113.11"},
            json={"email": "nonexistent@traceline.internal", "password": "Password123!"},
        )
        assert other_ip.status_code == 401
