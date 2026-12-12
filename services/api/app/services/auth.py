"""Auth use-cases: register/login/refresh/logout with refresh-token rotation in Valkey."""

import uuid
from typing import cast

from egressmap_db.models import User
from sqlalchemy.ext.asyncio import AsyncSession
from valkey.asyncio import Valkey

from app.config import Settings
from app.errors import ApiError
from app.repositories import users as repo
from app.schemas.auth import Role, TokenResponse, UserOut
from app.security import (
    DUMMY_HASH,
    TokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)

INVALID_CREDENTIALS = ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.")
INVALID_REFRESH = ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired.")


class AuthService:
    def __init__(self, db: AsyncSession, valkey: Valkey, settings: Settings) -> None:
        self.db, self.valkey, self.settings = db, valkey, settings

    async def _issue(self, user: User) -> TokenResponse:
        access = create_access_token(self.settings, user.id, user.email, user.role)
        refresh, jti, ttl = create_refresh_token(self.settings, user.id)
        await self.valkey.set(f"refresh:{user.id}:{jti}", "1", ex=ttl)
        return TokenResponse(
            access_token=access,
            refresh_token=refresh,
            expires_in=self.settings.jwt_access_token_expire_minutes * 60,
            user=UserOut(id=user.id, email=user.email, role=cast(Role, user.role)),
        )

    async def register(self, email: str, password: str) -> TokenResponse:
        if await repo.email_taken(self.db, email):
            raise ApiError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email exists.")
        user = await repo.create(self.db, email, hash_password(password), role="user")
        await self.db.commit()
        return await self._issue(user)

    async def login(self, email: str, password: str) -> TokenResponse:
        user = await repo.get_by_email(self.db, email)
        # Always run one Argon2 verification: no timing or message difference between
        # "unknown e-mail" and "wrong password".
        valid = verify_password(password, user.password_hash if user else DUMMY_HASH)
        if not user or not valid:
            raise INVALID_CREDENTIALS
        return await self._issue(user)

    async def refresh(self, refresh_token: str) -> TokenResponse:
        try:
            claims = decode_token(self.settings, refresh_token, "refresh")
        except TokenError as exc:
            raise INVALID_REFRESH from exc
        jti, user_id = claims["jti"], uuid.UUID(claims["sub"])
        # Single-use: GETDEL makes rotation atomic, so a replayed token is rejected.
        if await self.valkey.getdel(f"refresh:{user_id}:{jti}") is None:
            raise INVALID_REFRESH
        user = await repo.get_by_id(self.db, user_id)
        if not user:
            raise INVALID_REFRESH
        return await self._issue(user)

    async def logout(self, refresh_token: str | None) -> None:
        if not refresh_token:
            return
        try:
            claims = decode_token(self.settings, refresh_token, "refresh")
        except TokenError:
            return
        await self.valkey.delete(f"refresh:{claims['sub']}:{claims['jti']}")

    async def revoke_all(self, user_id: uuid.UUID) -> None:
        async for key in self.valkey.scan_iter(match=f"refresh:{user_id}:*", count=200):
            await self.valkey.delete(key)
