import uuid

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.agents import orchestrator
from app.api.documents import _safe_filename
from app.api.teams import _generate_invite_code
from app.core import rate_limit
from app.core.auth import DEFAULT_DEV_JWT_SECRET
from app.core.config import Settings, settings
from app.core.database import DevSupabaseClient, get_supabase_client
from app.core.http_guard import DEFAULT_LIMIT
from app.core.redact import redact_secrets
from app.main import app
from app.tools.rag_tools import finalize_and_index_postmortem


def api() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def new_user(ac: AsyncClient) -> dict:
    res = await ac.post("/api/v1/auth/signup", json={"email": f"{uuid.uuid4().hex}@example.com", "password": "Password123!"})
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


async def new_team(ac: AsyncClient) -> tuple:
    headers = await new_user(ac)
    team = (await ac.post("/api/v1/teams", json={"name": "Payments"}, headers=headers)).json()
    return headers, team


@pytest.mark.parametrize(
    "line, secret",
    [
        ("DATABASE_URL=postgresql://app:hunter2pass@db.internal:5432/app", "hunter2pass"),
        ("Authorization: Bearer abc.def-123", "abc.def-123"),
        ("aws key AKIAIOSFODNN7EXAMPLE used", "AKIAIOSFODNN7EXAMPLE"),
        ("token ghp_abcdefghijklmnopqrstuvwxyz0123456789", "ghp_abcdefghij"),
        ('{"password": "s3cr3t value", "user": "app"}', "s3cr3t"),
        ("DB_PASSWORD=s3cr3t host=db", "s3cr3t"),
        ("key sk_live_abcdefgh12345678", "sk_live_abcdefgh12345678"),
        ("jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abcDEF123", "eyJzdWIiOiIxMjM0In0"),
        ("-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----", "MIIabc"),
    ],
)
def test_secrets_are_removed_from_logs(line, secret):
    cleaned = redact_secrets(line)
    assert secret not in cleaned
    assert "removed]" in cleaned
    assert redact_secrets(cleaned) == cleaned


@pytest.mark.parametrize(
    "line",
    [
        "FATAL: password authentication failed for user \"app\"",
        "remaining connection slots are reserved: 100/100 at https://db.internal:5432/app",
        "OOM command not allowed when used memory > 'maxmemory'",
        "psql -h localhost -c \"SELECT pg_terminate_backend(pid) FROM pg_stat_activity\"",
        "max_tokens=4096 tokens: 812",
    ],
)
def test_ordinary_log_lines_are_not_changed(line):
    assert redact_secrets(line) == line


def test_invite_codes_cannot_be_guessed():
    codes = {_generate_invite_code("Payments SRE") for _ in range(500)}
    assert len(codes) == 500
    assert all(len(code) == 13 and code.startswith("PAY-") for code in codes)


def test_uploaded_file_names_cannot_hold_paths():
    assert _safe_filename("..\\..\\etc\\passwd.md") == "passwd.md"
    assert _safe_filename("../../runbook.md") == "runbook.md"
    assert "<" not in _safe_filename("<img src=x>.md")


def test_development_secret_is_refused_with_a_live_project():
    live = Settings(SUPABASE_URL="https://abcd.supabase.co", SUPABASE_JWT_SECRET="")
    assert live.is_live_supabase and not live.has_jwt_secret


