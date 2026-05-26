# -*- coding: utf-8 -*-
"""Dashboard analytics API endpoints for triage severity, comparison, and time-series."""

import logging
import uuid
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, cast, func, select, String
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth import auth
from app.database import get_db
from app.utils.diff_engine import compare_analyses
from app.utils.severity_scorer import compute_severity, severity_level
from onexsec_core_db.models.dfir.triage_analysis import (
    TriageAnalysis,
    TriageToolResult,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/dashboard", tags=["dashboard-analytics"])

# Tools ที่ถูกเรียกอัตโนมัติเมื่อเลือก client (ไม่ใช่ manual analysis)
AUTO_RUN_TOOLS = {"windows_sys_programs", "analysis_info", "timeline"}


def _non_autorun_analysis_ids():
    """Subquery: analysis IDs ที่มี tool result อย่างน้อย 1 ตัวที่ไม่ใช่ auto-run."""
    return (
        select(TriageToolResult.analysis_id)
        .where(TriageToolResult.tool_name.notin_(AUTO_RUN_TOOLS))
        .group_by(TriageToolResult.analysis_id)
    )


async def _latest_tool_results_by_client(
    db: AsyncSession, client_ids: list[str]
) -> dict[str, list[dict]]:
    """
    For each client, get the latest TriageToolResult per tool_name
    across ALL completed analyses (excluding auto-run tools).
    Returns {client_id: [{"tool_name": ..., "results_json": ...}, ...]}.
    """
    if not client_ids:
        return {}

    # Subquery: latest executed_at per (client_id, tool_name)
    latest_sq = (
        select(
            TriageAnalysis.client_id,
            TriageToolResult.tool_name,
            func.max(TriageToolResult.executed_at).label("max_exec"),
        )
        .join(TriageAnalysis, TriageToolResult.analysis_id == TriageAnalysis.id)
        .where(TriageAnalysis.client_id.in_(client_ids))
        .where(TriageAnalysis.status == "completed")
        .where(TriageToolResult.tool_name.notin_(AUTO_RUN_TOOLS))
        .where(TriageToolResult.status == "completed")
        .group_by(TriageAnalysis.client_id, TriageToolResult.tool_name)
    ).subquery()

    # Join back to get actual results_json
    query = (
        select(
            TriageAnalysis.client_id,
            TriageToolResult.tool_name,
            TriageToolResult.results_json,
        )
        .join(TriageAnalysis, TriageToolResult.analysis_id == TriageAnalysis.id)
        .join(
            latest_sq,
            (TriageAnalysis.client_id == latest_sq.c.client_id)
            & (TriageToolResult.tool_name == latest_sq.c.tool_name)
            & (TriageToolResult.executed_at == latest_sq.c.max_exec),
        )
    )

    result = await db.execute(query)
    grouped: dict[str, list[dict]] = {}
    for row in result:
        grouped.setdefault(row.client_id, []).append({
            "tool_name": row.tool_name,
            "results_json": row.results_json,
        })
    return grouped


# ---------------------------------------------------------------------------
# B.1  GET /api/dashboard/clients
# ---------------------------------------------------------------------------

@router.get("/clients")
async def list_clients(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    os_type: Optional[str] = None,
    severity_level_filter: Optional[str] = Query(None, alias="severity_level"),
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/dashboard/clients")
    ),
):
    """List all clients with latest analysis info and severity summary."""

    # Subquery: only real (non-auto-run) analysis IDs
    real_ids = _non_autorun_analysis_ids().subquery()

    # Subquery: latest analysis per client (excluding auto-run)
    latest_sq = (
        select(
            TriageAnalysis.client_id,
            func.max(TriageAnalysis.created_at).label("latest_at"),
            func.count(TriageAnalysis.id).label("analysis_count"),
        )
        .where(TriageAnalysis.status == "completed")
        .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        .group_by(TriageAnalysis.client_id)
    )

    if os_type:
        latest_sq = latest_sq.where(TriageAnalysis.os_type == os_type)

    latest_sq = latest_sq.subquery()

    # Join back to get the actual latest analysis row
    query = (
        select(TriageAnalysis, latest_sq.c.analysis_count)
        .join(
            latest_sq,
            (TriageAnalysis.client_id == latest_sq.c.client_id)
            & (TriageAnalysis.created_at == latest_sq.c.latest_at),
        )
        .order_by(latest_sq.c.latest_at.desc())
    )

    # Count total
    count_q = select(func.count()).select_from(latest_sq)
    total = (await db.execute(count_q)).scalar() or 0

    # Paginate
    offset = (page - 1) * page_size
    result = await db.execute(query.offset(offset).limit(page_size))
    rows = result.all()

    # Collect client_ids from current page
    page_client_ids = [analysis.client_id for analysis, _ in rows]

    # Get latest tool result per tool across ALL analyses for these clients
    tool_results_by_client = await _latest_tool_results_by_client(db, page_client_ids)

    items = []
    for analysis, analysis_count in rows:
        tool_results_data = tool_results_by_client.get(analysis.client_id, [])
        sev = compute_severity(tool_results_data)

        item = {
            "client_id": analysis.client_id,
            "hostname": analysis.hostname,
            "os_type": analysis.os_type,
            "analysis_count": analysis_count,
            "latest_analysis_id": str(analysis.id),
            "latest_analysis_at": analysis.created_at.isoformat() if analysis.created_at else None,
            "severity_score": sev["overall_score"],
            "severity_level": sev["overall_level"],
            "critical_findings_count": len(sev["critical_findings"]),
        }

        # Apply severity filter if specified
        if severity_level_filter and item["severity_level"] != severity_level_filter:
            continue

        items.append(item)

    return {"total": total, "page": page, "page_size": page_size, "items": items}


