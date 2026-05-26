# -*- coding: utf-8 -*-
"""Tool Analytics API endpoints — per-tool severity across analyses."""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth import auth
from app.database import get_db
from app.utils.tool_severity import classify_tool_rows, compute_tool_severity
from onexsec_core_db.models.dfir.triage_analysis import (
    TriageAnalysis,
    TriageToolResult,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/tool-analytics", tags=["tool-analytics"])


# ---------------------------------------------------------------------------
# GET /api/tool-analytics/clients
# ---------------------------------------------------------------------------

@router.get("/clients")
async def list_clients(
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/tool-analytics/clients")
    ),
):
    """List clients with analysis count (lightweight, no results_json)."""

    # Subquery: per-client aggregates
    latest_sq = (
        select(
            TriageAnalysis.client_id,
            func.max(TriageAnalysis.created_at).label("latest_at"),
            func.count(TriageAnalysis.id).label("analysis_count"),
        )
        .where(TriageAnalysis.status == "completed")
        .group_by(TriageAnalysis.client_id)
        .subquery()
    )

    # Join back to the latest row for timestamps
    query = (
        select(TriageAnalysis, latest_sq.c.analysis_count)
        .join(
            latest_sq,
            (TriageAnalysis.client_id == latest_sq.c.client_id)
            & (TriageAnalysis.created_at == latest_sq.c.latest_at),
        )
        .order_by(latest_sq.c.latest_at.desc())
    )

    result = await db.execute(query)
    rows = result.all()

    # For clients where hostname is NULL on the latest row,
    # look up the most recent analysis that HAS a hostname.
    clients_missing_hostname = [
        a.client_id for a, _ in rows
        if not a.hostname
    ]
    hostname_map: dict = {}
    if clients_missing_hostname:
        hostname_q = (
            select(
                TriageAnalysis.client_id,
                TriageAnalysis.hostname,
                TriageAnalysis.os_type,
            )
            .where(TriageAnalysis.client_id.in_(clients_missing_hostname))
            .where(TriageAnalysis.hostname.isnot(None))
            .where(TriageAnalysis.hostname != "")
            .order_by(TriageAnalysis.created_at.desc())
        )
        hn_result = await db.execute(hostname_q)
        for hn_row in hn_result.all():
            if hn_row.client_id not in hostname_map:
                hostname_map[hn_row.client_id] = {
                    "hostname": hn_row.hostname,
                    "os_type": hn_row.os_type,
                }

    # Fallback: extract hostname from client_info tool result in triage_tool_results
    still_missing = [cid for cid in clients_missing_hostname if cid not in hostname_map]
    if still_missing:
        ci_q = (
            select(TriageAnalysis.client_id, TriageToolResult.results_json)
            .join(TriageToolResult, TriageToolResult.analysis_id == TriageAnalysis.id)
            .where(TriageAnalysis.client_id.in_(still_missing))
            .where(TriageToolResult.tool_name == "client_info")
            .where(TriageToolResult.results_json.isnot(None))
            .order_by(TriageAnalysis.created_at.desc())
        )
        ci_result = await db.execute(ci_q)
        for ci_row in ci_result.all():
            if ci_row.client_id in hostname_map:
                continue
            rj = ci_row.results_json
            if isinstance(rj, dict):
                hn = rj.get("Hostname") or rj.get("hostname") or ""
                ot = rj.get("OS") or rj.get("os_type") or rj.get("OSType") or ""
                if hn:
                    hostname_map[ci_row.client_id] = {"hostname": hn, "os_type": ot}

    # Fallback 2: look up hostname from velociraptor_clients table
    still_missing_2 = [cid for cid in clients_missing_hostname if cid not in hostname_map]
    if still_missing_2:
        try:
            from onexsec_core_db.models.dfir.velociraptor_client import VelociraptorClient
            vc_q = (
                select(VelociraptorClient.client_id, VelociraptorClient.hostname, VelociraptorClient.os_type)
                .where(VelociraptorClient.client_id.in_(still_missing_2))
                .where(VelociraptorClient.hostname.isnot(None))
                .where(VelociraptorClient.hostname != "")
            )
            vc_result = await db.execute(vc_q)
            for vc_row in vc_result.all():
                if vc_row.client_id not in hostname_map:
                    hostname_map[vc_row.client_id] = {
                        "hostname": vc_row.hostname,
                        "os_type": vc_row.os_type,
                    }
        except Exception:
            pass  # Table may not exist yet

    clients = []
    for analysis, analysis_count in rows:
        hostname = analysis.hostname
        os_type = analysis.os_type
        if not hostname and analysis.client_id in hostname_map:
            hostname = hostname_map[analysis.client_id]["hostname"]
            os_type = os_type or hostname_map[analysis.client_id]["os_type"]
        clients.append({
            "client_id": analysis.client_id,
            "hostname": hostname,
            "os_type": os_type,
            "analysis_count": analysis_count,
            "latest_analysis_at": analysis.created_at.isoformat() if analysis.created_at else None,
        })

    return {"clients": clients}


