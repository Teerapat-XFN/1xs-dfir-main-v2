# -*- coding: utf-8 -*-
"""
FastAPI endpoints for Memory Collection History
Provides recent memory acquisition flows from Velociraptor
"""
from fastapi import APIRouter, HTTPException, Query, Depends
from pydantic import BaseModel
from typing import List, Optional
import logging
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import time
import threading
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

from app.auth import auth
from app.config import settings
from app.database import get_db
from app.models.user import User
from app.utils.collection_ownership import (
    get_collection_owner_map,
    get_allowed_flow_ids,
    get_optional_local_user,
    get_pending_collection_owner,
    record_collection_owner,
)
from sqlalchemy.ext.asyncio import AsyncSession

# Global tracking for download preparation tasks
download_tasks = {}
download_tasks_lock = threading.Lock()

router = APIRouter(prefix="/api/memory-collection", tags=["Memory Collection"])

MEMORY_ARTIFACT_PATTERN = "Windows.Memory.Acquisition|Linux.Memory.AVML|Exchange.Linux.Memory.AVML"


class MemoryCollection(BaseModel):
    """Single memory collection record"""
    client_id: str
    hostname: Optional[str] = None
    artifact_name: str
    flow_id: str
    status: str  # FINISHED, RUNNING, ERROR, PENDING
    create_time: int  # Unix timestamp
    duration: Optional[int] = 0  # Duration in seconds
    total_bytes: Optional[int] = 0
    download_url: Optional[str] = None
    vfs_url: Optional[str] = None
    owner_username: Optional[str] = None
    owner_department: Optional[str] = None


class RecentCollectionsResponse(BaseModel):
    """Response containing recent collections"""
    success: bool
    collections: List[MemoryCollection]
    count: int


def get_velociraptor_config(config_path=None):
    """Load Velociraptor configuration"""
    config_path = config_path or settings.velociraptor_api_config_path
    return pyvelociraptor.LoadConfigFile(config_path)


def setup_grpc_channel(config):
    """Setup gRPC channel for Velociraptor"""
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 10 * 1024 * 1024),
    )

    return grpc.secure_channel(config["api_connection_string"], creds, options)


def get_base_url(config):
    """Get Velociraptor web UI base URL"""
    api_connection = config['api_connection_string']

    if ':' in api_connection:
        host = api_connection.split(':')[0]
        port = api_connection.split(':')[1]
    else:
        host = api_connection
        port = "8001"

    return "https://{}:{}".format(host, port)


async def apply_memory_ownership_scope(
    *,
    db: AsyncSession,
    collections: List[MemoryCollection],
    local_user: Optional[User],
    client_id: Optional[str] = None,
) -> List[MemoryCollection]:
    allowed_flow_ids = await get_allowed_flow_ids(
        db=db,
        collection_type="memory",
        user=local_user,
        client_id=client_id,
    )

    scoped_collections = []
    now = time.time()

    for collection in collections:
        if collection.flow_id in allowed_flow_ids:
            scoped_collections.append(collection)
            continue

        pending_owner = get_pending_collection_owner(
            collection_type="memory",
            client_id=collection.client_id,
            user=local_user,
        )
        if not pending_owner:
            continue

        started_at = pending_owner.get("started_at", now)
        create_time = collection.create_time or 0
        created_after_request_started = create_time >= int(started_at) - 120
        if not created_after_request_started:
            continue

        await record_collection_owner(
            db=db,
            collection_type="memory",
            client_id=collection.client_id,
            flow_id=collection.flow_id,
            user=local_user,
        )
        allowed_flow_ids.add(collection.flow_id)
        scoped_collections.append(collection)
        logger.info(
            "Adopted pending memory collection ownership: client=%s flow=%s user=%s",
            collection.client_id,
            collection.flow_id,
            getattr(local_user, "username", None),
        )

    owner_map = await get_collection_owner_map(
        db=db,
        collection_type="memory",
        flow_ids=[collection.flow_id for collection in scoped_collections],
    )
    for collection in scoped_collections:
        owner = owner_map.get(collection.flow_id)
        if owner:
            collection.owner_username = owner.get("owner_username")
            collection.owner_department = owner.get("owner_department")

    return scoped_collections


