import uuid
from tests.conftest import create_token


def test_team_roster_leader_isolation_and_removal(client):
    leader_id = str(uuid.uuid4())
    member_id = str(uuid.uuid4())
    outsider_id = str(uuid.uuid4())

    leader_token = create_token(leader_id, "leader@alpha.dev")
    member_token = create_token(member_id, "member@alpha.dev")
    outsider_token = create_token(outsider_id, "outsider@beta.dev")

    # Leader creates Team Alpha
    res_create = client.post(
        "/api/v1/teams",
        json={"name": "Team Alpha"},
        headers={"Authorization": f"Bearer {leader_token}"},
    )
    assert res_create.status_code == 201
    invite_code = res_create.json()["invite_code"]

    # Member joins Team Alpha
    res_join = client.post(
        "/api/v1/teams/join",
        json={"invite_code": invite_code},
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert res_join.status_code == 200

    # Outsider creates Team Beta
    res_beta = client.post(
        "/api/v1/teams",
        json={"name": "Team Beta"},
        headers={"Authorization": f"Bearer {outsider_token}"},
    )
    assert res_beta.status_code == 201

    # GET /teams/me includes member_count and leader_email
    me_res = client.get(
        "/api/v1/teams/me",
        headers={"Authorization": f"Bearer {leader_token}"},
    )
    assert me_res.status_code == 200
    me_data = me_res.json()
    assert me_data["member_count"] == 2
    assert me_data["leader_email"] == "leader@alpha.dev"

    # GET /teams/me/members returns leader first and enforces team_id isolation
    roster_res = client.get(
        "/api/v1/teams/me/members",
        headers={"Authorization": f"Bearer {leader_token}"},
    )
    assert roster_res.status_code == 200
    members = roster_res.json()
    assert len(members) == 2
    assert members[0]["user_id"] == leader_id
    assert members[0]["role"] == "leader"
    assert members[0]["is_current_user"] is True
    assert members[1]["user_id"] == member_id
    assert members[1]["role"] == "member"
    assert members[1]["is_current_user"] is False

    # Outsider only sees Team Beta (1 member)
    beta_roster = client.get(
        "/api/v1/teams/me/members",
        headers={"Authorization": f"Bearer {outsider_token}"},
    )
    assert beta_roster.status_code == 200
    assert len(beta_roster.json()) == 1
    assert beta_roster.json()[0]["user_id"] == outsider_id

    # Non-leader attempting to remove a member receives 403
    forbidden = client.delete(
        f"/api/v1/teams/me/members/{leader_id}",
        headers={"Authorization": f"Bearer {member_token}"},
    )
    assert forbidden.status_code == 403

    # Leader attempting to remove themselves receives 400
    self_remove = client.delete(
        f"/api/v1/teams/me/members/{leader_id}",
        headers={"Authorization": f"Bearer {leader_token}"},
    )
    assert self_remove.status_code == 400

    # Leader removes member cleanly
    removed = client.delete(
        f"/api/v1/teams/me/members/{member_id}",
        headers={"Authorization": f"Bearer {leader_token}"},
    )
    assert removed.status_code == 200
    assert removed.json()["user_id"] == member_id

    # Roster now has 1 member
    after_res = client.get(
        "/api/v1/teams/me/members",
        headers={"Authorization": f"Bearer {leader_token}"},
    )
    assert len(after_res.json()) == 1
