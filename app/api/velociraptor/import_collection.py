# -*- coding: utf-8 -*-
"""
FastAPI endpoints for Import Offline Collector
Upload .zip from Velociraptor offline collector.
SCP to Velociraptor server and trigger Server.Utils.ImportCollection.
Import history persisted in PostgreSQL for completed imports.
"""
from fastapi import APIRouter, HTTPException, UploadFile, File, Depends, Query
from pydantic import BaseModel
from typing import Optional
import logging
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import uuid
import time
import os
import subprocess
import threading

logger = logging.getLogger(__name__)

from app.auth import auth
from app.config import settings
from app.database import AsyncSessionLocal
from app.models.import_collection import ImportCollectionTask
from app.models.user import User
from app.utils.collection_ownership import (
    collection_owner_matches_user,
    get_optional_local_user,
    user_can_view_all_collections,
    user_department,
)
from sqlalchemy import select

router = APIRouter(prefix="/api/import-collection", tags=["Import Collection"])

# In-memory tracking for active tasks only
active_tasks = {}
active_tasks_lock = threading.Lock()

# Configuration via env vars
UPLOAD_DIR = os.environ.get("IMPORT_UPLOAD_DIR", "/code/uploads/imports")
VELOCIRAPTOR_SERVER_HOST = os.environ.get("VELOCIRAPTOR_SERVER_HOST", "10.6.6.54")
VELOCIRAPTOR_SERVER_USER = os.environ.get("VELOCIRAPTOR_SERVER_USER", "mofadmin")
VELOCIRAPTOR_SERVER_IMPORT_PATH = os.environ.get("VELOCIRAPTOR_SERVER_IMPORT_PATH", "/tmp/imports")


class ImportTaskResponse(BaseModel):
    task_id: str
    status: str
    filename: Optional[str] = None
    flow_id: Optional[str] = None
    client_id: Optional[str] = None
    hostname: Optional[str] = None
    error: Optional[str] = None
    created_at: Optional[float] = None
    file_size: Optional[int] = None
    owner_username: Optional[str] = None
    owner_department: Optional[str] = None


# ── SSH / SCP helpers ───────────────────────────────────────────────────────

SSH_KEY_CONTAINER_PATH = "/home/appuser/.ssh/id_ed25519"


def _ssh_cmd(remote_user, remote_host, command):
    cmd = ["ssh", "-o", "StrictHostKeyChecking=no", "-o", "BatchMode=yes"]
    if os.path.exists(SSH_KEY_CONTAINER_PATH):
        cmd += ["-i", SSH_KEY_CONTAINER_PATH]
    cmd += [f"{remote_user}@{remote_host}", command]
    return cmd


def _scp_cmd(local_path, remote_user, remote_host, remote_path):
    cmd = ["scp", "-o", "StrictHostKeyChecking=no", "-o", "BatchMode=yes"]
    if os.path.exists(SSH_KEY_CONTAINER_PATH):
        cmd += ["-i", SSH_KEY_CONTAINER_PATH]
    cmd += [local_path, f"{remote_user}@{remote_host}:{remote_path}"]
    return cmd


# ── gRPC helpers ────────────────────────────────────────────────────────────

def _get_stub():
    config_path = settings.velociraptor_api_config_path
    config = pyvelociraptor.LoadConfigFile(config_path)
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
    return api_pb2_grpc.APIStub(channel), channel


def _run_vql(stub, vql: str, timeout: int = 120):
    request = api_pb2.VQLCollectorArgs(
        Query=[api_pb2.VQLRequest(VQL=vql)]
    )
    results = []
    for resp in stub.Query(request, timeout=timeout):
        if resp.Response:
            results.extend(json.loads(resp.Response))
    return results


# ── DB save (completed only) ────────────────────────────────────────────────

def _save_completed_sync(task: dict):
    """Save a completed import to PostgreSQL using sync driver (safe for background threads)."""
    try:
        from sqlalchemy import create_engine
        from sqlalchemy.orm import Session
        from app.config import settings

        sync_url = (
            f"postgresql+psycopg://{settings.postgresql_username}:{settings.postgresql_password}"
            f"@{settings.postgresql_host}:{settings.postgresql_port}/{settings.postgresql_dbname}"
        )
        sync_engine = create_engine(sync_url)
        with Session(sync_engine) as session:
            record = ImportCollectionTask(
                task_id=task["task_id"],
                status=task["status"],
                filename=task.get("filename"),
                file_size=task.get("file_size", 0),
                flow_id=task.get("flow_id"),
                client_id=task.get("client_id"),
                hostname=task.get("hostname"),
                error=task.get("error"),
                owner_username=task.get("owner_username"),
                owner_department=task.get("owner_department"),
            )
            session.add(record)
            session.commit()
        sync_engine.dispose()
        logger.info(f"[ImportCollection] Saved to DB: task_id={task['task_id']} status={task['status']}")
    except Exception as e:
        logger.warning(f"[ImportCollection] Failed to save to DB: {e}")


