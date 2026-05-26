"""
Organization management API endpoints.

Admin can add/remove organizations used as dropdown choices
for the department field in user management.
"""
import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_local import get_current_admin, get_current_user
from app.database import get_db
from app.models.organization import Organization

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/organizations", tags=["organizations"])


class OrgOut(BaseModel):
    id: int
    name: str
    created_at: str | None = None


class OrgCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)


# ---- List organizations (any authenticated user) ----
@router.get("", response_model=List[OrgOut])
async def list_organizations(
    _user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Organization).order_by(Organization.name))
    orgs = result.scalars().all()
    return [OrgOut(**o.to_dict()) for o in orgs]


# ---- Add organization (admin only) ----
@router.post("", response_model=OrgOut, status_code=201)
async def create_organization(
    payload: OrgCreateRequest,
    _admin=Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    # Check duplicate
    existing = await db.execute(
        select(Organization).where(Organization.name == payload.name.strip())
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Organization already exists")

    org = Organization(name=payload.name.strip())
    db.add(org)
    await db.commit()
    await db.refresh(org)
    return OrgOut(**org.to_dict())


# ---- Delete organization (admin only) ----
@router.delete("/{org_id}")
async def delete_organization(
    org_id: int,
    _admin=Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Organization).where(Organization.id == org_id))
    org = result.scalar_one_or_none()
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found")
    await db.delete(org)
    await db.commit()
    return {"status": "ok"}
