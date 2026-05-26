"""
Endpoint Actions API — Client Management, Quarantine Host, Live Shell
"""

import json
import time
import logging
from typing import Optional, Dict, Any

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

from app.auth import auth
from app.config import settings

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/endpoint-actions", tags=["Endpoint Actions"])


# ── Pydantic Models ──────────────────────────────────────────────────

class QuarantineRequest(BaseModel):
    client_id: str
    os_type: str = "windows"
    action: str  # "quarantine" or "unquarantine"
    message_box: Optional[str] = None


class ShellExecuteRequest(BaseModel):
    client_id: str
    os_type: str = "windows"
    command: str
    timeout: int = 30


# ── Helpers ──────────────────────────────────────────────────────────

def _get_velociraptor_stub():
    """Create gRPC stub for Velociraptor API."""
    import pyvelociraptor
    from pyvelociraptor import api_pb2_grpc
    import grpc

    config = pyvelociraptor.LoadConfigFile(settings.velociraptor_api_config_path)
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"),
    )
    options = (
        ("grpc.ssl_target_name_override", "VelociraptorServer"),
        ("grpc.max_receive_message_length", 10 * 1024 * 1024),
    )
    channel = grpc.secure_channel(config["api_connection_string"], creds, options)
    stub = api_pb2_grpc.APIStub(channel)
    return stub, channel


def _run_vql(stub, vql: str, max_wait: int = 10, max_row: int = 1000) -> list:
    """Execute VQL and return rows."""
    from pyvelociraptor import api_pb2

    request = api_pb2.VQLCollectorArgs(
        max_wait=max_wait,
        max_row=max_row,
        Query=[api_pb2.VQLRequest(VQL=vql)],
    )
    rows = []
    for response in stub.Query(request):
        if response.Response:
            rows.extend(json.loads(response.Response))
    return rows


def _get_shell_artifact(os_type: str) -> str:
    if os_type == "windows":
        return "Windows.System.PowerShell"
    return "Linux.Sys.BashShell"


def _escape_for_vql(command: str) -> str:
    return command.replace("\\", "\\\\").replace(chr(39), chr(39) + chr(39))


# ── Client List (exclude collector imports) ──────────────────────────