# ── Background worker ───────────────────────────────────────────────────────

def _scp_and_import_worker(task_id: str, local_path: str, original_name: str):
    remote_host = VELOCIRAPTOR_SERVER_HOST
    remote_user = VELOCIRAPTOR_SERVER_USER
    remote_dir = VELOCIRAPTOR_SERVER_IMPORT_PATH
    remote_path = f"{remote_dir}/{original_name}"

    def _update(status, **kwargs):
        with active_tasks_lock:
            if task_id in active_tasks:
                active_tasks[task_id]["status"] = status
                active_tasks[task_id].update(kwargs)

    try:
        _update("transferring")

        # SCP
        subprocess.run(_ssh_cmd(remote_user, remote_host, f"mkdir -p {remote_dir}"), check=True, capture_output=True, timeout=30)
        subprocess.run(_scp_cmd(local_path, remote_user, remote_host, remote_path), check=True, capture_output=True, timeout=3600)
        subprocess.run(_ssh_cmd(remote_user, remote_host, f"chmod 666 {remote_path}"), check=True, capture_output=True, timeout=30)
        logger.info(f"[ImportCollection] SCP completed: {remote_path}")

        # Delete local file
        try:
            if os.path.exists(local_path):
                os.remove(local_path)
        except Exception:
            pass

        # Import via gRPC
        _update("importing")
        stub, channel = _get_stub()
        escaped_path = remote_path.replace("'", "\\'")
        vql = (
            f"LET collection <= collect_client("
            f"client_id='server', "
            f"artifacts='Server.Utils.ImportCollection', "
            f"env=dict(Path='{escaped_path}'), "
            f"timeout=36000, "
            f"max_bytes=107374182400"
            f") "
            f"SELECT collection.flow_id AS flow_id FROM scope()"
        )

        results = _run_vql(stub, vql, timeout=120)
        flow_id = results[0].get("flow_id") if results else None
        _update("importing", flow_id=flow_id)

        if not flow_id:
            _update("error", error="Failed to get flow_id")
            _save_completed_sync(active_tasks.get(task_id, {}))
            channel.close()
            return

        # Poll
        max_wait = 3600
        elapsed = 0
        while elapsed < max_wait:
            time.sleep(5)
            elapsed += 5
            try:
                sr = _run_vql(stub, f"SELECT state FROM flows(client_id='server', flow_id='{flow_id}') LIMIT 1", timeout=30)
            except Exception:
                continue

            state = "RUNNING"
            if sr and len(sr) > 0:
                raw = sr[0].get("state")
                state_map = {0: "UNSET", 1: "RUNNING", 2: "FINISHED", 3: "ERROR", 4: "ARCHIVED"}
                state = state_map.get(int(raw), "RUNNING") if isinstance(raw, (int, float)) else str(raw).upper()

            if state == "FINISHED":
                rr = _run_vql(stub, f"SELECT total_collected_rows FROM flows(client_id='server', flow_id='{flow_id}') LIMIT 1", timeout=30)
                total_rows = rr[0].get("total_collected_rows", 0) if rr else 0

                if total_rows == 0:
                    _update("error", error="Import finished but no data was imported")
                else:
                    # Get imported client info
                    client_id = hostname = None
                    try:
                        ir = _run_vql(stub, f"SELECT ClientId, Hostname FROM source(client_id='server', flow_id='{flow_id}', artifact='Server.Utils.ImportCollection') LIMIT 1", timeout=30)
                        if ir:
                            client_id = ir[0].get("ClientId")
                            hostname = ir[0].get("Hostname")
                    except Exception:
                        pass

                    _update("completed", client_id=client_id, hostname=hostname)

                    # Cleanup remote
                    try:
                        subprocess.run(_ssh_cmd(remote_user, remote_host, f"rm -f {remote_path}"), capture_output=True, timeout=30)
                    except Exception:
                        pass

                # Save to DB
                _save_completed_sync(active_tasks.get(task_id, {}))
                break
            elif state == "ERROR":
                _update("error", error="Velociraptor import flow ended with error")
                _save_completed_sync(active_tasks.get(task_id, {}))
                break
        else:
            _update("error", error="Import timed out after 1 hour")
            _save_completed_sync(active_tasks.get(task_id, {}))

        channel.close()

    except subprocess.CalledProcessError as e:
        error_msg = e.stderr.decode() if e.stderr else str(e)
        _update("error", error=f"Transfer failed: {error_msg}")
        _save_completed_sync(active_tasks.get(task_id, {}))
    except Exception as e:
        _update("error", error=str(e))
        _save_completed_sync(active_tasks.get(task_id, {}))


