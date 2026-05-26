# -*- coding: utf-8 -*-
"""
Security Integrations API — CRUD + test connection for external security systems.

Supports SIEM, SOAR, and Threat Intelligence providers.
Phase 1: Configuration-only (no data forwarding).
"""

import uuid
import logging
from datetime import datetime
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

import requests as http_requests
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import JSON, UUID, Boolean, DateTime, String, Text, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.auth import auth
from app.database import get_db
from onexsec_core_db.models.base import Base

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# SQLAlchemy Model
# ---------------------------------------------------------------------------

class SecurityIntegration(Base):
    __tablename__ = "security_integrations"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True
    )
    integration_type: Mapped[str] = mapped_column(String, nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    api_url: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    api_key_encrypted: Mapped[Optional[str]] = mapped_column(String, nullable=True)
    extra_config: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, default=dict)
    connection_status: Mapped[str] = mapped_column(String, default="unknown")
    last_tested_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(tz=ZoneInfo("UTC"))
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(tz=ZoneInfo("UTC")),
        onupdate=lambda: datetime.now(tz=ZoneInfo("UTC")),
    )


# ---------------------------------------------------------------------------
# Provider Registry
# ---------------------------------------------------------------------------

PROVIDER_REGISTRY: Dict[str, Dict[str, Any]] = {
    # ---- SIEM ----
    "splunk": {
        "type": "siem",
        "display_name": "Splunk",
        "description": "Splunk Enterprise / Splunk Cloud SIEM",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["index", "source_type"],
        "test_endpoint": "/services/server/info",
        "auth_header": "Bearer",
    },
    "elastic_siem": {
        "type": "siem",
        "display_name": "Elastic SIEM",
        "description": "Elastic Security (Elasticsearch + Kibana)",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["index_pattern", "verify_ssl"],
        "test_endpoint": "/_cluster/health",
        "auth_header": "ApiKey",
    },
    "ibm_qradar": {
        "type": "siem",
        "display_name": "IBM QRadar",
        "description": "IBM QRadar SIEM",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["version"],
        "test_endpoint": "/api/system/about",
        "auth_header": "SEC",
    },
    "microsoft_sentinel": {
        "type": "siem",
        "display_name": "Microsoft Sentinel",
        "description": "Microsoft Sentinel (Azure)",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["workspace_id", "tenant_id", "client_id"],
        "test_endpoint": "/api/v1/health",
        "auth_header": "Bearer",
    },
    "wazuh": {
        "type": "siem",
        "display_name": "Wazuh",
        "description": "Wazuh — Open Source XDR and SIEM",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["username", "verify_ssl"],
        "test_endpoint": "/security/user/authenticate",
        "auth_header": "Bearer",
    },
    # ---- SOAR ----
    "paloalto_xsoar": {
        "type": "soar",
        "display_name": "Palo Alto XSOAR",
        "description": "Palo Alto Cortex XSOAR (formerly Demisto)",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["verify_ssl"],
        "test_endpoint": "/health",
        "auth_header": "Bearer",
    },
    "splunk_soar": {
        "type": "soar",
        "display_name": "Splunk SOAR",
        "description": "Splunk SOAR (formerly Phantom)",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["verify_ssl"],
        "test_endpoint": "/rest/version",
        "auth_header": "Bearer",
    },
    "ibm_resilient": {
        "type": "soar",
        "display_name": "IBM Resilient",
        "description": "IBM Security SOAR (Resilient)",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["org_name"],
        "test_endpoint": "/rest/const",
        "auth_header": "Bearer",
    },
    "thehive": {
        "type": "soar",
        "display_name": "TheHive",
        "description": "TheHive — Open Source Security Incident Response",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["org_name", "verify_ssl"],
        "test_endpoint": "/api/status",
        "auth_header": "Bearer",
    },
    "tracecat": {
        "type": "soar",
        "display_name": "Tracecat",
        "description": "Tracecat — Open Source AI-native SOAR",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["verify_ssl"],
        "test_endpoint": "/api/health",
        "auth_header": "Bearer",
    },
    # ---- Threat Intelligence ----
    "misp": {
        "type": "threat_intel",
        "display_name": "MISP",
        "description": "MISP — Open Source Threat Intelligence Platform",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["verify_ssl"],
        "test_endpoint": "/servers/getPyMISPVersion.json",
        "auth_header": "Authorization",
    },
    "opencti": {
        "type": "threat_intel",
        "display_name": "OpenCTI",
        "description": "OpenCTI — Cyber Threat Intelligence Platform",
        "required_fields": ["api_url", "api_key"],
        "optional_fields": ["verify_ssl"],
        "test_endpoint": "/graphql",
        "auth_header": "Bearer",
    },
    "virustotal": {
        "type": "threat_intel",
        "display_name": "VirusTotal",
        "description": "VirusTotal — File and URL analysis",
        "required_fields": ["api_key"],
        "optional_fields": [],
        "test_endpoint": "/api/v3/users/me",
        "auth_header": "x-apikey",
        "base_url": "https://www.virustotal.com",
    },
    "abuseipdb": {
        "type": "threat_intel",
        "display_name": "AbuseIPDB",
        "description": "AbuseIPDB — IP address abuse reports",
        "required_fields": ["api_key"],
        "optional_fields": [],
        "test_endpoint": "/api/v2/check?ipAddress=127.0.0.1&maxAgeInDays=1",
        "auth_header": "Key",
        "base_url": "https://api.abuseipdb.com",
    },
    "alienvault_otx": {
        "type": "threat_intel",
        "display_name": "AlienVault OTX",
        "description": "AlienVault OTX — Open Threat Exchange",
        "required_fields": ["api_key"],
        "optional_fields": [],
        "test_endpoint": "/api/v1/user/me",
        "auth_header": "X-OTX-API-KEY",
        "base_url": "https://otx.alienvault.com",
    },
}


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class IntegrationCreate(BaseModel):
    integration_type: str
    provider: str
    display_name: str
    enabled: bool = False
    api_url: Optional[str] = None
    api_key: Optional[str] = None
    extra_config: Optional[Dict[str, Any]] = None


