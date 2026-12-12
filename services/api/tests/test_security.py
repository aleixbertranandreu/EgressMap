import uuid
from datetime import timedelta

import jwt
import pytest

from app.config import Settings
from app.security import (
    DUMMY_HASH,
    TokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)

SETTINGS = Settings(jwt_secret_key="unit-test-secret-unit-test-secret-1234")


def test_password_hash_is_argon2id_and_salted():
    a, b = hash_password("correct-horse"), hash_password("correct-horse")
    assert a.startswith("$argon2id$")
    assert a != b
    assert verify_password("correct-horse", a)
    assert not verify_password("wrong", a)


def test_dummy_hash_never_matches():
    assert DUMMY_HASH.startswith("$argon2id$")
    assert not verify_password("anything", DUMMY_HASH)


def test_access_token_round_trip_carries_identity():
    uid = uuid.uuid4()
    claims = decode_token(
        SETTINGS, create_access_token(SETTINGS, uid, "a@b.com", "admin"), "access"
    )
    assert (claims["sub"], claims["email"], claims["role"], claims["typ"]) == (
        str(uid),
        "a@b.com",
        "admin",
        "access",
    )


def test_token_types_are_not_interchangeable():
    uid = uuid.uuid4()
    refresh, jti, ttl = create_refresh_token(SETTINGS, uid)
    assert ttl == SETTINGS.jwt_refresh_token_expire_days * 86400
    assert decode_token(SETTINGS, refresh, "refresh")["jti"] == jti
    with pytest.raises(TokenError):
        decode_token(SETTINGS, refresh, "access")
    with pytest.raises(TokenError):
        decode_token(SETTINGS, create_access_token(SETTINGS, uid, "a@b.com", "user"), "refresh")


def test_expired_and_tampered_tokens_are_rejected():
    expired = jwt.encode(
        {"sub": "x", "typ": "access", "exp": 1}, SETTINGS.jwt_secret_key, algorithm="HS256"
    )
    with pytest.raises(TokenError):
        decode_token(SETTINGS, expired, "access")
    good = create_access_token(SETTINGS, uuid.uuid4(), "a@b.com", "user")
    with pytest.raises(TokenError):
        decode_token(SETTINGS, good[:-2] + "xx", "access")
    forged = jwt.encode(
        {"typ": "access", "sub": "x"}, "another-secret-another-secret-12345", "HS256"
    )
    with pytest.raises(TokenError):
        decode_token(SETTINGS, forged, "access")


def test_access_ttl_is_short():
    assert timedelta(minutes=SETTINGS.jwt_access_token_expire_minutes) <= timedelta(minutes=30)
