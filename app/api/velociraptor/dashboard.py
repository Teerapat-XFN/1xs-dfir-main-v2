# -*- coding: utf-8 -*-
"""Dashboard API endpoints for triage analysis results stored in PostgreSQL."""

import logging
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth import auth
from app.database import get_db
from onexsec_core_db.models.dfir.triage_analysis import (
    TriageAnalysis,
    TriageTimelineEvent,
    TriageToolResult,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])

# Tools ที่ถูกเรียกอัตโนมัติเมื่อเลือก client (ไม่ใช่ manual analysis)
AUTO_RUN_TOOLS = {"windows_sys_programs", "analysis_info", "timeline"}


def _non_autorun_analysis_ids(db_session=None):
    """
    Subquery: return analysis IDs that have at least one tool result
    NOT in AUTO_RUN_TOOLS — i.e. real user-initiated analyses.
    """
    return (
        select(TriageToolResult.analysis_id)
        .where(TriageToolResult.tool_name.notin_(AUTO_RUN_TOOLS))
        .group_by(TriageToolResult.analysis_id)
    )


@router.get("/analyses")
async def list_analyses(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    client_id: Optional[str] = None,
    status: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/dashboard/analyses")),
):
    """List recent triage analyses with pagination."""
    query = select(TriageAnalysis).order_by(TriageAnalysis.created_at.desc())

    if client_id:
        query = query.where(TriageAnalysis.client_id == client_id)
    if status:
        query = query.where(TriageAnalysis.status == status)

    # Count total
    count_query = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_query)).scalar() or 0

    # Paginate
    offset = (page - 1) * page_size
    query = query.offset(offset).limit(page_size)
    result = await db.execute(query)
    analyses = result.scalars().all()

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": str(a.id),
                "client_id": a.client_id,
                "hostname": a.hostname,
                "os_type": a.os_type,
                "tools_selected": a.tools_selected,
                "status": a.status,
                "results_file": a.results_file,
                "summary": a.summary,
                "created_at": a.created_at.isoformat() if a.created_at else None,
                "updated_at": a.updated_at.isoformat() if a.updated_at else None,
            }
            for a in analyses
        ],
    }


@router.get("/analyses/{analysis_id}")
async def get_analysis(
    analysis_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/dashboard/analyses")),
):
    """Get a single analysis with its tool results."""
    query = (
        select(TriageAnalysis)
        .options(selectinload(TriageAnalysis.tool_results))
        .where(TriageAnalysis.id == analysis_id)
    )
    result = await db.execute(query)
    analysis = result.scalar_one_or_none()

    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis not found")

    return {
        "id": str(analysis.id),
        "client_id": analysis.client_id,
        "hostname": analysis.hostname,
        "os_type": analysis.os_type,
        "tools_selected": analysis.tools_selected,
        "status": analysis.status,
        "results_file": analysis.results_file,
        "summary": analysis.summary,
        "analysis_metadata": analysis.analysis_metadata,
        "created_at": analysis.created_at.isoformat() if analysis.created_at else None,
        "updated_at": analysis.updated_at.isoformat() if analysis.updated_at else None,
        "tool_results": [
            {
                "id": str(tr.id),
                "tool_name": tr.tool_name,
                "row_count": tr.row_count,
                "results_json": tr.results_json,
                "results_summary": tr.results_summary,
                "status": tr.status,
                "error_message": tr.error_message,
                "executed_at": tr.executed_at.isoformat() if tr.executed_at else None,
            }
            for tr in analysis.tool_results
        ],
    }


@router.get("/stats")
async def get_stats(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/dashboard/stats")),
):
    """Get summary statistics across all analyses (excluding auto-run)."""

    # Subquery: only real (non-auto-run) analysis IDs
    real_ids = _non_autorun_analysis_ids().subquery()

    total_analyses = (
        await db.execute(
            select(func.count(TriageAnalysis.id))
            .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        )
    ).scalar() or 0

    completed = (
        await db.execute(
            select(func.count(TriageAnalysis.id))
            .where(TriageAnalysis.status == "completed")
            .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        )
    ).scalar() or 0

    failed = (
        await db.execute(
            select(func.count(TriageAnalysis.id))
            .where(TriageAnalysis.status == "failed")
            .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        )
    ).scalar() or 0

    unique_clients = (
        await db.execute(
            select(func.count(func.distinct(TriageAnalysis.client_id)))
            .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        )
    ).scalar() or 0

    # Top tools by usage (exclude analysis-derived, metadata, and auto-run tools)
    _EXCLUDED_TOOLS = {
        "virustotal_analysis", "high_risk_processes", "process_tree",
        "ai_analysis", "analysis_info", "timeline", "client_info",
        "windows_sys_programs",
    }
    tool_usage_query = (
        select(
            TriageToolResult.tool_name,
            func.count(TriageToolResult.id).label("count"),
        )
        .where(TriageToolResult.tool_name.notin_(_EXCLUDED_TOOLS))
        .where(TriageToolResult.analysis_id.in_(select(real_ids.c.analysis_id)))
        .group_by(TriageToolResult.tool_name)
        .order_by(func.count(TriageToolResult.id).desc())
        .limit(20)
    )
    tool_usage_result = await db.execute(tool_usage_query)
    tool_usage = [
        {"tool_name": row.tool_name, "count": row.count}
        for row in tool_usage_result
    ]

    # OS type breakdown (only real analyses, skip empty os_type)
    os_breakdown_query = (
        select(
            TriageAnalysis.os_type,
            func.count(TriageAnalysis.id).label("count"),
        )
        .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        .where(TriageAnalysis.os_type.isnot(None))
        .where(TriageAnalysis.os_type != "")
        .group_by(TriageAnalysis.os_type)
    )
    os_result = await db.execute(os_breakdown_query)
    os_breakdown = [
        {"os_type": row.os_type, "count": row.count} for row in os_result
    ]

    return {
        "total_analyses": total_analyses,
        "completed": completed,
        "failed": failed,
        "unique_clients": unique_clients,
        "tool_usage": tool_usage,
        "os_breakdown": os_breakdown,
    }


@router.get("/timeline/{analysis_id}")
async def get_timeline(
    analysis_id: uuid.UUID,
    page: int = Query(1, ge=1),
    page_size: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/dashboard/timeline")),
):
    """Get timeline events for a specific analysis."""
    # Verify analysis exists
    analysis = (
        await db.execute(
            select(TriageAnalysis.id).where(TriageAnalysis.id == analysis_id)
        )
    ).scalar_one_or_none()

    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis not found")

    query = (
        select(TriageTimelineEvent)
        .where(TriageTimelineEvent.analysis_id == analysis_id)
        .order_by(TriageTimelineEvent.event_timestamp.asc().nulls_last())
    )

    count_query = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_query)).scalar() or 0

    offset = (page - 1) * page_size
    query = query.offset(offset).limit(page_size)
    result = await db.execute(query)
    events = result.scalars().all()

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": str(e.id),
                "tool_name": e.tool_name,
                "event_timestamp": e.event_timestamp.isoformat() if e.event_timestamp else None,
                "event_type": e.event_type,
                "priority": e.priority,
                "title": e.title,
                "description": e.description,
                "details": e.details,
                "tags": e.tags,
            }
            for e in events
        ],
    }