class StartMemoryRequest(BaseModel):
    client_id: str
    os_type: str = "windows"  # 'windows' or 'linux'


class StartMemoryResponse(BaseModel):
    success: bool
    flow_id: Optional[str] = None
    message: str
    error: Optional[str] = None


@router.post("/start", response_model=StartMemoryResponse)
async def start_memory_collection(
    request: StartMemoryRequest,
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/memory-collection/start"))):
    """
    Start memory acquisition on a client and return flow_id immediately.
    """
    try:
        from app.utils.collection_ownership import register_pending_collection_owner
        register_pending_collection_owner(
            collection_type="memory",
            client_id=request.client_id,
            user=local_user,
        )

        if request.os_type == "linux":
            artifact = "Exchange.Linux.Memory.AVML"
        else:
            artifact = "Windows.Memory.Acquisition"

        config = get_velociraptor_config()
        with setup_grpc_channel(config) as channel:
            stub = api_pb2_grpc.APIStub(channel)

            vql = f"""
            LET collection <= collect_client(
                client_id='{request.client_id}',
                urgent=true,
                artifacts='{artifact}',
                timeout=3600
            )
            SELECT collection.flow_id AS flow_id FROM scope()
            """

            vql_request = api_pb2.VQLCollectorArgs(
                max_wait=30,
                max_row=10,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            flow_id = None
            for response in stub.Query(vql_request):
                if response.Response:
                    rows = json.loads(response.Response)
                    if rows:
                        flow_id = rows[0].get('flow_id', '')
                        if flow_id:
                            break

        if not flow_id:
            return StartMemoryResponse(
                success=False,
                message="Failed to start memory collection",
                error="No flow_id returned from Velociraptor"
            )

        # Record ownership
        await record_collection_owner(
            db=db,
            collection_type="memory",
            client_id=request.client_id,
            flow_id=flow_id,
            user=local_user,
        )

        logger.info(f"Memory collection started: client={request.client_id} flow={flow_id} artifact={artifact}")

        return StartMemoryResponse(
            success=True,
            flow_id=flow_id,
            message=f"Memory collection started ({artifact})"
        )

    except Exception as e:
        logger.error(f"Error starting memory collection: {e}", exc_info=True)
        return StartMemoryResponse(
            success=False,
            message="Error starting memory collection",
            error=str(e)
        )


@router.get("/client/{client_id}", response_model=RecentCollectionsResponse)
async def get_client_collections(
    client_id: str,
    limit: int = Query(default=10, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/memory-collection/client/*"))):
    """
    Get all memory acquisition flows for a specific client

    Returns flows for Windows.Memory.Acquisition and Linux memory AVML artifacts

    Args:
        client_id: Client ID to get collections for
        limit: Maximum number of results (default: 10, max: 100)

    Returns:
        List of memory collection records with status and download links
    """
    try:
        config = get_velociraptor_config()
        base_url = get_base_url(config)

        logger.info(f"Querying memory collections for client: {client_id}")

        collections = []

        with setup_grpc_channel(config) as channel:
            stub = api_pb2_grpc.APIStub(channel)

            # Get hostname once (it's the same for all flows of this client)
            hostname = get_client_hostname(stub, client_id)
            logger.info(f"Resolved hostname for {client_id}: {hostname}")

            # Query flows for specific client
            vql = f"""
            SELECT
                client_id,
                session_id AS flow_id,
                state AS State,
                create_time,
                active_time,
                execution_duration,
                total_collected_rows,
                total_uploaded_bytes,
                total_expected_uploaded_bytes,
                request.artifacts AS artifacts
            FROM flows(client_id='{client_id}')
            WHERE artifacts =~ '{MEMORY_ARTIFACT_PATTERN}'
            ORDER BY create_time DESC
            LIMIT {limit}
            """

            request = api_pb2.VQLCollectorArgs(
                max_wait=10,
                max_row=limit,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            logger.info(f"Executing VQL query for client {client_id}")

            # Track seen flow IDs to avoid duplicates (Velociraptor sometimes returns duplicates)
            seen_flow_ids = set()

            for response in stub.Query(request):
                # Use ListFields() to access Response field
                for field, value in response.ListFields():
                    if field.name == "Response":
                        results = json.loads(value)
                        logger.info(f"Got {len(results)} results from Velociraptor for client {client_id}")

                        for flow_data in results:
                            flow_id = flow_data.get('flow_id', '')

                            # Skip duplicate flow IDs
                            if flow_id in seen_flow_ids:
                                continue
                            seen_flow_ids.add(flow_id)

                            state = flow_data.get('State', 'UNKNOWN')
                            if not state or state.strip() == "":
                                state = "RUNNING"
                            if state == "IN_PROGRESS":
                                state = "RUNNING"
                            artifacts = flow_data.get('artifacts', [])

                            # Get artifact name
                            artifact_name = artifacts[0] if artifacts else 'Unknown'

                            # Create time in microseconds -> convert to seconds
                            create_time_micros = flow_data.get('create_time', 0)
                            create_time_seconds = int(create_time_micros / 1_000_000) if create_time_micros else 0

                            # Duration in nanoseconds -> convert to seconds
                            duration_nanos = flow_data.get('execution_duration', 0)
                            duration_seconds = int(duration_nanos / 1_000_000_000) if duration_nanos else 0

                            # Total bytes
                            total_bytes = flow_data.get('total_uploaded_bytes', 0)

                            # Build VFS path
                            vfs_path = f"/clients/{client_id}/collections/{flow_id}"
                            vfs_url = f"{base_url}/app/index.html?#/vfs/{client_id}{vfs_path}"

                            # Download URL
                            download_url = None
                            if state == 'FINISHED':
                                download_url = f"{base_url}/api/v1/DownloadFlowResults?client_id={client_id}&flow_id={flow_id}"

                            collection = MemoryCollection(
                                client_id=client_id,
                                hostname=hostname,
                                artifact_name=artifact_name,
                                flow_id=flow_id,
                                status=state,
                                create_time=create_time_seconds,
                                duration=duration_seconds,
                                total_bytes=total_bytes,
                                download_url=download_url,
                                vfs_url=vfs_url
                            )

                            collections.append(collection)
                        break  # Found Response field, stop checking other fields

        collections = await apply_memory_ownership_scope(
            db=db,
            collections=collections,
            local_user=local_user,
            client_id=client_id,
        )

        logger.info(f"Returning {len(collections)} organization-scoped memory collections for client {client_id}")

        return RecentCollectionsResponse(
            success=True,
            collections=collections,
            count=len(collections)
        )

    except Exception as e:
        logger.error(f"Error fetching collections for client {client_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/recent", response_model=RecentCollectionsResponse)
async def get_recent_collections(
    hours: int = Query(default=24, ge=1, le=168),
    client_id: Optional[str] = Query(None, description="Filter by Client ID"),
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/memory-collection/recent"))):
    """
    Get recent memory acquisition flows from last N hours
    
    Returns flows for Windows.Memory.Acquisition and Linux memory AVML artifacts
    
    Args:
        hours: Number of hours to look back (default: 24, max: 168 = 1 week)
        client_id: Optional Client ID to filter by
        
    Returns:
        List of memory collection records with status and download links
    """
    try:
        config = get_velociraptor_config()
        base_url = get_base_url(config)

        # Calculate time threshold (N hours ago in microseconds)
        # Velociraptor uses microseconds since epoch
        now = datetime.utcnow()
        time_threshold = now - timedelta(hours=hours)
        threshold_micros = int(time_threshold.timestamp() * 1_000_000)

        logger.info(f"Querying memory collections from last {hours} hours")
        if client_id:
            logger.info(f"Filtering by client_id: {client_id}")

        logger.info(f"Threshold: {time_threshold} ({threshold_micros} micros)")

        collections = []

        with setup_grpc_channel(config) as channel:
            stub = api_pb2_grpc.APIStub(channel)
            
            vql = ""
            
            if client_id:
                # Optimized query for specific client
                vql = f"""
                SELECT
                    client_id,
                    session_id AS flow_id,
                    state AS State,
                    create_time,
                    active_time,
                    execution_duration,
                    total_collected_rows,
                    total_uploaded_bytes,
                    total_expected_uploaded_bytes,
                    request.artifacts AS artifacts
                FROM flows(client_id='{client_id}')
                WHERE create_time > {threshold_micros}
                  AND artifacts =~ '{MEMORY_ARTIFACT_PATTERN}'
                ORDER BY create_time DESC
                LIMIT 100
                """
            else:
                # Global query across all clients
                vql = f"""
                LET memory_flows = SELECT * FROM foreach(
                    row={{
                        SELECT client_id FROM clients() LIMIT 1000
                    }},
                    query={{
                        SELECT
                            client_id,
                            session_id AS flow_id,
                            state AS State,
                            create_time,
                            active_time,
                            execution_duration,
                            total_collected_rows,
                            total_uploaded_bytes,
                            total_expected_uploaded_bytes,
                            request.artifacts AS artifacts
                        FROM flows(client_id=client_id)
                        WHERE create_time > {threshold_micros}
                          AND artifacts =~ '{MEMORY_ARTIFACT_PATTERN}'
                    }}
                )

                SELECT * FROM memory_flows
                ORDER BY create_time DESC
                LIMIT 100
                """

            # Use the query to get memory flows
            request = api_pb2.VQLCollectorArgs(
                max_wait=10,
                max_row=100,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            logger.info("Executing VQL query for memory flows...")

            # Track seen flow IDs to avoid duplicates (Velociraptor sometimes returns duplicates)
            seen_flow_ids = set()

            for response in stub.Query(request):
                # Use ListFields() to access Response field
                for field, value in response.ListFields():
                    if field.name == "Response":
                        results = json.loads(value)
                        logger.info(f"Got {len(results)} results from Velociraptor")

                        for flow_data in results:
                            # Handle both cases where client_id might be in the root or implies from scope
                            row_client_id = flow_data.get('client_id') or client_id or ''
                            flow_id = flow_data.get('flow_id', '')

                            # Skip duplicate flow IDs
                            if flow_id in seen_flow_ids:
                                continue
                            seen_flow_ids.add(flow_id)
                            state = flow_data.get('State', 'UNKNOWN')
                            if not state or state.strip() == "":
                                state = "RUNNING"
                            if state == "IN_PROGRESS":
                                state = "RUNNING"
                            artifacts = flow_data.get('artifacts', [])

                            # Get artifact name
                            artifact_name = artifacts[0] if artifacts else 'Unknown'

                            # Create time in microseconds -> convert to seconds
                            create_time_micros = flow_data.get('create_time', 0)
                            create_time_seconds = int(create_time_micros / 1_000_000) if create_time_micros else 0

                            # Duration in nanoseconds -> convert to seconds
                            duration_nanos = flow_data.get('execution_duration', 0)
                            duration_seconds = int(duration_nanos / 1_000_000_000) if duration_nanos else 0

                            # Total bytes
                            total_bytes = flow_data.get('total_uploaded_bytes', 0)

                            # Get hostname from client_id
                            hostname = get_client_hostname(stub, row_client_id)

                            # Build VFS path for memory dump
                            vfs_path = f"/clients/{row_client_id}/collections/{flow_id}"
                            vfs_url = f"{base_url}/app/index.html?#/vfs/{row_client_id}{vfs_path}"

                            # Download URL (will be prepared when user clicks download)
                            download_url = None
                            if state == 'FINISHED':
                                download_url = f"{base_url}/api/v1/DownloadFlowResults?client_id={row_client_id}&flow_id={flow_id}"

                            collection = MemoryCollection(
                                client_id=row_client_id,
                                hostname=hostname,
                                artifact_name=artifact_name,
                                flow_id=flow_id,
                                status=state,
                                create_time=create_time_seconds,
                                duration=duration_seconds,
                                total_bytes=total_bytes,
                                download_url=download_url,
                                vfs_url=vfs_url
                            )

                            collections.append(collection)
                            # logger.info(f"Added collection: {hostname} - {artifact_name} - {state}")
                        break  # Found Response field, stop checking other fields

        collections = await apply_memory_ownership_scope(
            db=db,
            collections=collections,
            local_user=local_user,
            client_id=client_id,
        )

        logger.info(f"Returning {len(collections)} organization-scoped memory collections")

        return RecentCollectionsResponse(
            success=True,
            collections=collections,
            count=len(collections)
        )

    except Exception as e:
        logger.error(f"Error fetching recent collections: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


def get_client_hostname(stub, client_id: str) -> Optional[str]:
    """
    Get hostname for a client ID

    Args:
        stub: gRPC stub
        client_id: Client ID to lookup

    Returns:
        Hostname or None if not found
    """
    try:
        vql = f"""
        SELECT os_info.hostname AS hostname
        FROM clients(client_id='{client_id}')
        LIMIT 1
        """

        request = api_pb2.VQLCollectorArgs(
            max_wait=2,
            max_row=1,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        for response in stub.Query(request):
            if response.Response:
                results = json.loads(response.Response)
                if results and len(results) > 0:
                    return results[0].get('hostname', client_id)

        return client_id  # Fallback to client_id if hostname not found

    except Exception as e:
        logger.warning(f"Could not get hostname for {client_id}: {e}")
        return client_id


class PrepareDownloadRequest(BaseModel):
    """Request to prepare memory dump download"""
    client_id: str
    flow_id: str


class PrepareDownloadResponse(BaseModel):
    """Response from prepare download - now returns task_id for async tracking"""
    success: bool
    message: str
    task_id: Optional[str] = None
    error: Optional[str] = None


class PrepareDownloadStatusResponse(BaseModel):
    """Response model for checking prepare download status"""
    success: bool
    status: str  # "pending", "completed", "failed"
    message: str
    download_info: Optional[dict] = None
    error: Optional[str] = None


def _prepare_download_background(task_id: str, client_id: str, flow_id: str):
    """
    Background function to prepare download package.
    This runs in a separate thread to avoid blocking the API.
    """
    try:
        logger.info(f"[Task {task_id}] Starting background download preparation for flow {flow_id}")

        # Update status to pending
        with download_tasks_lock:
            download_tasks[task_id] = {
                "status": "pending",
                "result": None,
                "error": None,
                "client_id": client_id,
                "flow_id": flow_id
            }

        config_path = settings.velociraptor_api_config_path
        config = pyvelociraptor.LoadConfigFile(config_path)

        creds = grpc.ssl_channel_credentials(
            root_certificates=config["ca_certificate"].encode("utf8"),
            private_key=config["client_private_key"].encode("utf8"),
            certificate_chain=config["client_cert"].encode("utf8")
        )

        options = (
            ('grpc.ssl_target_name_override', "VelociraptorServer",),
            ('grpc.max_receive_message_length', 10 * 1024 * 1024),
        )

        channel = grpc.secure_channel(config["api_connection_string"], creds, options)
        stub = api_pb2_grpc.APIStub(channel)

        # VQL query to create flow download
        vql = f"""
        SELECT create_flow_download(
            client_id='{client_id}',
            flow_id='{flow_id}',
            wait=TRUE
        ) AS DownloadInfo
        FROM scope()
        """

        logger.info(f"[Task {task_id}] Executing VQL: {vql}")

        # Create VQL request
        vql_request = api_pb2.VQLCollectorArgs(
            max_wait=300,  # Allow up to 5 minutes for large downloads
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        download_info = None
        error_logs = []

        # Execute VQL query (this is the blocking part that now runs in background)
        for response in stub.Query(vql_request):
            # Check if response has Response field directly
            if response.Response:
                result = json.loads(response.Response)
                logger.info(f"[Task {task_id}] Download prepared successfully: {result}")
                download_info = result
                break

            # Otherwise iterate through fields
            for field, value in response.ListFields():
                if field.name == "Response":
                    result = json.loads(value)
                    logger.info(f"[Task {task_id}] Download prepared successfully: {result}")
                    download_info = result
                    break
                elif field.name == "log":
                    logger.info(f"[Task {task_id}] VQL Log: {value}")
                    error_logs.append(value)
                elif field.name == "error":
                    logger.error(f"[Task {task_id}] VQL Error: {value}")
                    error_logs.append(f"Error: {value}")

        channel.close()

        if download_info:
            # VQL returns a list, extract the first item if it's a list
            if isinstance(download_info, list) and len(download_info) > 0:
                download_info = download_info[0]

            # Update status to completed
            with download_tasks_lock:
                download_tasks[task_id] = {
                    "status": "completed",
                    "result": download_info,
                    "error": None,
                    "client_id": client_id,
                    "flow_id": flow_id
                }
            logger.info(f"[Task {task_id}] Download preparation completed successfully")
        else:
            error_message = "No download info returned from VQL query"
            if error_logs:
                error_message = f"{error_message}. Logs: {'; '.join(error_logs)}"

            # Update status to failed
            with download_tasks_lock:
                download_tasks[task_id] = {
                    "status": "failed",
                    "result": None,
                    "error": error_message,
                    "client_id": client_id,
                    "flow_id": flow_id
                }
            logger.error(f"[Task {task_id}] {error_message}")

    except Exception as e:
        logger.error(f"[Task {task_id}] Error preparing download: {e}", exc_info=True)
        with download_tasks_lock:
            download_tasks[task_id] = {
                "status": "failed",
                "result": None,
                "error": str(e),
                "client_id": client_id,
                "flow_id": flow_id
            }


@router.post("/prepare-download", response_model=PrepareDownloadResponse)
async def prepare_download(
    request: PrepareDownloadRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/memory-collection/prepare-download"))):
    """
    Start background task to prepare memory dump download package.
    Returns immediately with a task_id that can be used to check status.

    This endpoint starts a background thread to call create_flow_download() VQL function.
    The actual preparation happens asynchronously to avoid blocking other API calls.

    Args:
        request: PrepareDownloadRequest with client_id and flow_id

    Returns:
        PrepareDownloadResponse with task_id for status checking
    """
    try:
        # Generate unique task ID
        task_id = f"{request.client_id}_{request.flow_id}_{int(time.time())}"

        logger.info(f"Starting background download preparation task {task_id} for flow {request.flow_id}")

        # Start background thread
        thread = threading.Thread(
            target=_prepare_download_background,
            args=(task_id, request.client_id, request.flow_id),
            daemon=True
        )
        thread.start()

        return PrepareDownloadResponse(
            success=True,
            message="Download preparation started in background",
            task_id=task_id
        )

    except Exception as e:
        logger.error(f"Error starting download preparation: {e}", exc_info=True)
        return PrepareDownloadResponse(
            success=False,
            message="Error starting download preparation",
            error=str(e)
        )


@router.get("/prepare-download/status/{task_id}", response_model=PrepareDownloadStatusResponse)
async def get_prepare_download_status(
    task_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/memory-collection/prepare-download/status/*"))):
    """
    Check the status of a background download preparation task.

    Args:
        task_id: The task ID returned from /prepare-download endpoint

    Returns:
        PrepareDownloadStatusResponse with current status and result (if completed)
    """
    try:
        with download_tasks_lock:
            task_info = download_tasks.get(task_id)

        if not task_info:
            return PrepareDownloadStatusResponse(
                success=False,
                status="not_found",
                message=f"Task {task_id} not found",
                error="Task ID not found in tracking system"
            )

        status = task_info["status"]

        if status == "pending":
            return PrepareDownloadStatusResponse(
                success=True,
                status="pending",
                message="Download preparation is still in progress"
            )
        elif status == "completed":
            return PrepareDownloadStatusResponse(
                success=True,
                status="completed",
                message="Download preparation completed successfully",
                download_info=task_info["result"]
            )
        elif status == "failed":
            return PrepareDownloadStatusResponse(
                success=False,
                status="failed",
                message="Download preparation failed",
                error=task_info["error"]
            )
        else:
            return PrepareDownloadStatusResponse(
                success=False,
                status="unknown",
                message=f"Unknown status: {status}",
                error="Invalid task status"
            )

    except Exception as e:
        logger.error(f"Error checking task status: {e}", exc_info=True)
        return PrepareDownloadStatusResponse(
            success=False,
            status="error",
            message="Error checking task status",
            error=str(e)
        )


@router.get("/prepare-download/check-flow/{flow_id}", response_model=PrepareDownloadStatusResponse)
async def get_prepare_download_status_by_flow(
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/memory-collection/prepare-download/check-flow/*"))):
    """
    Check if there is an existing prepare download task for a specific flow_id.
    This allows the frontend to check if a download is already prepared or in progress
    without needing to know the task_id (e.g. after page refresh).

    Args:
        flow_id: The flow ID to check

    Returns:
        PrepareDownloadStatusResponse with status of the most recent task for this flow
    """
    try:
        with download_tasks_lock:
            # Find the most recent task for this flow_id
            matching_tasks = [
                (tid, info) for tid, info in download_tasks.items()
                if info.get("flow_id") == flow_id
            ]

        if not matching_tasks:
            return PrepareDownloadStatusResponse(
                success=False,
                status="not_found",
                message=f"No preparation task found for flow {flow_id}"
            )

        # Get the most recent task (by task_id which includes timestamp)
        task_id, task_info = max(matching_tasks, key=lambda x: x[0])
        status = task_info["status"]

        if status == "pending":
            return PrepareDownloadStatusResponse(
                success=True,
                status="pending",
                message="Download preparation is still in progress"
            )
        elif status == "completed":
            return PrepareDownloadStatusResponse(
                success=True,
                status="completed",
                message="Download preparation completed successfully",
                download_info=task_info["result"]
            )
        elif status == "failed":
            return PrepareDownloadStatusResponse(
                success=False,
                status="failed",
                message="Download preparation failed",
                error=task_info["error"]
            )
        else:
            return PrepareDownloadStatusResponse(
                success=False,
                status="unknown",
                message=f"Unknown status: {status}",
                error="Invalid task status"
            )

    except Exception as e:
        logger.error(f"Error checking flow status: {e}", exc_info=True)
        return PrepareDownloadStatusResponse(
            success=False,
            status="error",
            message="Error checking flow status",
            error=str(e)
        )


# Example: How to add to your main FastAPI app
"""
from fastapi import FastAPI
from app.api.velociraptor.memory_collection import router as memory_router

app = FastAPI()

# Include the memory collection router
app.include_router(memory_router)

# Now you have this endpoint:
# GET /api/memory-collection/recent?hours=24
"""


if __name__ == "__main__":
    import uvicorn
    from fastapi import FastAPI

    app = FastAPI(title="Memory Collection API")
    app.include_router(router)

    print("Starting test server...")
    print("API docs available at: http://localhost:8000/docs")
    print("\nEndpoint:")
    print("  GET /api/memory-collection/recent?hours=24")

    uvicorn.run(app, host="0.0.0.0", port=8000)