# ---------------------------------------------------------------------------
# B.2  GET /api/dashboard/clients/{client_id}/history
# ---------------------------------------------------------------------------

@router.get("/clients/{client_id}/history")
async def get_client_history(
    client_id: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/dashboard/clients/history")
    ),
):
    """Get analysis history for a specific client with severity scores."""

    real_ids = _non_autorun_analysis_ids().subquery()

    base = (
        select(TriageAnalysis)
        .where(TriageAnalysis.client_id == client_id)
        .where(TriageAnalysis.status == "completed")
        .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        .options(selectinload(TriageAnalysis.tool_results))
        .order_by(TriageAnalysis.created_at.desc())
    )

    count_q = (
        select(func.count(TriageAnalysis.id))
        .where(TriageAnalysis.client_id == client_id)
        .where(TriageAnalysis.status == "completed")
        .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
    )
    total = (await db.execute(count_q)).scalar() or 0

    offset = (page - 1) * page_size
    result = await db.execute(base.offset(offset).limit(page_size))
    analyses = result.scalars().all()

    items = []
    for a in analyses:
        tool_data = [
            {"tool_name": tr.tool_name, "results_json": tr.results_json}
            for tr in a.tool_results
        ]
        sev = compute_severity(tool_data)

        items.append({
            "id": str(a.id),
            "hostname": a.hostname,
            "os_type": a.os_type,
            "tools_selected": a.tools_selected,
            "status": a.status,
            "summary": a.summary,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "severity_score": sev["overall_score"],
            "severity_level": sev["overall_level"],
            "categories": {
                k: {"score": v["score"], "level": v["level"]}
                for k, v in sev["categories"].items()
            },
            "critical_findings_count": len(sev["critical_findings"]),
            "critical_findings": sev["critical_findings"],
            "tool_results": [
                {
                    "id": str(tr.id),
                    "tool_name": tr.tool_name,
                    "row_count": tr.row_count,
                    "status": tr.status,
                }
                for tr in a.tool_results
            ],
        })

    return {"client_id": client_id, "total": total, "page": page, "page_size": page_size, "items": items}


# ---------------------------------------------------------------------------
# B.3  GET /api/dashboard/compare/{analysis_id_a}/{analysis_id_b}
# ---------------------------------------------------------------------------

@router.get("/compare/{analysis_id_a}/{analysis_id_b}")
async def compare_two_analyses(
    analysis_id_a: uuid.UUID,
    analysis_id_b: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/dashboard/compare")
    ),
):
    """Compare two analyses (must be same client_id). Returns per-tool diff."""

    query = (
        select(TriageAnalysis)
        .where(TriageAnalysis.id.in_([analysis_id_a, analysis_id_b]))
        .options(selectinload(TriageAnalysis.tool_results))
    )
    result = await db.execute(query)
    analyses = {a.id: a for a in result.scalars().all()}

    if analysis_id_a not in analyses:
        raise HTTPException(404, detail=f"Analysis {analysis_id_a} not found")
    if analysis_id_b not in analyses:
        raise HTTPException(404, detail=f"Analysis {analysis_id_b} not found")

    a = analyses[analysis_id_a]
    b = analyses[analysis_id_b]

    if a.client_id != b.client_id:
        raise HTTPException(400, detail="Both analyses must belong to the same client")

    tool_results_a = [
        {"tool_name": tr.tool_name, "results_json": tr.results_json}
        for tr in a.tool_results
    ]
    tool_results_b = [
        {"tool_name": tr.tool_name, "results_json": tr.results_json}
        for tr in b.tool_results
    ]

    diff = compare_analyses(tool_results_a, tool_results_b)
    sev_a = compute_severity(tool_results_a)
    sev_b = compute_severity(tool_results_b)

    return {
        "analysis_a": {
            "id": str(a.id),
            "hostname": a.hostname,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "severity_score": sev_a["overall_score"],
            "severity_level": sev_a["overall_level"],
        },
        "analysis_b": {
            "id": str(b.id),
            "hostname": b.hostname,
            "created_at": b.created_at.isoformat() if b.created_at else None,
            "severity_score": sev_b["overall_score"],
            "severity_level": sev_b["overall_level"],
        },
        "score_delta": sev_b["overall_score"] - sev_a["overall_score"],
        "diff": diff,
        "new_critical_findings": [
            f for f in sev_b["critical_findings"]
            if f not in sev_a["critical_findings"]
        ],
    }


