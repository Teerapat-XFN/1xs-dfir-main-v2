"""
Local User model for login + user management.

This is INDEPENDENT from the external AAA / onexsec_core_utils auth.
Tables are auto-created on FastAPI startup via Base.metadata.create_all
(same Base used by the rest of the project — `onexsec_core_db.models.base.Base`).
"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime
from onexsec_core_db.models.base import Base


class User(Base):
    __tablename__ = "dfir_local_users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, index=True, nullable=False)
    email = Column(String(255), nullable=True)
    full_name = Column(String(128), nullable=True)
    department = Column(String(128), nullable=True)
    collection_scope = Column(String(32), default="own_department", nullable=False)
    hashed_password = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    is_admin = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "username": self.username,
            "email": self.email,
            "full_name": self.full_name,
            "department": self.department,
            "collection_scope": self.collection_scope or "own_department",
            "is_active": self.is_active,
            "is_admin": self.is_admin,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