class IntegrationUpdate(BaseModel):
    display_name: Optional[str] = None
    enabled: Optional[bool] = None
    api_url: Optional[str] = None
    api_key: Optional[str] = None
    extra_config: Optional[Dict[str, Any]] = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _mask_api_key(key: Optional[str]) -> Optional[str]:
    if not key:
        return None
    if len(key) <= 8:
        return "****"
    return key[:4] + "****" + key[-4:]


def _row_to_dict(row: SecurityIntegration, mask_key: bool = True) -> dict:
    return {
        "id": str(row.id),
        "integration_type": row.integration_type,
        "provider": row.provider,
        "display_name": row.display_name,
        "enabled": row.enabled,
        "api_url": row.api_url,
        "api_key": _mask_api_key(row.api_key_encrypted) if mask_key else None,
        "extra_config": row.extra_config or {},
        "connection_status": row.connection_status,
        "last_tested_at": row.last_tested_at.isoformat() if row.last_tested_at else None,
        "last_error": row.last_error,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def _do_test_connection(provider_key: str, api_url: Optional[str], api_key: Optional[str]) -> dict:
    """Synchronous HTTP health-check (run via asyncio.to_thread)."""
    provider = PROVIDER_REGISTRY.get(provider_key)
    if not provider:
        return {"success": False, "error": f"Unknown provider: {provider_key}"}

    base = api_url or provider.get("base_url", "")
    if not base:
        return {"success": False, "error": "API URL is required for this provider"}

    url = base.rstrip("/") + provider["test_endpoint"]
    auth_header = provider["auth_header"]

    headers: Dict[str, str] = {}
    if auth_header == "x-apikey":
        headers["x-apikey"] = api_key or ""
    elif auth_header == "X-OTX-API-KEY":
        headers["X-OTX-API-KEY"] = api_key or ""
    elif auth_header == "Key":
        headers["Key"] = api_key or ""
        headers["Accept"] = "application/json"
    elif auth_header == "SEC":
        headers["SEC"] = api_key or ""
    elif auth_header == "Authorization":
        headers["Authorization"] = api_key or ""
    else:
        headers["Authorization"] = f"{auth_header} {api_key or ''}"

    try:
        resp = http_requests.get(url, headers=headers, timeout=10, verify=False)
        if resp.status_code < 400:
            return {"success": True, "status_code": resp.status_code}
        return {
            "success": False,
            "error": f"HTTP {resp.status_code}: {resp.text[:200]}",
            "status_code": resp.status_code,
        }
    except http_requests.exceptions.Timeout:
        return {"success": False, "error": "Connection timed out (10s)"}
    except http_requests.exceptions.ConnectionError as exc:
        return {"success": False, "error": f"Connection error: {exc}"}
    except Exception as exc:
        return {"success": False, "error": str(exc)}


# ---------------------------------------------------------------------------
# Router
# ---------------------------------------------------------------------------

router = APIRouter(prefix="/api/integrations", tags=["integrations"], redirect_slashes=False)


@router.get("/types")
async def list_provider_types(
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/integrations/types")
    ),
):
    """Return the static catalogue of supported providers."""
    result: Dict[str, List[dict]] = {"siem": [], "soar": [], "threat_intel": []}
    for key, info in PROVIDER_REGISTRY.items():
        result[info["type"]].append({
            "key": key,
            "display_name": info["display_name"],
            "description": info["description"],
            "required_fields": info["required_fields"],
            "optional_fields": info["optional_fields"],
        })
    return result


