"""B1 — auth & RBAC against real CockroachDB + Valkey (skipped when the stack is down)."""

CREDS = {"email": "ana@example.com", "password": "correct-horse-9"}


async def _register(api, **over):
    return await api.post("/auth/register", json={**CREDS, **over})


async def test_register_creates_user_role_and_signs_in(api):
    r = await _register(api)
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["role"] == "user"
    assert body["token_type"] == "bearer" and body["access_token"] and body["refresh_token"]


async def test_register_cannot_choose_admin_role(api):
    r = await _register(api, role="admin")
    assert r.json()["user"]["role"] == "user"


async def test_register_duplicate_email_conflicts_case_insensitively(api):
    await _register(api)
    r = await _register(api, email="ANA@Example.com")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"


async def test_register_rejects_weak_password_and_bad_email(api):
    assert (await _register(api, password="short")).status_code == 422
    assert (await _register(api, email="not-an-email")).status_code == 422


async def test_login_failures_are_indistinguishable(api):
    await _register(api)
    wrong = await api.post("/auth/login", json={**CREDS, "password": "wrong-password"})
    ghost = await api.post("/auth/login", json={"email": "ghost@example.com", "password": "x"})
    assert wrong.status_code == ghost.status_code == 401

    def strip(r):
        return {k: v for k, v in r.json()["error"].items() if k != "request_id"}

    assert strip(wrong) == strip(ghost)


async def test_login_succeeds_and_token_grants_access(api):
    await _register(api)
    login = (await api.post("/auth/login", json=CREDS)).json()
    uid, h = login["user"]["id"], {"Authorization": f"Bearer {login['access_token']}"}
    me = await api.get(f"/users/{uid}", headers=h)
    assert me.status_code == 200 and me.json()["email"] == CREDS["email"]
    assert (await api.get(f"/users/{uid}")).status_code == 401


async def test_refresh_rotates_and_rejects_replay(api):
    first = (await _register(api)).json()
    rotated = await api.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert rotated.status_code == 200
    assert rotated.json()["refresh_token"] != first["refresh_token"]
    replay = await api.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"


async def test_access_token_cannot_be_used_as_refresh(api):
    tokens = (await _register(api)).json()
    r = await api.post("/auth/refresh", json={"refresh_token": tokens["access_token"]})
    assert r.status_code == 401


async def test_logout_revokes_refresh_token_and_is_idempotent(api):
    tokens = (await _register(api)).json()
    body = {"refresh_token": tokens["refresh_token"]}
    assert (await api.post("/auth/logout", json=body)).status_code == 204
    assert (await api.post("/auth/logout", json=body)).status_code == 204
    assert (await api.post("/auth/refresh", json=body)).status_code == 401


async def test_rbac_user_cannot_list_or_promote(api):
    tokens = (await _register(api)).json()
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (await api.get("/users", headers=h)).status_code == 403
    uid = tokens["user"]["id"]
    assert (
        await api.put(f"/users/{uid}/role", headers=h, json={"role": "admin"})
    ).status_code == 403


async def test_users_cannot_read_each_other(api):
    a = (await _register(api)).json()
    b = (await _register(api, email="bob@example.com")).json()
    h = {"Authorization": f"Bearer {a['access_token']}"}
    assert (await api.get(f"/users/{b['user']['id']}", headers=h)).status_code == 403


async def test_admin_lists_paginates_and_filters_by_role(api, admin_headers):
    await _register(api)
    r = await api.get("/users?page=1&limit=1&role=user", headers=admin_headers)
    assert r.status_code == 200
    assert r.headers["x-total-count"] == "1" and len(r.json()) == 1
    assert {"id", "email", "role", "createdAt", "requestsLast24h", "active"} <= set(r.json()[0])


async def test_role_change_revokes_sessions(api, admin_headers):
    tokens = (await _register(api)).json()
    uid = tokens["user"]["id"]
    promoted = await api.put(f"/users/{uid}/role", headers=admin_headers, json={"role": "admin"})
    assert promoted.status_code == 200 and promoted.json()["role"] == "admin"
    stale = await api.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert stale.status_code == 401


async def test_update_profile_and_email_conflict(api):
    a = (await _register(api)).json()
    await _register(api, email="bob@example.com")
    h, uid = {"Authorization": f"Bearer {a['access_token']}"}, a["user"]["id"]
    ok = await api.put(f"/users/{uid}", headers=h, json={"email": "new@example.com"})
    assert ok.status_code == 200 and ok.json()["email"] == "new@example.com"
    clash = await api.put(f"/users/{uid}", headers=h, json={"email": "bob@example.com"})
    assert clash.status_code == 409


async def test_soft_delete_blocks_login_refresh_and_old_tokens(api):
    tokens = (await _register(api)).json()
    uid, h = tokens["user"]["id"], {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (await api.delete(f"/users/{uid}", headers=h)).status_code == 204
    assert (await api.post("/auth/login", json=CREDS)).status_code == 401
    assert (
        await api.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    ).status_code == 401
    assert (await api.get(f"/users/{uid}", headers=h)).status_code == 401


async def test_bootstrap_admin_exists_and_is_idempotent(api, admin_headers):
    r = await api.get("/users?role=admin", headers=admin_headers)
    assert [u["email"] for u in r.json()] == ["admin@egressmap.local"]


async def test_admin_creates_user_and_users_cannot(api, admin_headers):
    body = {"email": "carol@example.com", "password": "a-long-password", "role": "admin"}
    created = await api.post("/users", headers=admin_headers, json=body)
    assert created.status_code == 201 and created.json()["role"] == "admin"
    assert (await api.post("/users", headers=admin_headers, json=body)).status_code == 409
    tokens = (await _register(api)).json()
    h = {"Authorization": f"Bearer {tokens['access_token']}"}
    assert (
        await api.post("/users", headers=h, json={**body, "email": "x@y.com"})
    ).status_code == 403
