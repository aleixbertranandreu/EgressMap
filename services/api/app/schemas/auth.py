import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, EmailStr, Field, StringConstraints

from app.schemas.base import ApiModel

Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
Role = Literal["user", "admin"]


class Credentials(BaseModel):
    email: EmailStr
    password: Password


class LoginIn(BaseModel):
    # No format/length rules beyond sane maxima: a malformed e-mail or short password must look
    # like any other wrong credential (and bootstrap/dev addresses such as *.local must work).
    email: str = Field(max_length=320)
    password: str = Field(max_length=128)


class RefreshIn(BaseModel):
    refresh_token: str


class LogoutIn(BaseModel):
    refresh_token: str | None = None


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    role: Role


class TokenResponse(BaseModel):
    """OAuth-style token payload (snake_case by convention)."""

    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int
    user: UserOut


class UserUpdate(BaseModel):
    email: EmailStr | None = None
    password: Password | None = None


class UserCreate(BaseModel):
    email: EmailStr
    password: Password
    role: Role = "user"


class RoleUpdate(BaseModel):
    role: Role


class UserRecord(ApiModel):
    id: uuid.UUID
    email: str
    role: Role
    created_at: datetime
    requests_last24h: int = Field(0, alias="requestsLast24h")
    active: bool = True
