"""
Authentication & user management API endpoints.

Routes are mounted under /api/auth/* and are independent from existing endpoints.
Existing endpoints are NOT protected by this system — login is only a frontend gate.
"""
import logging
import re
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_local import (
    authenticate_user,
    create_access_token,
    get_current_admin,
    get_current_user,
    get_user_by_id,
    get_user_by_username,
    hash_password,
    verify_password,
)
from app.database import get_db
from app.models.user import User

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["auth"])

COLLECTION_SCOPE_OWN_DEPARTMENT = "own_department"
COLLECTION_SCOPE_ALL_DEPARTMENTS = "all_departments"
VALID_COLLECTION_SCOPES = {
    COLLECTION_SCOPE_OWN_DEPARTMENT,
    COLLECTION_SCOPE_ALL_DEPARTMENTS,
}


def _normalize_collection_scope(value: Optional[str]) -> str:
    scope = (value or COLLECTION_SCOPE_OWN_DEPARTMENT).strip()
    if scope not in VALID_COLLECTION_SCOPES:
        raise ValueError("Invalid collection visibility scope")
    return scope


# ----------------------------- Schemas -----------------------------
class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


class LoginRequest(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    username: str
    email: Optional[str] = None
    full_name: Optional[str] = None
    department: Optional[str] = None
    collection_scope: str = COLLECTION_SCOPE_OWN_DEPARTMENT
    is_active: bool
    is_admin: bool
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


# --------------- Password complexity ---------------
# NIST SP 800-63B inspired: min 8 chars, must include uppercase, lowercase,
# digit, and special character.  The frontend also validates in real-time so
# users get immediate feedback; this is the server-side safety net.
_PW_MIN_LEN = 8
_PW_RULES = [
    (r"[A-Z]", "uppercase letter (A-Z)"),
    (r"[a-z]", "lowercase letter (a-z)"),
    (r"[0-9]", "digit (0-9)"),
    (r"[^A-Za-z0-9]", "special character (!@#$%^&* etc.)"),
]


def _validate_password_complexity(pw: str) -> str:
    """Raise ValueError if password does not meet complexity requirements.

    Accepts both plain passwords and prehashed "sha256:..." strings.
    Prehashed values are already validated client-side, so we skip
    server-side complexity checks for them.
    """
    if pw.startswith("sha256:"):
        return pw  # client already validated
    if len(pw) < _PW_MIN_LEN:
        raise ValueError(f"Password must be at least {_PW_MIN_LEN} characters")
    missing = [desc for pattern, desc in _PW_RULES if not re.search(pattern, pw)]
    if missing:
        raise ValueError(f"Password must contain: {', '.join(missing)}")
    return pw


class UserCreateRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=64)
    password: str = Field(..., min_length=8)
    email: Optional[str] = None
    full_name: Optional[str] = None
    department: Optional[str] = None
    collection_scope: str = COLLECTION_SCOPE_OWN_DEPARTMENT
    is_admin: bool = False
    is_active: bool = True

    @field_validator("password")
    @classmethod
    def check_password(cls, v):
        return _validate_password_complexity(v)

    @field_validator("collection_scope")
    @classmethod
    def check_collection_scope(cls, v):
        return _normalize_collection_scope(v)


class UserUpdateRequest(BaseModel):
    email: Optional[str] = None
    full_name: Optional[str] = None
    department: Optional[str] = None
    collection_scope: Optional[str] = None
    is_admin: Optional[bool] = None
    is_active: Optional[bool] = None

    @field_validator("collection_scope")
    @classmethod
    def check_collection_scope(cls, v):
        if v is None:
            return v
        return _normalize_collection_scope(v)


class PasswordChangeRequest(BaseModel):
    current_password: Optional[str] = None  # required when user changes own password
    new_password: str = Field(..., min_length=8)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, v):
        return _validate_password_complexity(v)


