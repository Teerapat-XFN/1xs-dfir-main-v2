"""
ImportCollection model for tracking offline collector import history.
"""
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, BigInteger, DateTime, Text
from onexsec_core_db.models.base import Base


class ImportCollectionTask(Base):
    __tablename__ = "dfir_import_collections"

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(String(64), unique=True, index=True, nullable=False)
    status = Column(String(32), nullable=False, default="uploading")
    filename = Column(String(512), nullable=True)
    file_size = Column(BigInteger, nullable=True, default=0)
    flow_id = Column(String(128), nullable=True)
    client_id = Column(String(128), nullable=True)
    hostname = Column(String(256), nullable=True)
    remote_path = Column(String(512), nullable=True)
    error = Column(Text, nullable=True)
    owner_username = Column(String(64), nullable=True, index=True)
    owner_department = Column(String(128), nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    def to_dict(self) -> dict:
        return {
            "task_id": self.task_id,
            "status": self.status,
            "filename": self.filename,
            "file_size": self.file_size,
            "flow_id": self.flow_id,
            "client_id": self.client_id,
            "hostname": self.hostname,
            "remote_path": self.remote_path,
            "error": self.error,
            "owner_username": self.owner_username,
            "owner_department": self.owner_department,
            "created_at": self.created_at.replace(tzinfo=timezone.utc).timestamp() if self.created_at else None,
        }
