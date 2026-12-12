"""Password hashing (Argon2id via pwdlib) and JWT access/refresh tokens (PyJWT)."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.config import Settings

_hasher = PasswordHash((Argon2Hasher(),))
# Verified against when the e-mail is unknown, so unknown-user and wrong-password cost the same.
DUMMY_HASH = _hasher.hash("egressmap-dummy-password")

TokenType = Literal["access", "refresh"]


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return _hasher.verify(password, password_hash)


class TokenError(Exception):
    pass


def _encode(settings: Settings, claims: dict[str, Any], ttl: timedelta, typ: TokenType) -> str:
    now = datetime.now(UTC)
    payload = {**claims, "typ": typ, "iat": now, "exp": now + ttl}
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def create_access_token(settings: Settings, user_id: uuid.UUID, email: str, role: str) -> str:
    ttl = timedelta(minutes=settings.jwt_access_token_expire_minutes)
    return _encode(settings, {"sub": str(user_id), "email": email, "role": role}, ttl, "access")


def create_refresh_token(settings: Settings, user_id: uuid.UUID) -> tuple[str, str, int]:
    """Returns (token, jti, ttl_seconds)."""
    jti = uuid.uuid4().hex
    ttl = timedelta(days=settings.jwt_refresh_token_expire_days)
    token = _encode(settings, {"sub": str(user_id), "jti": jti}, ttl, "refresh")
    return token, jti, int(ttl.total_seconds())


def decode_token(settings: Settings, token: str, expected: TokenType) -> dict[str, Any]:
    try:
        claims = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError as exc:
        raise TokenError(str(exc)) from exc
    if claims.get("typ") != expected:
        raise TokenError("wrong token type")
    return claims