# ----------------------------- Auth endpoints -----------------------------
@router.post("/login", response_model=TokenResponse)
async def login_json(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    """Login with JSON body. Returns JWT + user info."""
    user = await authenticate_user(db, payload.username, payload.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    token = create_access_token(subject=user.username, extra_claims={"uid": user.id, "is_admin": user.is_admin})
    return TokenResponse(access_token=token, user=user.to_dict())


@router.post("/login/form", response_model=TokenResponse)
async def login_form(form_data: OAuth2PasswordRequestForm = Depends(), db: AsyncSession = Depends(get_db)):
    """OAuth2 password-flow compatible login (form-encoded)."""
    user = await authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = create_access_token(subject=user.username, extra_claims={"uid": user.id, "is_admin": user.is_admin})
    return TokenResponse(access_token=token, user=user.to_dict())


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)):
    return UserOut(**current_user.to_dict())


@router.post("/logout")
async def logout():
    """No-op on the server side; the client should drop the token."""
    return {"status": "ok", "message": "Token discarded client-side"}


class ProfileUpdateRequest(BaseModel):
    email: Optional[str] = None
    full_name: Optional[str] = None


@router.put("/me/profile")
async def update_own_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update own profile. Username and department are managed by administrators."""
    if payload.email is not None:
        current_user.email = payload.email
    if payload.full_name is not None:
        current_user.full_name = payload.full_name
    await db.commit()
    await db.refresh(current_user)
    return UserOut(**current_user.to_dict())


@router.put("/me/password")
async def change_own_password(
    payload: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not payload.current_password:
        raise HTTPException(status_code=400, detail="current_password is required")
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    current_user.hashed_password = hash_password(payload.new_password)
    await db.commit()
    return {"status": "ok"}


# ----------------------------- User CRUD (admin only) -----------------------------
@router.get("/users", response_model=List[UserOut])
async def list_users(
    _admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).order_by(User.id))
    users = result.scalars().all()
    return [UserOut(**u.to_dict()) for u in users]


@router.post("/users", response_model=UserOut, status_code=201)
async def create_user(
    payload: UserCreateRequest,
    _admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    existing = await get_user_by_username(db, payload.username)
    if existing:
        raise HTTPException(status_code=400, detail="Username already exists")
    new_user = User(
        username=payload.username,
        email=payload.email,
        department=payload.department,
        collection_scope=payload.collection_scope,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        is_active=payload.is_active,
        is_admin=payload.is_admin,
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    return UserOut(**new_user.to_dict())


@router.get("/users/{user_id}", response_model=UserOut)
async def get_user(
    user_id: int,
    _admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    user = await get_user_by_id(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return UserOut(**user.to_dict())


@router.put("/users/{user_id}", response_model=UserOut)
async def update_user(
    user_id: int,
    payload: UserUpdateRequest,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    user = await get_user_by_id(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.email is not None:
        user.email = payload.email
    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.department is not None:
        user.department = payload.department
    if payload.collection_scope is not None:
        user.collection_scope = payload.collection_scope
    if payload.is_active is not None:
        # prevent admin from deactivating themselves and locking themselves out
        if user.id == admin.id and not payload.is_active:
            raise HTTPException(status_code=400, detail="Cannot deactivate yourself")
        user.is_active = payload.is_active
    if payload.is_admin is not None:
        if user.id == admin.id and not payload.is_admin:
            raise HTTPException(status_code=400, detail="Cannot remove your own admin role")
        user.is_admin = payload.is_admin
    await db.commit()
    await db.refresh(user)
    return UserOut(**user.to_dict())


@router.put("/users/{user_id}/password")
async def admin_reset_password(
    user_id: int,
    payload: PasswordChangeRequest,
    _admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    user = await get_user_by_id(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.hashed_password = hash_password(payload.new_password)
    await db.commit()
    return {"status": "ok"}


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: int,
    admin: User = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot delete yourself")
    user = await get_user_by_id(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    await db.delete(user)
    await db.commit()
    return {"status": "ok"}
