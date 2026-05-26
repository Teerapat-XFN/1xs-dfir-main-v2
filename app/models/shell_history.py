"""ShellHistory model for tracking live shell command history."""
from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, DateTime

from onexsec_core_db.models.base import Base


class ShellHistory(Base):
    __tablename__ = "dfir_shell_history"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(String(128), nullable=False, index=True)
    hostname = Column(String(256), nullable=True)
    username = Column(String(256), nullable=True)
    os_type = Column(String(32), nullable=True)
    command = Column(Text, nullable=False)
    output = Column(Text, nullable=True)
    status = Column(String(32), nullable=True, default="SUCCESS")
    flow_id = Column(String(128), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "client_id": self.client_id,
            "hostname": self.hostname,
            "username": self.username,
            "os_type": self.os_type,
            "command": self.command,
            "output": self.output,
            "status": self.status,
            "flow_id": self.flow_id,
            "created_at": self.created_at.replace(tzinfo=timezone.utc).timestamp() if self.created_at else None,
        }
