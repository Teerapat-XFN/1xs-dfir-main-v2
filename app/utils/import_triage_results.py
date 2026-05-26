"""
Import triage JSON result files into PostgreSQL.

Scans triage_results/triage_*.json, parses metadata from filenames
and matching client_info files, then inserts TriageAnalysis +
TriageToolResult + TriageTimelineEvent records.

Usage:
    python -m app.utils.import_triage_results
"""

import asyncio
import glob
import json
import logging
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

# ---------------------------------------------------------------------------
# Reuse helpers from db_saver
# ---------------------------------------------------------------------------
from app.utils.db_saver import _count_rows, _compute_summary, _parse_timestamp

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-7s  %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
TRIAGE_DIR = Path("triage_results")
FILENAME_RE = re.compile(
    r"^triage_(?P<client_id>C\.[a-f0-9]+)_(?P<ts>\d{8}_\d{6})\.json$"
)

WINDOWS_TOOLS = {
    "pslist", "netstat", "amcache", "shimcache", "prefetch",
    "windows_sys_programs", "windows_user_programs", "windows_services",
    "windows_tasks", "windows_autoruns", "windows_eventlogs",
    "scheduled_tasks", "process_tracker", "dns_cache",
    "windows_recentdocs", "windows_shellbags",
}
LINUX_TOOLS = {
    "linux_users", "linux_packages", "linux_services", "linux_crontab",
    "linux_ssh_keys", "linux_network", "linux_processes", "linux_logins",
    "linux_files",
}


def _infer_os_from_tools(tool_names: List[str]) -> str:
    """Infer OS type from the tool names present in the result file."""
    names = set(tool_names)
    if names & LINUX_TOOLS:
        return "linux"
    if names & WINDOWS_TOOLS:
        return "windows"
    return "unknown"


def _load_client_info(client_id: str) -> Dict[str, Any]:
    """
    Load the most recent client_info file for the given client_id.
    Returns {"hostname": ..., "os_type": ...} or empty dict.
    """
    pattern = str(TRIAGE_DIR / f"client_info_{client_id}_*.json")
    files = sorted(glob.glob(pattern))
    if not files:
        return {}

    # Use the most recent one (last after sort)
    try:
        with open(files[-1], "r") as f:
            data = json.load(f)
    except Exception:
        return {}

    # Navigate the structure: data.data[0].BasicInformation
    records = data.get("data") if isinstance(data, dict) else data
    if isinstance(records, list) and records:
        basic = records[0].get("BasicInformation", {})
        return {
            "hostname": basic.get("Hostname", ""),
            "os_type": (basic.get("OS") or "").lower(),
        }
    return {}


# Client info cache: client_id -> {hostname, os_type}
_client_cache: Dict[str, Dict[str, str]] = {}


def _get_client_meta(client_id: str, tool_names: List[str]) -> Dict[str, str]:
    """Return hostname + os_type for a client, with caching + fallback."""
    if client_id not in _client_cache:
        _client_cache[client_id] = _load_client_info(client_id)

    info = _client_cache[client_id]
    hostname = info.get("hostname") or client_id
    os_type = info.get("os_type") or _infer_os_from_tools(tool_names)
    return {"hostname": hostname, "os_type": os_type}


def _parse_created_at(ts_str: str) -> datetime:
    """Parse '20260129_152834' into a timezone-aware datetime."""
    return datetime.strptime(ts_str, "%Y%m%d_%H%M%S").replace(tzinfo=ZoneInfo("UTC"))


# ---------------------------------------------------------------------------
# Keys that are metadata, not tool results
# ---------------------------------------------------------------------------
META_KEYS = {"analysis_info", "timeline"}