# ---------------------------------------------------------------------------
# B.4  GET /api/dashboard/analyses/{analysis_id}/severity
# ---------------------------------------------------------------------------

@router.get("/analyses/{analysis_id}/severity")
async def get_analysis_severity(
    analysis_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/dashboard/analyses/severity")
    ),
):
    """Compute severity score for a single analysis (compute-on-read)."""

    query = (
        select(TriageAnalysis)
        .where(TriageAnalysis.id == analysis_id)
        .options(selectinload(TriageAnalysis.tool_results))
    )
    result = await db.execute(query)
    analysis = result.scalar_one_or_none()

    if not analysis:
        raise HTTPException(404, detail="Analysis not found")

    tool_data = [
        {"tool_name": tr.tool_name, "results_json": tr.results_json}
        for tr in analysis.tool_results
    ]
    sev = compute_severity(tool_data)

    return {
        "analysis_id": str(analysis.id),
        "client_id": analysis.client_id,
        "hostname": analysis.hostname,
        "created_at": analysis.created_at.isoformat() if analysis.created_at else None,
        **sev,
    }


# ---------------------------------------------------------------------------
# B.5  GET /api/dashboard/timeseries
# ---------------------------------------------------------------------------

@router.get("/timeseries")
async def get_timeseries(
    interval: str = Query("day", regex="^(day|week|month)$"),
    days: int = Query(90, ge=1, le=365),
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/dashboard/timeseries")
    ),
):
    """
    Time-series aggregation: analysis count per interval.

    Also returns severity trend by computing severity for recent analyses.
    """

    since = datetime.utcnow() - timedelta(days=days)

    # Subquery: only real (non-auto-run) analysis IDs
    real_ids = _non_autorun_analysis_ids().subquery()

    # Determine truncation function based on interval
    if interval == "day":
        trunc = func.date_trunc("day", TriageAnalysis.created_at)
    elif interval == "week":
        trunc = func.date_trunc("week", TriageAnalysis.created_at)
    else:
        trunc = func.date_trunc("month", TriageAnalysis.created_at)

    # Analysis count per interval (excluding auto-run)
    count_query = (
        select(
            trunc.label("period"),
            func.count(TriageAnalysis.id).label("count"),
            func.count(func.distinct(TriageAnalysis.client_id)).label("unique_clients"),
        )
        .where(TriageAnalysis.created_at >= since)
        .where(TriageAnalysis.status == "completed")
        .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        .group_by(trunc)
        .order_by(trunc)
    )

    result = await db.execute(count_query)
    timeseries = [
        {
            "period": row.period.isoformat() if row.period else None,
            "count": row.count,
            "unique_clients": row.unique_clients,
        }
        for row in result
    ]

    # Severity trend: compute for each analysis using its own tool results
    recent_query = (
        select(TriageAnalysis)
        .where(TriageAnalysis.status == "completed")
        .where(TriageAnalysis.id.in_(select(real_ids.c.analysis_id)))
        .options(selectinload(TriageAnalysis.tool_results))
    )
    recent_result = await db.execute(recent_query)
    recent_analyses = recent_result.scalars().all()

    severity_counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for a in recent_analyses:
        tool_data = [
            {"tool_name": tr.tool_name, "results_json": tr.results_json}
            for tr in a.tool_results
        ]
        sev = compute_severity(tool_data)
        severity_counts[sev["overall_level"]] += 1

    return {
        "interval": interval,
        "days": days,
        "timeseries": timeseries,
        "severity_distribution": severity_counts,
    }
