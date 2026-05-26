"""
Collection ownership metadata for local organization-scoped history views.
"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime, UniqueConstraint
from onexsec_core_db.models.base import Base


class CollectionOwnership(Base):
    __tablename__ = "dfir_collection_ownership"
    __table_args__ = (
        UniqueConstraint("flow_id", name="uq_dfir_collection_ownership_flow_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    collection_type = Column(String(32), nullable=False, index=True)
    client_id = Column(String(128), nullable=True, index=True)
    flow_id = Column(String(128), nullable=False, index=True)
    owner_username = Column(String(64), nullable=True, index=True)
    owner_department = Column(String(128), nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
