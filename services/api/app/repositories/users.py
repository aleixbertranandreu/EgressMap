import uuid
from datetime import UTC, datetime

from egressmap_db.models import User
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession


async def get_by_email(db: AsyncSession, email: str) -> User | None:
    stmt = select(User).where(func.lower(User.email) == email.lower(), User.deleted_at.is_(None))
    return (await db.execute(stmt)).scalar_one_or_none()


async def get_by_id(db: AsyncSession, user_id: uuid.UUID) -> User | None:
    stmt = select(User).where(User.id == user_id, User.deleted_at.is_(None))
    return (await db.execute(stmt)).scalar_one_or_none()


async def email_taken(db: AsyncSession, email: str, *, exclude: uuid.UUID | None = None) -> bool:
    stmt = select(User.id).where(func.lower(User.email) == email.lower())
    if exclude:
        stmt = stmt.where(User.id != exclude)
    return (await db.execute(stmt)).first() is not None


async def create(db: AsyncSession, email: str, password_hash: str, role: str = "user") -> User:
    user = User(email=email.lower(), password_hash=password_hash, role=role)
    db.add(user)
    await db.flush()
    return user


async def list_page(
    db: AsyncSession, *, page: int, limit: int, role: str | None
) -> tuple[list[User], int]:
    base = select(User).where(User.deleted_at.is_(None))
    if role:
        base = base.where(User.role == role)
    total = (await db.execute(select(func.count()).select_from(base.subquery()))).scalar_one()
    rows = await db.execute(
        base.order_by(User.created_at.desc()).offset((page - 1) * limit).limit(limit)
    )
    return list(rows.scalars()), total


async def soft_delete(db: AsyncSession, user_id: uuid.UUID) -> None:
    await db.execute(update(User).where(User.id == user_id).values(deleted_at=datetime.now(UTC)))