@router.get("/clients")
async def list_clients(
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/endpoint-actions/clients")),
):
    """List all Velociraptor clients, excluding offline collector imports."""
    try:
        stub, channel = _get_velociraptor_stub()

        vql = """
        SELECT client_id,
               os_info.hostname AS hostname,
               os_info.system AS os_type,
               os_info.fqdn AS fqdn,
               last_seen_at,
               labels
        FROM clients()
        ORDER BY hostname
        LIMIT 1000
        """
        all_clients = _run_vql(stub, vql)
        channel.close()

        # Get imported client_ids from DB to exclude them
        imported_ids = set()
        try:
            from sqlalchemy import select
            from app.database import AsyncSessionLocal
            from app.models.import_collection import ImportCollectionTask

            import asyncio
            async with AsyncSessionLocal() as db:
                result = await db.execute(
                    select(ImportCollectionTask.client_id).where(
                        ImportCollectionTask.status == "completed",
                        ImportCollectionTask.client_id.isnot(None),
                    )
                )
                imported_ids = {row[0] for row in result.fetchall()}
        except Exception as e:
            logger.warning(f"Could not fetch imported client_ids: {e}")

        now_us = time.time() * 1_000_000
        clients = []
        for c in all_clients:
            cid = c.get("client_id", "")
            hostname = c.get("hostname", "")
            if not cid or not hostname:
                continue
            # Only exclude imported clients that have no real OS (pure offline imports)
            if cid in imported_ids and not c.get("os_type"):
                continue

            last_seen = c.get("last_seen_at", 0) or 0
            online = (now_us - last_seen) < 120_000_000  # 2 minutes

            labels = c.get("labels", []) or []
            clients.append({
                "client_id": cid,
                "hostname": hostname,
                "os_type": c.get("os_type", ""),
                "fqdn": c.get("fqdn", ""),
                "last_seen_at": last_seen,
                "online": online,
                "labels": labels,
                "is_quarantined": any("quarantine" in str(l).lower() for l in labels),
            })

        return {"success": True, "clients": clients}

    except Exception as e:
        logger.error(f"Error listing clients: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ── Client Info ─────────────────────────────────────────────────────

@router.get("/client-info/{client_id}")
async def get_client_info(
    client_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/endpoint-actions/client-info/*")),
):
    """Get detailed client information from Velociraptor."""
    try:
        stub, channel = _get_velociraptor_stub()
        vql = (
            f"SELECT client_id, os_info, agent_information, "
            f"first_seen_at, last_seen_at, last_ip, labels "
            f"FROM clients(client_id='{client_id}') LIMIT 1"
        )
        rows = _run_vql(stub, vql)
        channel.close()

        if not rows:
            raise HTTPException(status_code=404, detail="Client not found")

        c = rows[0]
        os_info = c.get("os_info") or {}
        agent = c.get("agent_information") or {}

        return {
            "success": True,
            "hostname": os_info.get("hostname", ""),
            "fqdn": os_info.get("fqdn", ""),
            "os_type": os_info.get("system", ""),
            "os_version": os_info.get("release", ""),
            "architecture": os_info.get("machine", ""),
            "platform": os_info.get("platform", ""),
            "last_ip": c.get("last_ip", ""),
            "mac_addresses": os_info.get("mac_addresses", []),
            "agent_version": agent.get("version", ""),
            "agent_build_time": agent.get("build_time", ""),
            "first_seen": c.get("first_seen_at", 0),
            "last_seen": c.get("last_seen_at", 0),
            "labels": c.get("labels", []),
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting client info: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ── Quarantine ───────────────────────────────────────────────────────

@router.get("/quarantine-status/{client_id}")
async def get_quarantine_status(
    client_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/endpoint-actions/quarantine-status/*")),
):
    """Check if a client is quarantined by inspecting its labels."""
    try:
        stub, channel = _get_velociraptor_stub()
        vql = f"SELECT client_id, labels FROM clients(client_id='{client_id}')"
        rows = _run_vql(stub, vql)
        channel.close()

        if not rows:
            raise HTTPException(status_code=404, detail="Client not found")

        labels = rows[0].get("labels", []) or []
        logger.info(f"Quarantine status for {client_id}: labels={labels}")
        is_quarantined = any(
            "quarantine" in str(label).lower() for label in labels
        )
        return {
            "success": True,
            "client_id": client_id,
            "is_quarantined": is_quarantined,
            "labels": labels,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting quarantine status: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/quarantine")
async def quarantine_host(
    body: QuarantineRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/endpoint-actions/quarantine")),
):
    """Quarantine or unquarantine a host."""
    try:
        stub, channel = _get_velociraptor_stub()

        if body.os_type != "windows":
            channel.close()
            raise HTTPException(
                status_code=400,
                detail="Quarantine is currently supported on Windows only",
            )

        if body.action == "quarantine":
            if body.message_box:
                escaped_msg = _escape_for_vql(body.message_box)
                env_str = f", env=dict(`MessageBox`='{escaped_msg}')"
            else:
                env_str = ""
            vql = f"""
            SELECT collect_client(
                client_id='{body.client_id}',
                urgent=true,
                artifacts='Windows.Remediation.Quarantine'
                {env_str},
                timeout=60
            ) AS Flow FROM scope()
            """
        elif body.action == "unquarantine":
            vql = f"""
            SELECT collect_client(
                client_id='{body.client_id}',
                urgent=true,
                artifacts='Windows.Remediation.Quarantine',
                env=dict(`RemovePolicy`='Y'),
                timeout=60
            ) AS Flow FROM scope()
            """
        else:
            channel.close()
            raise HTTPException(status_code=400, detail="action must be 'quarantine' or 'unquarantine'")

        logger.info(f"Quarantine action={body.action} for {body.client_id}")
        rows = _run_vql(stub, vql, max_wait=30)

        flow_id = None
        if rows:
            flow = rows[0].get("Flow", {})
            if isinstance(flow, dict):
                flow_id = flow.get("flow_id") or flow.get("session_id")

        # Set/remove Quarantine label immediately so UI reflects the change
        if body.action == "quarantine":
            label_vql = f"SELECT label(client_id='{body.client_id}', labels='Quarantine', op='set') FROM scope()"
        else:
            label_vql = f"SELECT label(client_id='{body.client_id}', labels='Quarantine', op='remove') FROM scope()"
        try:
            _run_vql(stub, label_vql, max_wait=10)
        except Exception as e:
            logger.warning(f"Failed to set quarantine label: {e}")

        channel.close()

        action_label = "Quarantine initiated" if body.action == "quarantine" else "Quarantine removed"
        return {
            "success": True,
            "flow_id": flow_id,
            "message": action_label,
            "is_quarantined": body.action == "quarantine",
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Quarantine error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ── Live Shell ───────────────────────────────────────────────────────

@router.post("/shell/execute")
async def shell_execute(
    body: ShellExecuteRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/endpoint-actions/shell/execute")),
):
    """Execute a shell command on a client endpoint."""
    try:
        stub, channel = _get_velociraptor_stub()

        artifact = _get_shell_artifact(body.os_type)
        escaped_cmd = _escape_for_vql(body.command)
        timeout = max(10, min(body.timeout, 600))

        vql = f"""
        LET collection <= collect_client(
            client_id='{body.client_id}',
            urgent=true,
            artifacts='{artifact}',
            env=dict(`Command`='{escaped_cmd}'),
            timeout={timeout}
        )
        SELECT collection.flow_id AS flow_id FROM scope()
        """

        logger.info(f"Shell execute on {body.client_id}: {body.command[:100]}")
        rows = _run_vql(stub, vql, max_wait=timeout + 10)
        channel.close()

        flow_id = None
        if rows:
            flow_id = rows[0].get("flow_id")

        if not flow_id:
            raise HTTPException(status_code=500, detail="Failed to start shell command — no flow_id returned")

        # Save to shell history
        try:
            from app.models.shell_history import ShellHistory
            from app.database import AsyncSessionLocal
            async with AsyncSessionLocal() as session:
                record = ShellHistory(
                    client_id=body.client_id,
                    hostname=body.hostname if hasattr(body, 'hostname') else None,
                    username=current_user.get("username", ""),
                    os_type=body.os_type,
                    command=body.command,
                    flow_id=flow_id,
                    status="RUNNING",
                )
                session.add(record)
                await session.commit()
        except Exception as e:
            logger.warning(f"Failed to save shell history: {e}")

        return {"success": True, "flow_id": flow_id}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Shell execute error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/shell/result/{client_id}/{flow_id}")
async def shell_result(
    client_id: str,
    flow_id: str,
    os_type: str = "windows",
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/endpoint-actions/shell/result/*")),
):
    """Get shell command result by polling flow status and reading output."""
    try:
        stub, channel = _get_velociraptor_stub()

        # Check flow status
        status_rows = _run_vql(
            stub,
            f"SELECT state FROM flows(client_id='{client_id}', flow_id='{flow_id}')",
            max_wait=5,
        )
        state = status_rows[0].get("state", "RUNNING") if status_rows else "RUNNING"

        output = ""
        if state == "FINISHED":
            artifact = _get_shell_artifact(os_type)
            result_rows = _run_vql(
                stub,
                f"SELECT * FROM source(client_id='{client_id}', flow_id='{flow_id}', artifact='{artifact}')",
                max_wait=10,
            )
            output_parts = []
            for row in result_rows:
                stdout = row.get("Stdout", "")
                stderr = row.get("Stderr", "")
                if stdout:
                    output_parts.append(stdout)
                if stderr:
                    output_parts.append(f"[STDERR] {stderr}")
            output = "\n".join(output_parts)

        channel.close()

        # Update shell history with output
        if state in ("FINISHED", "ERROR"):
            try:
                from app.models.shell_history import ShellHistory
                from app.database import AsyncSessionLocal
                from sqlalchemy import update
                async with AsyncSessionLocal() as session:
                    await session.execute(
                        update(ShellHistory)
                        .where(ShellHistory.flow_id == flow_id)
                        .values(output=output[:10000] if output else None, status=state)
                    )
                    await session.commit()
            except Exception as e:
                logger.warning(f"Failed to update shell history: {e}")

        return {
            "success": True,
            "status": state,
            "output": output,
            "flow_id": flow_id,
        }

    except Exception as e:
        logger.error(f"Shell result error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/shell/history/{client_id}")
async def shell_history(
    client_id: str,
    limit: int = 100,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/endpoint-actions/shell/history/*")),
):
    """Get shell command history for a client."""
    try:
        from app.models.shell_history import ShellHistory
        from app.database import AsyncSessionLocal
        from sqlalchemy import select

        async with AsyncSessionLocal() as session:
            result = await session.execute(
                select(ShellHistory)
                .where(ShellHistory.client_id == client_id)
                .order_by(ShellHistory.created_at.desc())
                .limit(limit)
            )
            records = result.scalars().all()
            return {
                "success": True,
                "history": [r.to_dict() for r in reversed(records)],
            }
    except Exception as e:
        logger.error(f"Shell history error: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/shell/history")
async def shell_history_all(
    limit: int = 200,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/endpoint-actions/shell/history")),
):
    """Get all shell command history (admin)."""
    try:
        from app.models.shell_history import ShellHistory
        from app.database import AsyncSessionLocal
        from sqlalchemy import select

        async with AsyncSessionLocal() as session:
            result = await session.execute(
                select(ShellHistory)
                .order_by(ShellHistory.created_at.desc())
                .limit(limit)
            )
            records = result.scalars().all()
            return {
                "success": True,
                "history": [r.to_dict() for r in records],
            }
    except Exception as e:
        logger.error(f"Shell history error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
