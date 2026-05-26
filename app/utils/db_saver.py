"""
Save triage analysis results to PostgreSQL.
Called as a BackgroundTask after the JSON file save completes.
"""

import logging
from datetime import datetime
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from dateutil import parser as dateparser

logger = logging.getLogger(__name__)


def _count_rows(tool_data: Any) -> int:
    """Count rows in tool result data."""
    if isinstance(tool_data, list):
        return len(tool_data)
    if isinstance(tool_data, dict):
        content = tool_data.get("content")
        if isinstance(content, list):
            return len(content)
        rows = tool_data.get("rows")
        if isinstance(rows, list):
            return len(rows)
    return 0


def _compute_summary(tools: Optional[List[str]], results: dict) -> dict:
    """Build a high-level stats dict from the analysis results."""
    tool_counts = {}
    total_rows = 0
    for key, value in results.items():
        count = _count_rows(value)
        tool_counts[key] = count
        total_rows += count
    return {
        "tools_requested": tools or [],
        "tools_returned": list(results.keys()),
        "tool_row_counts": tool_counts,
        "total_rows": total_rows,
    }


def _parse_timestamp(value: Any) -> Optional[datetime]:
    """Try to parse a timestamp from various formats."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, str):
        try:
            return dateparser.parse(value)
        except (ValueError, TypeError):
            return None
    return None


async def save_triage_to_db(
    client_id: str,
    hostname: str,
    os_type: str,
    tools: Optional[List[str]],
    results: dict,
    results_file: str,
    date_filters: Optional[dict],
    custom_params: Optional[dict],
):
    """Save triage analysis results to PostgreSQL. Non-blocking background task."""
    try:
        from app.database import AsyncSessionLocal
        from onexsec_core_db.models.dfir.triage_analysis import (
            TriageAnalysis,
            TriageToolResult,
            TriageTimelineEvent,
        )
    except ImportError as e:
        logger.warning(f"DB models not available, skipping DB save: {e}")
        return

    try:
        async with AsyncSessionLocal() as session:
            async with session.begin():
                summary = _compute_summary(tools, results)

                analysis = TriageAnalysis(
                    client_id=client_id,
                    hostname=hostname,
                    os_type=os_type,
                    tools_selected=tools or [],
                    status="completed",
                    results_file=results_file,
                    summary=summary,
                    analysis_metadata={
                        "date_filters": date_filters,
                        "custom_params": custom_params,
                    },
                )
                session.add(analysis)
                await session.flush()

                for tool_name, tool_data in results.items():
                    row_count = _count_rows(tool_data)
                    status = "completed" if row_count > 0 else "empty"

                    error_message = None
                    if isinstance(tool_data, dict) and tool_data.get("status") == "error":
                        status = "failed"
                        error_message = tool_data.get("message", "Unknown error")

                    tool_result = TriageToolResult(
                        analysis_id=analysis.id,
                        tool_name=tool_name,
                        row_count=row_count,
                        results_json=tool_data if isinstance(tool_data, (dict, list)) else {"raw": str(tool_data)},
                        status=status,
                        error_message=error_message,
                    )
                    session.add(tool_result)

                # Extract timeline events if present
                timeline_data = results.get("timeline")
                if isinstance(timeline_data, list):
                    for event in timeline_data:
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

        logger.info(f"Triage analysis saved to DB for client_id={client_id}")
    except Exception as e:
        logger.error(f"Failed to save triage analysis to DB: {e}", exc_info=True)
