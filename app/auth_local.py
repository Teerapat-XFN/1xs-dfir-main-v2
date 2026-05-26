"""
Local authentication utilities — password hashing, JWT, FastAPI dependencies.

This is INDEPENDENT from app/auth.py (which uses external AAA/onexsec_core_utils).
This module provides a self-contained login + user management system.

Password protocol:
  The frontend SHA-256-hashes the password before sending it to the login
  endpoint (prefix "sha256:<hex>"). This prevents the raw password from
  appearing in network logs, proxy caches, or browser DevTools payloads.

  - Stored in DB: bcrypt( sha256(plain) )
  - Login receives: "sha256:<hex>" → bcrypt-verify against stored hash
  - seed_default_admin: hashes with same two-step pipeline so the default
    password ("admin123") works with the prehashed login flow.
"""
import hashlib
import logging
from datetime import datetime, timedelta
from typing import Optional

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.user import User

logger = logging.getLogger(__name__)

# OAuth2 scheme — auto_error=False so endpoints can choose to be optional-auth
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=True)
oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


# ----------------------------- Password helpers -----------------------------
# Pipeline: plain → SHA-256 hex → bcrypt.
#
# The frontend always sends passwords as "sha256:<hex>" so the raw password
# never travels over the wire. The backend strips the prefix before bcrypt.
#
# SHA-256 hex digest is 64 chars (fits well within bcrypt's 72-byte limit).
_PREHASH_PREFIX = "sha256:"


def _sha256_hex(plain: str) -> str:
    """SHA-256 hash a plain password and return lowercase hex digest."""
    return hashlib.sha256(plain.encode("utf-8")).hexdigest()


def _normalize_password(password: str) -> bytes:
    """Accept either pre-hashed ("sha256:abcd...") or plain password.

    Returns the SHA-256 hex digest (as bytes) ready for bcrypt in both cases.
    This makes the API work from both the web UI (prehashed) and direct
    curl/Swagger calls (plain).
    """
    if password.startswith(_PREHASH_PREFIX):
        # Already hashed by the client — strip prefix, use hex directly
        hex_digest = password[len(_PREHASH_PREFIX):]
    else:
        # Plain password (e.g. from curl, Swagger, or admin-reset endpoints)
        hex_digest = _sha256_hex(password)
    return hex_digest.encode("utf-8")  # 64 bytes, fits bcrypt's 72-byte limit


def hash_password(plain_password: str) -> str:
    """Hash a password for storage. Accepts plain or prehashed input."""
    pwd_bytes = _normalize_password(plain_password)
    return bcrypt.hashpw(pwd_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed_password: str) -> bool:
    """Verify a password against a stored bcrypt hash. Accepts plain or prehashed."""
    try:
        pwd_bytes = _normalize_password(password)
        return bcrypt.checkpw(pwd_bytes, hashed_password.encode("utf-8"))
    except Exception as e:
        logger.warning(f"Password verification error: {e}")
        return False


# ----------------------------- JWT helpers -----------------------------
def create_access_token(*, subject: str, extra_claims: Optional[dict] = None) -> str:
    expire = datetime.utcnow() + timedelta(minutes=settings.local_auth_token_expire_minutes)
    payload = {
        "sub": subject,
        "exp": expire,
        "iat": datetime.utcnow(),
        "type": "local_auth",
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, settings.local_auth_secret_key, algorithm=settings.local_auth_algorithm)


def decode_access_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.local_auth_secret_key, algorithms=[settings.local_auth_algorithm])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired")
    except jwt.InvalidTokenError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Invalid token: {e}")


# ----------------------------- DB helpers -----------------------------
async def get_user_by_username(db: AsyncSession, username: str) -> Optional[User]:
    result = await db.execute(select(User).where(User.username == username))
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: int) -> Optional[User]:
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def authenticate_user(db: AsyncSession, username: str, password: str) -> Optional[User]:
    user = await get_user_by_username(db, username)
    if not user:
        return None
    if not user.is_active:
        return None
    if not verify_password(password, user.hashed_password):
        return None
    return user


# ----------------------------- FastAPI dependencies -----------------------------
async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    payload = decode_access_token(token)
    username = payload.get("sub")
    if not username:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload")
    user = await get_user_by_username(db, username)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return user


async def get_current_admin(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin privileges required")
    return current_user


# ----------------------------- Seed default admin -----------------------------
async def seed_default_admin(db: AsyncSession) -> None:
    """Create the initial admin user if no users exist in the table."""
    result = await db.execute(select(User).limit(1))
    if result.scalar_one_or_none() is not None:
        return  # Users exist, skip seed

    using_default_password = settings.initial_admin_password == "Admin@1234"
    admin = User(
        username=settings.initial_admin_username,
        email=settings.initial_admin_email,
        full_name="Default Administrator",
        department="System",
        hashed_password=hash_password(settings.initial_admin_password),
        is_active=True,
        is_admin=True,
    )
    db.add(admin)
    await db.commit()
    if using_default_password:
        logger.warning(
            "⚠️  Created default admin user '%s' with DEFAULT password 'Admin@1234'. "
            "Please change it immediately or set INITIAL_ADMIN_PASSWORD env var.",
            settings.initial_admin_username,
        )
    else:
        logger.info("Created initial admin user '%s'", settings.initial_admin_username)