# ── Endpoints ───────────────────────────────────────────────────────────────

@router.post("/upload", response_model=ImportTaskResponse)
async def upload_collection(
    file: UploadFile = File(...),
    auto_import: bool = Query(default=False),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "POST", "/api/import-collection/upload")
    ),
):
    if not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Only .zip files are accepted")

    os.makedirs(UPLOAD_DIR, exist_ok=True)
    safe_name = file.filename.replace(" ", "_").replace("/", "_").replace("\\", "_")
    unique_name = f"{uuid.uuid4().hex[:8]}_{safe_name}"
    file_path = os.path.join(UPLOAD_DIR, unique_name)
    task_id = str(uuid.uuid4())

    try:
        total = 0
        with open(file_path, "wb") as f:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                f.write(chunk)
                total += len(chunk)

        task = {
            "task_id": task_id,
            "status": "uploaded",
            "filename": file.filename,
            "file_size": total,
            "flow_id": None,
            "client_id": None,
            "hostname": None,
            "error": None,
            "created_at": time.time(),
            "owner_username": getattr(local_user, "username", None),
            "owner_department": user_department(local_user),
        }

        with active_tasks_lock:
            active_tasks[task_id] = task

        if auto_import:
            task["status"] = "transferring"
            thread = threading.Thread(target=_scp_and_import_worker, args=(task_id, file_path, safe_name), daemon=True)
            thread.start()

        return ImportTaskResponse(**task)

    except Exception as e:
        if os.path.exists(file_path):
            os.remove(file_path)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/import/{task_id}", response_model=ImportTaskResponse)
