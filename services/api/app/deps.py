"""FastAPI dependencies shared by routers."""

import uuid
from typing import Annotated

from egressmap_db.models import User
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache import JsonCache
from app.config import Settings
from app.errors import ApiError
from app.repositories import users as users_repo
from app.security import TokenError, decode_token
from app.services.auth import AuthService
from app.services.trial import TrialService

_bearer = HTTPBearer(auto_error=False, description="Access token from POST /auth/login")


async def get_db(request: Request):
    async with request.app.state.session_factory() as session:
        yield session


def get_cache(request: Request) -> JsonCache:
    return request.app.state.cache


def get_app_settings(request: Request) -> Settings:
    return request.app.state.settings


DbSession = Annotated[AsyncSession, Depends(get_db)]
Cache = Annotated[JsonCache, Depends(get_cache)]
AppSettings = Annotated[Settings, Depends(get_app_settings)]


async def get_auth_service(request: Request, db: DbSession) -> AuthService:
    return AuthService(db, request.app.state.valkey, request.app.state.settings)


async def get_current_user(
    request: Request,
    db: DbSession,
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User:
    unauth = ApiError(
        401, "UNAUTHENTICATED", "Authentication required.", headers={"WWW-Authenticate": "Bearer"}
    )
    if creds is None:
        raise unauth
    try:
        claims = decode_token(request.app.state.settings, creds.credentials, "access")
        user = await users_repo.get_by_id(db, uuid.UUID(claims["sub"]))
    except (TokenError, ValueError, KeyError) as exc:
        raise unauth from exc
    if user is None:  # deleted or unknown
        raise unauth
    request.state.user_id = str(user.id)
    return user


async def get_optional_user(
    request: Request,
    db: DbSession,
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> User | None:
    """The signed-in user, or None for anonymous callers. A bad token is still a 401, so an
    expired session is refreshed by the client instead of silently becoming a guest."""
    if creds is None:
        return None
    return await get_current_user(request, db, creds)


def get_trial_service(request: Request) -> TrialService:
    return TrialService(request.app.state.valkey, request.app.state.settings)


async def require_admin(user: Annotated[User, Depends(get_current_user)]) -> User:
    if user.role != "admin":
        raise ApiError(403, "FORBIDDEN", "Administrator role required.")
    return user


AuthSvc = Annotated[AuthService, Depends(get_auth_service)]
CurrentUser = Annotated[User, Depends(get_current_user)]
AdminUser = Annotated[User, Depends(require_admin)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]
Trial = Annotated[TrialService, Depends(get_trial_service)]
