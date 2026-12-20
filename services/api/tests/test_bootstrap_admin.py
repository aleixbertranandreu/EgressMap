from sqlalchemy import text

from app.services.bootstrap import ensure_bootstrap_admin
from tests.conftest import ADMIN_PASSWORD

ADMIN = "admin@egressmap.local"


async def _login(api, password: str) -> int:
    r = await api.post("/auth/login", json={"email": ADMIN, "password": password})
    return r.status_code


async def test_start_restores_an_admin_changed_from_the_ui(live_app, api):
    factory = live_app.state.session_factory
    async with live_app.state.engine.begin() as conn:
        await conn.execute(
            text(
                "UPDATE users SET password_hash = 'x', role = 'user', deleted_at = now() WHERE email = :e"
            ),
            {"e": ADMIN},
        )
    assert await _login(api, ADMIN_PASSWORD) == 401

    async with factory.begin() as db:
        assert await ensure_bootstrap_admin(db, ADMIN, ADMIN_PASSWORD) == "restored"
    assert await _login(api, ADMIN_PASSWORD) == 200

    async with factory.begin() as db:
        assert await ensure_bootstrap_admin(db, ADMIN, ADMIN_PASSWORD) == "unchanged"


async def test_enforce_off_leaves_an_existing_admin_alone(live_app):
    async with live_app.state.session_factory.begin() as db:
        assert (
            await ensure_bootstrap_admin(db, ADMIN, "another-password", enforce=False)
            == "unchanged"
        )