@router.get("/")
async def list_integrations(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/integrations")
    ),
):
    """List all configured integrations (API keys masked)."""
    result = await db.execute(
        select(SecurityIntegration).order_by(SecurityIntegration.created_at.desc())
    )
    rows = result.scalars().all()
    return [_row_to_dict(r) for r in rows]


@router.get("/{integration_id}")
async def get_integration(
    integration_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/integrations/{id}")
    ),
):
    """Get a single integration by ID."""
    result = await db.execute(
        select(SecurityIntegration).where(
            SecurityIntegration.id == uuid.UUID(integration_id)
        )
    )
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Integration not found")
    return _row_to_dict(row)


@router.post("/")
async def create_integration(
    body: IntegrationCreate,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "POST", "/api/integrations")
    ),
):
    """Create a new integration configuration."""
    if body.provider not in PROVIDER_REGISTRY:
        raise HTTPException(status_code=400, detail=f"Unknown provider: {body.provider}")
    if body.integration_type not in ("siem", "soar", "threat_intel"):
        raise HTTPException(status_code=400, detail="Invalid integration_type")

    row = SecurityIntegration(
        integration_type=body.integration_type,
        provider=body.provider,
        display_name=body.display_name,
        enabled=body.enabled,
        api_url=body.api_url,
        api_key_encrypted=body.api_key,
        extra_config=body.extra_config or {},
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _row_to_dict(row)


@router.put("/{integration_id}")
async def update_integration(
    integration_id: str,
    body: IntegrationUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "PUT", "/api/integrations/{id}")
    ),
):
    """Update an integration configuration."""
    result = await db.execute(
        select(SecurityIntegration).where(
            SecurityIntegration.id == uuid.UUID(integration_id)
        )
    )
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Integration not found")

    if body.display_name is not None:
        row.display_name = body.display_name
    if body.enabled is not None:
        row.enabled = body.enabled
    if body.api_url is not None:
        row.api_url = body.api_url
    if body.api_key is not None:
        row.api_key_encrypted = body.api_key
    if body.extra_config is not None:
        row.extra_config = body.extra_config

    await db.commit()
    await db.refresh(row)
    return _row_to_dict(row)


@router.delete("/{integration_id}")
async def delete_integration(
    integration_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "DELETE", "/api/integrations/{id}")
    ),
):
    """Delete an integration."""
    result = await db.execute(
        select(SecurityIntegration).where(
            SecurityIntegration.id == uuid.UUID(integration_id)
        )
    )
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Integration not found")

    await db.delete(row)
    await db.commit()
    return {"detail": "Deleted"}


@router.post("/{integration_id}/test")
async def test_connection(
    integration_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "POST", "/api/integrations/{id}/test")
    ),
):
    """Test connectivity to the provider's health endpoint."""
    import asyncio

    result = await db.execute(
        select(SecurityIntegration).where(
            SecurityIntegration.id == uuid.UUID(integration_id)
        )
    )
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Integration not found")

    test_result = await asyncio.to_thread(
        _do_test_connection, row.provider, row.api_url, row.api_key_encrypted
    )

    now = datetime.now(tz=ZoneInfo("UTC"))
    row.last_tested_at = now
    if test_result["success"]:
        row.connection_status = "connected"
        row.last_error = None
    else:
        row.connection_status = "error"
        row.last_error = test_result.get("error", "Unknown error")

    await db.commit()
    await db.refresh(row)

    return {
        "success": test_result["success"],
        "error": test_result.get("error"),
        "integration": _row_to_dict(row),
    }


@router.patch("/{integration_id}/toggle")
async def toggle_integration(
    integration_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "PATCH", "/api/integrations/{id}/toggle")
    ),
):
    """Toggle enabled/disabled."""
    result = await db.execute(
        select(SecurityIntegration).where(
            SecurityIntegration.id == uuid.UUID(integration_id)
        )
    )
    row = result.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Integration not found")

    row.enabled = not row.enabled
    await db.commit()
    await db.refresh(row)
    return _row_to_dict(row)
