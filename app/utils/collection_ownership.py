"""
Helpers for organization-scoped collection history filtering.
"""
import time
import threading
from typing import Dict, Iterable, Optional, Set, Tuple

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_local import decode_access_token, get_user_by_username
from app.database import get_db
from app.models.collection_ownership import CollectionOwnership
from app.models.user import User

_pending_owners_lock = threading.Lock()
_pending_owners: Dict[Tuple[str, str, str], dict] = {}
_PENDING_OWNER_TTL_SECONDS = 6 * 60 * 60
COLLECTION_SCOPE_ALL_DEPARTMENTS = "all_departments"


def normalize_department(value: Optional[str]) -> str:
    return (value or "").strip()


async def get_optional_local_user(
    authorization: Optional[str] = Header(None),
    x_dfir_auth_token: Optional[str] = Header(None),
    db: AsyncSession = Depends(get_db),
) -> Optional[User]:
    token = x_dfir_auth_token
    if not token and authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
    if not token:
        return None

    try:
        payload = decode_access_token(token)
        username = payload.get("sub")
        if not username:
            return None
        user = await get_user_by_username(db, username)
        if not user or not user.is_active:
            return None
        return user
    except Exception:
        return None


def user_department(user: Optional[User]) -> str:
    return normalize_department(getattr(user, "department", None))


def user_collection_scope(user: Optional[User]) -> str:
    return (getattr(user, "collection_scope", None) or "own_department").strip()


def user_can_view_all_collections(user: Optional[User]) -> bool:
    return user_collection_scope(user) == COLLECTION_SCOPE_ALL_DEPARTMENTS


def collection_owner_matches_user(owner_department: Optional[str], user: Optional[User]) -> bool:
    if not user:
        return False
    if user_can_view_all_collections(user):
        return True
    return normalize_department(owner_department) == user_department(user)


def register_pending_collection_owner(
    *,
    collection_type: str,
    client_id: Optional[str],
    user: Optional[User],
) -> None:
    if not collection_type or not client_id or not user:
        return

    key = (collection_type, client_id, user.username)
    with _pending_owners_lock:
        _pending_owners[key] = {
            "collection_type": collection_type,
            "client_id": client_id,
            "owner_username": user.username,
            "owner_department": user_department(user),
            "started_at": time.time(),
        }


def unregister_pending_collection_owner(
    *,
    collection_type: str,
    client_id: Optional[str],
    user: Optional[User],
) -> None:
    if not collection_type or not client_id or not user:
        return

    key = (collection_type, client_id, user.username)
    with _pending_owners_lock:
        _pending_owners.pop(key, None)


def get_pending_collection_owner(
    *,
    collection_type: str,
    client_id: Optional[str],
    user: Optional[User],
) -> Optional[dict]:
    if not collection_type or not client_id or not user:
        return None

    now = time.time()
    key = (collection_type, client_id, user.username)
    with _pending_owners_lock:
        for pending_key, pending in list(_pending_owners.items()):
            if now - pending.get("started_at", 0) > _PENDING_OWNER_TTL_SECONDS:
                _pending_owners.pop(pending_key, None)

        pending = _pending_owners.get(key)
        if not pending:
            return None
        if pending.get("owner_department") != user_department(user):
            return None
        return dict(pending)


async def record_collection_owner(
    *,
    db: AsyncSession,
    collection_type: str,
    client_id: Optional[str],
    flow_id: Optional[str],
    user: Optional[User],
) -> None:
    if not flow_id or not user:
        return

    existing = await db.execute(
        select(CollectionOwnership).where(CollectionOwnership.flow_id == flow_id)
    )
    record = existing.scalar_one_or_none()
    if not record:
        record = CollectionOwnership(flow_id=flow_id)
        db.add(record)

    record.collection_type = collection_type
    record.client_id = client_id
    record.owner_username = user.username
    record.owner_department = user_department(user)
    await db.commit()


async def get_allowed_flow_ids(
    *,
    db: AsyncSession,
    collection_type: str,
    user: Optional[User],
    client_id: Optional[str] = None,
) -> Set[str]:
    if not user:
        return set()

    stmt = select(CollectionOwnership.flow_id).where(
        CollectionOwnership.collection_type == collection_type,
    )
    if not user_can_view_all_collections(user):
        stmt = stmt.where(CollectionOwnership.owner_department == user_department(user))
    if client_id:
        stmt = stmt.where(CollectionOwnership.client_id == client_id)

    result = await db.execute(stmt)
    return {row[0] for row in result.all() if row[0]}


async def get_collection_owner_map(
    *,
    db: AsyncSession,
    collection_type: str,
    flow_ids: Iterable[str],
) -> Dict[str, dict]:
    ids = [flow_id for flow_id in set(flow_ids) if flow_id]
    if not ids:
        return {}

    result = await db.execute(
        select(
            CollectionOwnership.flow_id,
            CollectionOwnership.owner_username,
            CollectionOwnership.owner_department,
        ).where(
            CollectionOwnership.collection_type == collection_type,
            CollectionOwnership.flow_id.in_(ids),
        )
    )
    return {
        row[0]: {
            "owner_username": row[1],
            "owner_department": row[2],
        }
        for row in result.all()
    }


def filter_by_allowed_flow_ids(items: Iterable, allowed_flow_ids: Set[str]) -> list:
    return [item for item in items if getattr(item, "flow_id", None) in allowed_flow_ids]