async def trigger_import(
    task_id: str,
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "POST", "/api/import-collection/import/*")
    ),
):
    with active_tasks_lock:
        task = active_tasks.get(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if not local_user:
        raise HTTPException(status_code=404, detail="Task not found")
    if task.get("owner_department") != user_department(local_user):
        raise HTTPException(status_code=404, detail="Task not found")
    if task["status"] not in ("uploaded", "error"):
        raise HTTPException(status_code=400, detail=f"Cannot import task with status: {task['status']}")

    safe_name = task["filename"].replace(" ", "_").replace("/", "_").replace("\\", "_")
    matching = [f for f in os.listdir(UPLOAD_DIR) if f.endswith(safe_name)] if os.path.exists(UPLOAD_DIR) else []
    if not matching:
        raise HTTPException(status_code=404, detail="Uploaded file not found on server")

    local_path = os.path.join(UPLOAD_DIR, matching[0])
    with active_tasks_lock:
        active_tasks[task_id]["status"] = "transferring"
        active_tasks[task_id]["error"] = None

    thread = threading.Thread(target=_scp_and_import_worker, args=(task_id, local_path, safe_name), daemon=True)
    thread.start()
    return ImportTaskResponse(**active_tasks[task_id])


@router.get("/status/{task_id}", response_model=ImportTaskResponse)
async def get_import_status(
    task_id: str,
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/import-collection/status/*")
    ),
):
    # Check in-memory first (active tasks)
    with active_tasks_lock:
        task = active_tasks.get(task_id)
    if task:
        if not local_user:
            raise HTTPException(status_code=404, detail="Task not found")
        if not collection_owner_matches_user(task.get("owner_department"), local_user):
            raise HTTPException(status_code=404, detail="Task not found")
        return ImportTaskResponse(**task)

    # Fallback to DB (completed/error)
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(ImportCollectionTask).where(ImportCollectionTask.task_id == task_id)
        )
        record = result.scalar_one_or_none()
    if record:
        if not local_user:
            raise HTTPException(status_code=404, detail="Task not found")
        if not collection_owner_matches_user(record.owner_department, local_user):
            raise HTTPException(status_code=404, detail="Task not found")
        return ImportTaskResponse(**record.to_dict())

    raise HTTPException(status_code=404, detail="Task not found")


@router.get("/history")
async def get_import_history(
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "GET", "/api/import-collection/history")
    ),
):
    if not local_user:
        return {"tasks": []}

    # DB records (persisted)
    async with AsyncSessionLocal() as session:
        stmt = select(ImportCollectionTask).order_by(ImportCollectionTask.created_at.desc()).limit(50)
        if not user_can_view_all_collections(local_user):
            stmt = stmt.where(ImportCollectionTask.owner_department == user_department(local_user))
        result = await session.execute(stmt)
        db_tasks = [ImportTaskResponse(**t.to_dict()) for t in result.scalars().all()]

    # Active in-memory tasks (not yet saved to DB)
    with active_tasks_lock:
        mem_tasks = [
            ImportTaskResponse(**t)
            for t in active_tasks.values()
            if t["status"] not in ("completed", "error")
            and collection_owner_matches_user(t.get("owner_department"), local_user)
        ]

    # Merge: active first, then DB history
    db_task_ids = {t.task_id for t in db_tasks}
    combined = mem_tasks + [t for t in db_tasks if t.task_id not in {m.task_id for m in mem_tasks}]

    # Enrich with os_type — detect from ImportCollection result artifacts
    os_map = {}
    tasks_with_flow = [(t.client_id, t.flow_id) for t in combined if t.client_id and t.flow_id]
    if tasks_with_flow:
        try:
            stub, channel = _get_stub()
            for cid, fid in tasks_with_flow:
                key = f"{cid}:{fid}"
                # flow_id is Server.Utils.ImportCollection on 'server' — read its result for Artifacts
                rows = _run_vql(stub, f"SELECT Artifacts FROM source(client_id='server', flow_id='{fid}', artifact='Server.Utils.ImportCollection') LIMIT 1")
                if rows:
                    arts = rows[0].get("Artifacts", []) or []
                    arts_str = ' '.join(str(a) for a in arts).lower()
                    if 'windows' in arts_str:
                        os_map[key] = "windows"
                    elif 'linux' in arts_str:
                        os_map[key] = "linux"
                # Fallback: check KAPE flows on the client
                if key not in os_map:
                    for art_name, os_name in [("Windows.KapeFiles.Targets", "windows"), ("Linux.KapeFiles.Targets", "linux")]:
                        rows2 = _run_vql(stub, f"SELECT session_id FROM flows(client_id='{cid}') WHERE '{art_name}' IN request.artifacts AND total_collected_rows > 0 LIMIT 1")
                        if rows2:
                            os_map[key] = os_name
                            break
                # Fallback: check file paths
                if key not in os_map:
                    rows3 = _run_vql(stub, f"SELECT client_path FROM uploads(client_id='{cid}') WHERE client_path =~ '(\\\\\\\\|C:|/etc/|/var/)' LIMIT 3")
                    if rows3:
                        paths = ' '.join(r.get("client_path", "") for r in rows3)
                        if '\\' in paths or 'C:' in paths:
                            os_map[key] = "windows"
                        elif '/etc/' in paths or '/var/' in paths:
                            os_map[key] = "linux"
            channel.close()
        except Exception as e:
            logger.warning(f"OS detection error: {e}")

    tasks_out = []
    for t in combined:
        d = t.dict() if hasattr(t, 'dict') else t.__dict__.copy()
        key = f"{t.client_id}:{t.flow_id}" if t.client_id and t.flow_id else ""
        d["os_type"] = os_map.get(key, "") if key else ""
        tasks_out.append(d)

    return {"tasks": tasks_out}


@router.delete("/history/{task_id}")
async def delete_import_history(
    task_id: str,
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(
        auth.require_authorization("dfir", "DELETE", "/api/import-collection/history/*")
    ),
):
    """Delete an import history record."""
    async with AsyncSessionLocal() as session:
        result = await session.execute(
            select(ImportCollectionTask).where(ImportCollectionTask.task_id == task_id)
        )
        record = result.scalar_one_or_none()
        if not record:
            raise HTTPException(status_code=404, detail="Record not found")
        if not local_user:
            raise HTTPException(status_code=404, detail="Record not found")
        if record.owner_department != user_department(local_user):
            raise HTTPException(status_code=404, detail="Record not found")
        await session.delete(record)
        await session.commit()
    # Also remove from in-memory if present
    with active_tasks_lock:
        active_tasks.pop(task_id, None)
    return {"success": True, "message": "Record deleted"}