# ---------------------------------------------------------------------------
# GET /api/tool-analytics/clients/{client_id}
# ---------------------------------------------------------------------------

@router.get("/clients/{client_id}")
async def get_client_tool_analytics(
    client_id: str,
    limit: int = Query(20, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/tool-analytics/clients/detail")
    ),
):
    """Full tool analytics for a client — all analyses with per-tool severity."""

    # Total count (before limit)
    count_q = (
        select(func.count(TriageAnalysis.id))
        .where(TriageAnalysis.client_id == client_id)
        .where(TriageAnalysis.status == "completed")
    )
    total_count = (await db.execute(count_q)).scalar() or 0

    if total_count == 0:
        raise HTTPException(status_code=404, detail="No analyses found for this client")

    # Fetch latest N analyses with tool results
    query = (
        select(TriageAnalysis)
        .where(TriageAnalysis.client_id == client_id)
        .where(TriageAnalysis.status == "completed")
        .options(selectinload(TriageAnalysis.tool_results))
        .order_by(TriageAnalysis.created_at.asc())
        .limit(limit)
    )

    result = await db.execute(query)
    analyses = result.scalars().all()

    # Exclude analysis-derived and metadata tools — only show raw triage data
    EXCLUDED_TOOLS = {
        "virustotal_analysis", "high_risk_processes", "process_tree",
        "ai_analysis", "analysis_info", "timeline", "client_info",
    }

    # Build per-tool across-analyses structure
    tools: dict = {}

    for analysis in analyses:
        for tr in analysis.tool_results:
            if tr.status != "completed":
                continue

            tool_name = tr.tool_name
            if tool_name in EXCLUDED_TOOLS:
                continue
            sev = compute_tool_severity(tool_name, tr.results_json)

            if tool_name not in tools:
                tools[tool_name] = {
                    "category": sev["category"],
                    "has_severity": sev["has_severity"],
                    "across_analyses": [],
                }

            entry = {
                "analysis_id": str(analysis.id),
                "created_at": analysis.created_at.isoformat() if analysis.created_at else None,
                "total_rows": sev["total_rows"],
            }

            if sev["has_severity"]:
                entry["severity_distribution"] = sev["severity_distribution"]
            if sev["detected"] is not None:
                entry["detected"] = sev["detected"]

            tools[tool_name]["across_analyses"].append(entry)

    return {
        "client_id": client_id,
        "analysis_count": total_count,
        "displayed_count": len(analyses),
        "tools": tools,
    }


# ---------------------------------------------------------------------------
# GET /api/tool-analytics/clients/{client_id}/tools/{tool_name}/severity-rows
# ---------------------------------------------------------------------------

@router.get("/clients/{client_id}/tools/{tool_name}/severity-rows")
async def get_severity_rows(
    client_id: str,
    tool_name: str,
    severity_level: Optional[str] = Query(None, regex="^(critical|high|medium|low)$"),
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/tool-analytics/severity-rows")
    ),
):
    """Return individual rows with severity classification for a tool."""

    # Find the latest completed analysis that has this tool
    query = (
        select(TriageToolResult.results_json)
        .join(TriageAnalysis, TriageToolResult.analysis_id == TriageAnalysis.id)
        .where(TriageAnalysis.client_id == client_id)
        .where(TriageAnalysis.status == "completed")
        .where(TriageToolResult.tool_name == tool_name)
        .where(TriageToolResult.status == "completed")
        .where(TriageToolResult.results_json.isnot(None))
        .order_by(TriageAnalysis.created_at.desc())
        .limit(1)
    )

    result = await db.execute(query)
    row = result.scalar_one_or_none()

    if row is None:
        raise HTTPException(status_code=404, detail="No results found for this tool")

    classified = classify_tool_rows(tool_name, row)

    if not classified["has_severity"]:
        raise HTTPException(status_code=400, detail="This tool does not support severity classification")

    all_rows = classified["rows"]

    # Build distribution before filtering
    distribution = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for r in all_rows:
        level = r.get("_severity", "low")
        distribution[level] = distribution.get(level, 0) + 1

    # Filter by severity level if requested
    if severity_level:
        all_rows = [r for r in all_rows if r.get("_severity") == severity_level]

    # Cap at 500 rows
    capped = all_rows[:500]

    return {
        "tool_name": tool_name,
        "total": len(all_rows),
        "distribution": distribution,
        "rows": capped,
    }
