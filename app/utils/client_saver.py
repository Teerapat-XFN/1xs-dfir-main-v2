"""
Upsert Velociraptor client data to PostgreSQL.
Called as fire-and-forget background tasks from API endpoints.
"""

import logging
from datetime import datetime
from typing import Any, Dict, Optional
from zoneinfo import ZoneInfo

from dateutil import parser as dateparser
from sqlalchemy.dialects.postgresql import insert as pg_insert

logger = logging.getLogger(__name__)


def _parse_timestamp(value: Any) -> Optional[datetime]:
    """Try to parse a timestamp from various formats."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, (int, float)):
        # Velociraptor returns epoch microseconds
        try:
            return datetime.fromtimestamp(value / 1_000_000, tz=ZoneInfo("UTC"))
        except (ValueError, OSError):
            return None
    if isinstance(value, str):
        try:
            return dateparser.parse(value)
        except (ValueError, TypeError):
            return None
    return None


async def upsert_client_basic(
    client_id: str,
    hostname: Optional[str] = None,
    os_type: Optional[str] = None,
    last_ip: Optional[str] = None,
    last_seen_at: Any = None,
):
    """
    Upsert basic client info from get_client_info_direct endpoint.
    Uses PostgreSQL INSERT ... ON CONFLICT DO UPDATE.
    """
    try:
        from app.database import AsyncSessionLocal
        from onexsec_core_db.models.dfir.velociraptor_client import VelociraptorClient
    except ImportError as e:
        logger.warning(f"DB models not available, skipping client upsert: {e}")
        return

    now = datetime.now(tz=ZoneInfo("UTC"))
    parsed_last_seen = _parse_timestamp(last_seen_at)

    values = {
        "client_id": client_id,
        "hostname": hostname,
        "os_type": os_type,
        "last_ip": last_ip,
        "last_seen_at": parsed_last_seen,
        "created_at": now,
        "updated_at": now,
    }

    update_values = {
        "hostname": hostname,
        "os_type": os_type,
        "last_ip": last_ip,
        "last_seen_at": parsed_last_seen,
        "updated_at": now,
    }
    # Only update non-None values to avoid overwriting with nulls
    update_values = {k: v for k, v in update_values.items() if v is not None}
    update_values["updated_at"] = now  # Always update timestamp

    try:
        async with AsyncSessionLocal() as session:
            async with session.begin():
                stmt = pg_insert(VelociraptorClient).values(**values)
                stmt = stmt.on_conflict_do_update(
                    index_elements=["client_id"],
                    set_=update_values,
                )
                await session.execute(stmt)

        logger.info(f"Client basic info upserted for {client_id}")
    except Exception as e:
        logger.error(f"Failed to upsert client basic info: {e}", exc_info=True)


async def upsert_client_detailed(client_id: str, result_data: Dict[str, Any]):
    """
    Upsert detailed client info from get_generic_client_info_direct endpoint.
    Parses Generic.Client.Info data to extract detailed fields.
    """
    try:
        from app.database import AsyncSessionLocal
        from onexsec_core_db.models.dfir.velociraptor_client import VelociraptorClient
    except ImportError as e:
        logger.warning(f"DB models not available, skipping detailed client upsert: {e}")
        return

    now = datetime.now(tz=ZoneInfo("UTC"))

    # Parse fields from Generic.Client.Info data
    hostname = None
    fqdn = None
    os_type = None
    os_version = None
    architecture = None
    platform = None
    platform_family = None
    kernel_version = None
    mac_addresses = None

    # result_data is a dict with source names as keys
    # e.g. {"BasicInformation": [...], "WindowsInfo": [...], "Users": [...]}
    basic_info_list = result_data.get("BasicInformation", [])
    if isinstance(basic_info_list, list) and basic_info_list:
        basic = basic_info_list[0] if isinstance(basic_info_list[0], dict) else {}
        hostname = basic.get("Hostname")
        fqdn = basic.get("Fqdn")
        os_type = basic.get("OS")
        architecture = basic.get("Architecture")
        platform = basic.get("Platform")
        platform_family = basic.get("PlatformFamily")
        kernel_version = basic.get("KernelVersion")

        # Build OS version string
        os_name = basic.get("PlatformVersion") or basic.get("OS")
        if os_name:
            os_version = os_name

    # Extract MAC addresses from WindowsInfo or LinuxInfo
    mac_list = []
    for source_key in ["WindowsInfo", "LinuxInfo"]:
        info_list = result_data.get(source_key, [])
        if isinstance(info_list, list):
            for entry in info_list:
                if not isinstance(entry, dict):
                    continue
                interfaces = entry.get("interfaces", entry.get("Interfaces", []))
                if isinstance(interfaces, list):
                    for iface in interfaces:
                        if isinstance(iface, dict):
                            mac = iface.get("mac_address", iface.get("MacAddress", ""))
                            if mac and mac != "00:00:00:00:00:00":
                                mac_list.append(mac)

    if mac_list:
        mac_addresses = ",".join(sorted(set(mac_list)))

    values = {
        "client_id": client_id,
        "hostname": hostname,
        "fqdn": fqdn,
        "os_type": os_type,
        "os_version": os_version,
        "architecture": architecture,
        "platform": platform,
        "platform_family": platform_family,
        "kernel_version": kernel_version,
        "mac_addresses": mac_addresses,
        "client_info": result_data,
        "created_at": now,
        "updated_at": now,
    }

    # Build update dict: only non-None values to avoid overwriting
    update_values = {k: v for k, v in values.items() if k != "created_at" and v is not None}
    update_values["updated_at"] = now
    update_values["client_info"] = result_data  # Always update raw JSON

    try:
        async with AsyncSessionLocal() as session:
            async with session.begin():
                stmt = pg_insert(VelociraptorClient).values(**values)
                stmt = stmt.on_conflict_do_update(
                    index_elements=["client_id"],
                    set_=update_values,
                )
                await session.execute(stmt)

        logger.info(f"Client detailed info upserted for {client_id}")
    except Exception as e:
        logger.error(f"Failed to upsert client detailed info: {e}", exc_info=True)