@pytest.mark.asyncio
async def test_public_development_token_fails_on_a_live_project(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://abcd.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", "")
    monkeypatch.setattr("app.core.database._client_override", DevSupabaseClient())
    forged = jwt.encode({"sub": str(uuid.uuid4()), "aud": "authenticated", "exp": 9999999999}, DEFAULT_DEV_JWT_SECRET, algorithm="HS256")
    async with api() as ac:
        res = await ac.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {forged}"})
    assert res.status_code == 401


@pytest.mark.asyncio
@pytest.mark.parametrize("claims", [{"aud": "authenticated"}, {"aud": "anon", "exp": 9999999999}, {"aud": "authenticated", "exp": 1}])
async def test_tokens_need_an_expiry_and_the_right_audience(claims):
    token = jwt.encode({"sub": str(uuid.uuid4()), **claims}, settings.SUPABASE_JWT_SECRET, algorithm="HS256")
    async with api() as ac:
        res = await ac.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_invite_code_changes_when_a_member_is_removed_or_the_leader_asks():
    async with api() as ac:
        leader, team = await new_team(ac)
        member = await new_user(ac)
        assert (await ac.post("/api/v1/teams/join", json={"invite_code": team["invite_code"].lower()}, headers=member)).status_code == 200
        assert (await ac.post("/api/v1/teams/me/invite-code", headers=member)).status_code == 403

        people = (await ac.get("/api/v1/teams/me/members", headers=leader)).json()
        target = next(p["user_id"] for p in people if not p["is_current_user"])
        assert (await ac.delete(f"/api/v1/teams/me/members/{target}", headers=leader)).status_code == 200
        assert (await ac.post("/api/v1/teams/join", json={"invite_code": team["invite_code"]}, headers=member)).status_code == 404

        fresh = (await ac.post("/api/v1/teams/me/invite-code", headers=leader)).json()["invite_code"]
        assert (await ac.post("/api/v1/teams/join", json={"invite_code": fresh}, headers=member)).status_code == 200


@pytest.mark.asyncio
async def test_join_guesses_are_limited_even_with_forged_addresses(monkeypatch):
    async with api() as ac:
        headers = await new_user(ac)
        monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
        codes = [
            (await ac.post("/api/v1/teams/join", json={"invite_code": f"PAY-{i:04}"}, headers={**headers, "X-Forwarded-For": f"203.0.113.{i}"})).status_code
            for i in range(11)
        ]
    assert codes == [404] * 10 + [429]


@pytest.mark.asyncio
async def test_password_guesses_are_limited_for_each_account(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    body = {"email": f"{uuid.uuid4().hex}@example.com", "password": "Password123!"}
    async with api() as ac:
        codes = [
            (await ac.post("/api/v1/auth/signin", json=body, headers={"X-Forwarded-For": f"198.51.100.{i}"})).status_code for i in range(31)
        ]
    assert codes == [401] * 30 + [429]


@pytest.mark.asyncio
async def test_old_rate_limit_entries_are_removed(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    limiter = rate_limit.SlidingWindowRateLimiter()
    limiter._buckets["old"].append(rate_limit.time.monotonic() - rate_limit.KEEP_SECONDS - 1)
    for _ in range(rate_limit.SWEEP_EVERY):
        await limiter.check(key="new", max_requests=10_000, window_seconds=60)
    assert set(limiter._buckets) == {"new"}


@pytest.mark.asyncio
async def test_large_requests_are_refused_and_headers_are_set():
    async def endless():
        for _ in range(DEFAULT_LIMIT // 65536 + 2):
            yield b"x" * 65536

    async with api() as ac:
        for content in (b"x" * (DEFAULT_LIMIT + 1), endless()):
            res = await ac.post("/api/v1/auth/signin", content=content, headers={"Content-Type": "application/json"})
            assert res.status_code == 413
        health = await ac.get("/api/v1/health", headers={"Origin": "https://evil.vercel.app"})
        assert health.headers["x-content-type-options"] == "nosniff"
        assert "access-control-allow-origin" not in health.headers
        ours = await ac.get("/api/v1/health", headers={"Origin": "https://traceline-rose.vercel.app"})
        assert ours.headers["access-control-allow-origin"] == "https://traceline-rose.vercel.app"


@pytest.mark.asyncio
async def test_resolved_incident_cannot_be_resolved_again(monkeypatch):
    async def already(**_):
        raise orchestrator.AlreadyResolvedError

    monkeypatch.setattr("app.api.incidents.resolve_incident_workflow", already)
    async with api() as ac:
        headers, _ = await new_team(ac)
        res = await ac.post(
            f"/api/v1/incidents/{uuid.uuid4()}/resolve", json={"root_cause": "pool full", "resolution_steps": "restarted"}, headers=headers
        )
    assert res.status_code == 409


@pytest.mark.asyncio
async def test_unreadable_file_gives_a_clear_message():
    async with api() as ac:
        headers, _ = await new_team(ac)
        res = await ac.post(
            "/api/v1/documents/upload", headers=headers, files={"file": ("broken.pdf", b"%PDF-1.4 broken", "application/pdf")}, data={"doc_type": "runbook"}
        )
        assert res.status_code == 400
        assert (await ac.get("/api/v1/documents", headers=headers)).json() == []


@pytest.mark.asyncio
async def test_only_the_first_of_two_resolves_counts():
    client = get_supabase_client()
    incident_id = str(uuid.uuid4())
    client.table("incidents").insert({"id": incident_id, "team_id": "t", "status": "OPEN", "title": "x"}).execute()
    args = dict(client=client, team_id="t", incident_id=incident_id, postmortem_md="# Report\n\nText", mttr_minutes=1.0, sla_breached=False)
    await finalize_and_index_postmortem(**args)
    with pytest.raises(orchestrator.AlreadyResolvedError):
        await finalize_and_index_postmortem(**args)


def test_missing_service_key_does_not_start_an_in_memory_database(monkeypatch):
    monkeypatch.setattr(settings, "SUPABASE_URL", "https://abcd.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "")
    with pytest.raises(RuntimeError):
        get_supabase_client()