async def import_all() -> None:
    # Late imports so module-level doesn't require DB
    from app.database import AsyncSessionLocal
    from onexsec_core_db.models.dfir.triage_analysis import (
        TriageAnalysis,
        TriageToolResult,
        TriageTimelineEvent,
    )
    from sqlalchemy import select

    # 1. Discover files
    json_files = sorted(glob.glob(str(TRIAGE_DIR / "triage_*.json")))
    logger.info(f"Found {len(json_files)} triage result files")
    if not json_files:
        return

    # 2. Get existing results_file values to skip duplicates
    async with AsyncSessionLocal() as session:
        stmt = select(TriageAnalysis.results_file)
        rows = (await session.execute(stmt)).scalars().all()
        existing_files = set(rows)
    logger.info(f"Already in DB: {len(existing_files)} records")

    imported = 0
    skipped = 0
    errors = 0

    for idx, filepath in enumerate(json_files, 1):
        filename = os.path.basename(filepath)

        # Parse filename
        m = FILENAME_RE.match(filename)
        if not m:
            logger.warning(f"Skipping unrecognised filename: {filename}")
            skipped += 1
            continue

        client_id = m.group("client_id")
        ts_str = m.group("ts")
        results_file = filename

        # Duplicate check
        if results_file in existing_files:
            skipped += 1
            continue

        try:
            with open(filepath, "r") as f:
                data: dict = json.load(f)
        except Exception as e:
            logger.error(f"Failed to read {filename}: {e}")
            errors += 1
            continue

        # Separate tool results from metadata keys
        tool_names = [k for k in data.keys() if k not in META_KEYS]
        tool_results = {k: data[k] for k in tool_names}

        analysis_info = data.get("analysis_info", {})
        timeline_data = data.get("timeline", {})

        # Client metadata
        meta = _get_client_meta(client_id, tool_names)
        created_at = _parse_created_at(ts_str)

        # Tools selected (from analysis_info or fallback to tool_names)
        tools_selected = analysis_info.get("selected_tools") or tool_names

        try:
            async with AsyncSessionLocal() as session:
                async with session.begin():
                    summary = _compute_summary(tools_selected, tool_results)

                    analysis = TriageAnalysis(
                        client_id=client_id,
                        hostname=meta["hostname"],
                        os_type=meta["os_type"],
                        tools_selected=tools_selected,
                        status="completed",
                        results_file=results_file,
                        summary=summary,
                        analysis_metadata={
                            "analysis_info": analysis_info,
                            "imported_from_file": True,
                        },
                        created_at=created_at,
                        updated_at=created_at,
                    )
                    session.add(analysis)
                    await session.flush()

                    # Tool results
                    for tool_name, tool_data in tool_results.items():
                        row_count = _count_rows(tool_data)
                        status = "completed" if row_count > 0 else "empty"

                        error_message = None
                        if isinstance(tool_data, dict):
                            if tool_data.get("status") == "error":
                                status = "failed"
                                error_message = tool_data.get("message", "Unknown error")
                            elif "error" in tool_data and not tool_data.get("content"):
                                status = "failed"
                                error_message = tool_data.get("error", "Unknown error")

                        result_record = TriageToolResult(
                            analysis_id=analysis.id,
                            tool_name=tool_name,
                            row_count=row_count,
                            results_json=tool_data if isinstance(tool_data, (dict, list)) else {"raw": str(tool_data)},
                            status=status,
                            error_message=error_message,
                            executed_at=created_at,
                        )
                        session.add(result_record)

                    # ai_analysis as a special tool result (inside tool_results already
                    # if key exists, no extra handling needed — it's included above)

                    # Timeline events
                    events = []
                    if isinstance(timeline_data, dict):
                        events = timeline_data.get("events", [])
                    elif isinstance(timeline_data, list):
                        events = timeline_data

                    for event in events:
                        if not isinstance(event, dict):
                            continue
                        timeline_event = TriageTimelineEvent(
                            analysis_id=analysis.id,
                            client_id=client_id,
                            tool_name=event.get("tool_name") or event.get("source"),
                            event_timestamp=_parse_timestamp(
                                event.get("timestamp") or event.get("event_timestamp")
                            ),
                            event_type=event.get("event_type") or event.get("type"),
                            priority=event.get("priority"),
                            title=event.get("title"),
                            description=event.get("description"),
                            details=event.get("details"),
                            tags=event.get("tags"),
                        )
                        session.add(timeline_event)

            imported += 1
            existing_files.add(results_file)

        except Exception as e:
            logger.error(f"Failed to import {filename}: {e}", exc_info=True)
            errors += 1
            continue

        # Progress log every 25 files
        if idx % 25 == 0:
            logger.info(f"Progress: {idx}/{len(json_files)} processed  (imported={imported}, skipped={skipped}, errors={errors})")

    logger.info(
        f"Done. Total={len(json_files)}  Imported={imported}  Skipped={skipped}  Errors={errors}"
    )


if __name__ == "__main__":
    asyncio.run(import_all())
