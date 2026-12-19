import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, cast

from egressmap_db.models import UsageEvent, User
from fastapi import APIRouter, Query, Response, status
from sqlalchemy import func, select

from app.deps import AdminUser, AuthSvc, CurrentUser, DbSession
from app.errors import ERROR_RESPONSES, ApiError
from app.repositories import users as repo
from app.schemas.auth import Role, RoleUpdate, UserCreate, UserRecord, UserUpdate
from app.security import hash_password

router = APIRouter(prefix="/users", tags=["users"], responses=ERROR_RESPONSES)


def _authorize(actor: User, target_id: uuid.UUID) -> None:
    if actor.role != "admin" and actor.id != target_id:
        raise ApiError(403, "FORBIDDEN", "You can only access your own account.")


async def _record(db: DbSession, user: User) -> UserRecord:
    since = datetime.now(UTC) - timedelta(hours=24)
    count = (
        await db.execute(
            select(func.count())
            .select_from(UsageEvent)
            .where(UsageEvent.user_id == str(user.id), UsageEvent.ts >= since)
        )
    ).scalar_one()
    return UserRecord(
        id=user.id,
        email=user.email,
        role=cast(Role, user.role),
        created_at=user.created_at,  # type: ignore[arg-type]
        requests_last24h=count,
        active=user.deleted_at is None,
    )


@router.get(
    "",
    response_model=list[UserRecord],
    summary="List users (admin)",
    description="Paginated. The total is returned in the `X-Total-Count` header.",
)
async def list_users(
    db: DbSession,
    _: AdminUser,
    response: Response,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    role: Role | None = None,
) -> list[UserRecord]:
    rows, total = await repo.list_page(db, page=page, limit=limit, role=role)
    response.headers["X-Total-Count"] = str(total)
    return [await _record(db, u) for u in rows]


@router.post(
    "",
    response_model=UserRecord,
    status_code=status.HTTP_201_CREATED,
    summary="Create a user (admin)",
)
async def create_user(body: UserCreate, db: DbSession, _: AdminUser) -> UserRecord:
    if await repo.email_taken(db, body.email):
        raise ApiError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email exists.")
    user = await repo.create(db, body.email, hash_password(body.password), role=body.role)
    await db.commit()
    return await _record(db, user)


@router.get("/{user_id}", response_model=UserRecord, summary="Get a user")
async def get_user(user_id: uuid.UUID, db: DbSession, actor: CurrentUser) -> UserRecord:
    _authorize(actor, user_id)
    user = await repo.get_by_id(db, user_id)
    if not user:
        raise ApiError(404, "USER_NOT_FOUND", "User not found.")
    return await _record(db, user)


@router.put("/{user_id}", response_model=UserRecord, summary="Update e-mail and/or password")
async def update_user(
    user_id: uuid.UUID, body: UserUpdate, db: DbSession, actor: CurrentUser
) -> UserRecord:
    _authorize(actor, user_id)
    user = await repo.get_by_id(db, user_id)
    if not user:
        raise ApiError(404, "USER_NOT_FOUND", "User not found.")
    if body.email and body.email.lower() != user.email:
        if await repo.email_taken(db, body.email, exclude=user.id):
            raise ApiError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email exists.")
        user.email = body.email.lower()
    if body.password:
        user.password_hash = hash_password(body.password)
    await db.commit()
    return await _record(db, user)


@router.delete(
    "/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft-delete a user",
    description="Sets `deleted_at` and revokes every refresh token. The user can no longer "
    "sign in or refresh.",
)
async def delete_user(
    user_id: uuid.UUID, db: DbSession, actor: CurrentUser, auth: AuthSvc
) -> Response:
    _authorize(actor, user_id)
    if not await repo.get_by_id(db, user_id):
        raise ApiError(404, "USER_NOT_FOUND", "User not found.")
    await repo.soft_delete(db, user_id)
    await db.commit()
    await auth.revoke_all(user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{user_id}/role", response_model=UserRecord, summary="Change role (admin)")
async def set_role(
    user_id: uuid.UUID, body: RoleUpdate, db: DbSession, _: AdminUser, auth: AuthSvc
) -> UserRecord:
    user = await repo.get_by_id(db, user_id)
    if not user:
        raise ApiError(404, "USER_NOT_FOUND", "User not found.")
    user.role = body.role
    await db.commit()
    await auth.revoke_all(user_id)  # force re-login so the new role is in the next token
    return await _record(db, user)
