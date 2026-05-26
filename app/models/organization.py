"""
Organization model for department dropdown in user management.

Stores the list of organizations that admins can manage.
Used as a dropdown when creating/editing users.
"""
from datetime import datetime
from sqlalchemy import Column, Integer, String, DateTime
from onexsec_core_db.models.base import Base


class Organization(Base):
    __tablename__ = "dfir_organizations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), unique=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


# Default organizations to seed on first startup
DEFAULT_ORGANIZATIONS = [
    "สำนักงานปลัดกระทรวงการคลัง",
    "กรมบัญชีกลาง",
    "กรมศุลกากร",
    "กรมสรรพากร",
    "กรมสรรพสามิต",
    "กรมธนารักษ์",
    "สำนักงานคณะกรรมการนโยบายรัฐวิสาหกิจ",
    "สำนักงานเศรษฐกิจการคลัง",
    "สำนักงานบริหารหนี้สาธารณะ",
]
