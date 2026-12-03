import uuid
import pytest
from tests.conftest import create_token


def test_health_check(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert res.json()["embedder_loaded"] is True


def test_auth_missing_token(client):
    res = client.get("/api/v1/teams/me")
    assert res.status_code == 401
    assert "Missing or invalid" in res.json()["detail"]


def test_auth_invalid_token(client):
    res = client.get("/api/v1/teams/me", headers={"Authorization": "Bearer invalid.token.value"})
    assert res.status_code == 401


def test_auth_fallback_to_supabase_auth(client, mock_supabase):
    asymmetric_token = "es256-asymmetric-mock-token"
    user_id = str(uuid.uuid4())
    mock_supabase.auth.fallback_users[asymmetric_token] = {
        "id": user_id,
        "email": "es256_user@example.com",
    }

    team_id = str(uuid.uuid4())
    mock_supabase.store["teams"].append({
        "id": team_id,
        "name": "Infra SRE",
        "invite_code": "INF-9999",
    })
    mock_supabase.store["team_members"].append({
        "user_id": user_id,
        "team_id": team_id,
        "role": "admin",
    })

    res = client.get(
        "/api/v1/teams/me",
        headers={"Authorization": f"Bearer {asymmetric_token}"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["team_id"] == team_id
    assert data["team_name"] == "Infra SRE"


def test_tenant_isolation_and_team_lifecycle(client):
    user_a_id = str(uuid.uuid4())
    user_b_id = str(uuid.uuid4())
    token_a = create_token(user_a_id, "user_a@acme.dev")
    token_b = create_token(user_b_id, "user_b@acme.dev")

    # User A has no team yet -> 403 on tenant routes
    res = client.get("/api/v1/teams/me", headers={"Authorization": f"Bearer {token_a}"})
    assert res.status_code == 403

    # User A creates a team
    create_res = client.post(
        "/api/v1/teams",
        headers={"Authorization": f"Bearer {token_a}"},
        json={"name": "Core Payments SRE"},
    )
    assert create_res.status_code == 201
    team_a_data = create_res.json()
    assert team_a_data["name"] == "Core Payments SRE"
    assert team_a_data["role"] == "admin"
    invite_code_a = team_a_data["invite_code"]
    team_a_id = team_a_data["id"]

    # User A queries /teams/me -> stats.avg_mttr_minutes defaults to 0.0
    me_res = client.get("/api/v1/teams/me", headers={"Authorization": f"Bearer {token_a}"})
    assert me_res.status_code == 200
    me_data = me_res.json()
    assert me_data["team_id"] == team_a_id
    assert me_data["team_name"] == "Core Payments SRE"
    assert me_data["invite_code"] == invite_code_a
    assert me_data["stats"] == {
        "services_count": 0,
        "documents_count": 0,
        "open_incidents": 0,
        "avg_mttr_minutes": 0.0,
    }

    # User B joins User A's team via invite code
    join_res = client.post(
        "/api/v1/teams/join",
        headers={"Authorization": f"Bearer {token_b}"},
        json={"invite_code": invite_code_a},
    )
    assert join_res.status_code == 200
    assert join_res.json() == {
        "team_id": team_a_id,
        "name": "Core Payments SRE",
        "role": "member",
    }


def test_services_registry_and_stats(client, mock_supabase):
    user_id = str(uuid.uuid4())
    token = create_token(user_id, "sre@acme.dev")

    # Create team
    create_res = client.post(
        "/api/v1/teams",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Database Operations"},
    )
    team_id = create_res.json()["id"]

    # Register service
    svc_res = client.post(
        "/api/v1/services",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "postgres-primary",
            "stack": "PostgreSQL 16",
            "sla_minutes": 15,
            "owner_email": "oncall@acme.dev",
        },
    )
    assert svc_res.status_code == 201
    svc_data = svc_res.json()
    assert svc_data["name"] == "postgres-primary"
    assert svc_data["stack"] == "PostgreSQL 16"
    assert svc_data["sla_minutes"] == 15
    assert svc_data["owner_email"] == "oncall@acme.dev"

    # Duplicate service name in same team -> 409
    dup_res = client.post(
        "/api/v1/services",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "postgres-primary",
            "stack": "PostgreSQL 16",
            "sla_minutes": 15,
            "owner_email": "oncall@acme.dev",
        },
    )
    assert dup_res.status_code == 409

    # List services
    list_res = client.get("/api/v1/services", headers={"Authorization": f"Bearer {token}"})
    assert list_res.status_code == 200
    services = list_res.json()
    assert len(services) == 1
    assert services[0]["name"] == "postgres-primary"

    # Add resolved incident with mttr_minutes to test avg_mttr_minutes calculation
    mock_supabase.store["incidents"].append({
        "id": str(uuid.uuid4()),
        "team_id": team_id,
        "status": "RESOLVED",
        "mttr_minutes": 14.5,
    })

    me_res = client.get("/api/v1/teams/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    stats = me_res.json()["stats"]
    assert stats["services_count"] == 1
    assert stats["avg_mttr_minutes"] == 14.5
