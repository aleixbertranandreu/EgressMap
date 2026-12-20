"""The bootstrap admin from `.env`: created on first start, restored on every start after.

`.env` is the source of truth for this one account, so a local stack or a demo can always be
administered: if its password was changed from the UI, it was soft-deleted or demoted, the next
start puts it back. Set `BOOTSTRAP_ADMIN_ENFORCE=false` to only create it once.
"""

from typing import Literal

from egressmap_db.models import User
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories import users as users_repo
from app.security import hash_password, verify_password

Outcome = Literal["created", "restored", "unchanged"]


def _matches(password: str, password_hash: str) -> bool:
    """A hash that cannot even be read (corrupted, unknown scheme) counts as a mismatch."""
    try:
        return verify_password(password, password_hash)
    except Exception:  # pwdlib raises on unknown or malformed hashes
        return False


async def ensure_bootstrap_admin(
    db: AsyncSession, email: str, password: str, *, enforce: bool = True
) -> Outcome:
    stmt = select(User).where(func.lower(User.email) == email.lower())
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        await users_repo.create(db, email, hash_password(password), role="admin")
        return "created"
    if not enforce:
        return "unchanged"
    restored = False
    if user.deleted_at is not None:
        user.deleted_at = None
        restored = True
    if user.role != "admin":
        user.role = "admin"
        restored = True
    if not _matches(password, user.password_hash):
        user.password_hash = hash_password(password)
        restored = True
    return "restored" if restored else "unchanged"
