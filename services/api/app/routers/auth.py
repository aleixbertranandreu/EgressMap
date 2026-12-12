from fastapi import APIRouter, Response, status

from app.deps import AuthSvc
from app.errors import ERROR_RESPONSES
from app.schemas.auth import Credentials, LoginIn, LogoutIn, RefreshIn, TokenResponse

router = APIRouter(prefix="/auth", tags=["auth"], responses=ERROR_RESPONSES)


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=TokenResponse,
    summary="Create an account",
    description="Always creates a `user`-role account (admins are promoted via "
    "`PUT /users/{id}/role`). Returns a token pair so the client is signed in immediately.",
)
async def register(body: Credentials, svc: AuthSvc) -> TokenResponse:
    return await svc.register(body.email, body.password)


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Sign in",
    description="Unknown e-mail and wrong password return the identical `401` body and "
    "take the same time (a dummy Argon2id verification is run), preventing enumeration.",
)
async def login(body: LoginIn, svc: AuthSvc) -> TokenResponse:
    return await svc.login(body.email, body.password)


@router.post(
    "/refresh",
    response_model=TokenResponse,
    summary="Rotate the refresh token",
    description="Single-use refresh tokens: the presented token is revoked and a new "
    "access + refresh pair is issued. Replaying a used token yields `401`.",
)
async def refresh(body: RefreshIn, svc: AuthSvc) -> TokenResponse:
    return await svc.refresh(body.refresh_token)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke the refresh token",
    description="Idempotent: always `204`, even if the token was already invalid.",
)
async def logout(body: LogoutIn, svc: AuthSvc) -> Response:
    await svc.logout(body.refresh_token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
