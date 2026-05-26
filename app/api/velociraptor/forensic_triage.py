# -*- coding: utf-8 -*-
"""
FastAPI endpoints for Forensic Triage Collection History

Provides endpoints to query forensic triage collection history
similar to memory collection API
"""
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import List, Optional
import logging
import json
import time
from datetime import datetime, timedelta
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import threading

logger = logging.getLogger(__name__)

from app.auth import auth
from app.config import settings
from app.database import get_db
from app.models.user import User
from app.utils.collection_ownership import (
    get_allowed_flow_ids,
    get_collection_owner_map,
    get_optional_local_user,
    get_pending_collection_owner,
    record_collection_owner,
)
from sqlalchemy.ext.asyncio import AsyncSession

# Global tracking for download preparation tasks
download_tasks = {}
download_tasks_lock = threading.Lock()

# Create router
router = APIRouter(prefix="/api/forensic-triage-collection", tags=["Forensic Triage Collection"])


class ForensicTriageCollectionInfo(BaseModel):
    """Model for forensic triage collection information"""
    client_id: str
    hostname: Optional[str] = None
    flow_id: str
    artifact_name: str
    status: str
    create_time: int  # Unix timestamp in seconds
    duration: Optional[int] = None  # Duration in seconds
    total_bytes: Optional[int] = None
    owner_username: Optional[str] = None
    owner_department: Optional[str] = None


class CollectionHistoryResponse(BaseModel):
    """Response model for collection history"""
    success: bool
    collections: List[ForensicTriageCollectionInfo]
    count: int
    error: Optional[str] = None


def get_velociraptor_stub():
    """Create and return Velociraptor gRPC stub"""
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
    return stub, channel


async def apply_forensic_ownership_scope(
    *,
    db: AsyncSession,
    collections: List[ForensicTriageCollectionInfo],
    local_user: Optional[User],
    client_id: Optional[str] = None,
) -> List[ForensicTriageCollectionInfo]:
    allowed_flow_ids = await get_allowed_flow_ids(
        db=db,
        collection_type="forensic_triage",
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
            collection_type="forensic_triage",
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
            collection_type="forensic_triage",
            client_id=collection.client_id,
            flow_id=collection.flow_id,
            user=local_user,
        )
        allowed_flow_ids.add(collection.flow_id)
        scoped_collections.append(collection)
        logger.info(
            "Adopted pending forensic triage ownership: client=%s flow=%s user=%s",
            collection.client_id,
            collection.flow_id,
            getattr(local_user, "username", None),
        )

    owner_map = await get_collection_owner_map(
        db=db,
        collection_type="forensic_triage",
        flow_ids=[collection.flow_id for collection in scoped_collections],
    )
    for collection in scoped_collections:
        owner = owner_map.get(collection.flow_id)
        if owner:
            collection.owner_username = owner.get("owner_username")
            collection.owner_department = owner.get("owner_department")

    return scoped_collections


@router.get("/recent", response_model=CollectionHistoryResponse)
async def get_recent_collections(
    hours: int = 24,
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/forensic-triage-collection/recent"))):
    """
    Get recent forensic triage collections within specified hours

    Args:
        hours: Number of hours to look back (default: 24)

    Returns:
        CollectionHistoryResponse with list of collections
    """
    try:
        stub, channel = get_velociraptor_stub()

        # Calculate time threshold (N hours ago in microseconds)
        time_threshold = datetime.now() - timedelta(hours=hours)
        threshold_micros = int(time_threshold.timestamp() * 1_000_000)

        vql = f"""
        LET forensic_flows = SELECT * FROM foreach(
            row={{
                SELECT client_id, os_info.hostname AS hostname FROM clients() LIMIT 1000
            }},
            query={{
                SELECT
                    client_id,
                    hostname,
                    session_id AS flow_id,
                    state AS State,
                    create_time,
                    execution_duration,
                    request.artifacts AS artifacts,
                    total_uploaded_bytes
                FROM flows(client_id=client_id)
                WHERE create_time > {threshold_micros}
                  AND (artifacts =~ 'Windows.KapeFiles.Targets' OR artifacts =~ 'Exchange.Linux.Forensics.Targets')
            }}
        )

        SELECT * FROM forensic_flows
        ORDER BY create_time DESC
        LIMIT 100
        """

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        collections = []
        seen_flow_ids = set()

        for response in stub.Query(request):
            for field, value in response.ListFields():
                if field.name == "Response":
                    results = json.loads(value)
                    for flow_data in results:
                        flow_id = flow_data.get('flow_id', '')

                        # Skip duplicate flow IDs
                        if flow_id in seen_flow_ids:
                            continue
                        seen_flow_ids.add(flow_id)

                        # Extract data
                        client_id = flow_data.get('client_id', '')
                        hostname = flow_data.get('hostname', '')
                        artifacts = flow_data.get('artifacts', [])
                        artifact_name = artifacts[0] if artifacts else 'Unknown'

                        # Create time in microseconds -> convert to seconds
                        create_time_micros = flow_data.get('create_time', 0)
                        create_time_seconds = int(create_time_micros / 1_000_000) if create_time_micros else 0

                        # Duration in nanoseconds -> convert to seconds
                        duration_nanos = flow_data.get('execution_duration', 0)
                        duration_seconds = int(duration_nanos / 1_000_000_000) if duration_nanos else 0

                        # Extract and normalize status
                        status = flow_data.get('State', 'UNKNOWN')
                        if not status or status.strip() == "":
                             status = "RUNNING"
                        
                        # Normalize common Velociraptor states
                        if status == "IN_PROGRESS":
                            status = "RUNNING"

                        total_bytes = flow_data.get('total_uploaded_bytes', 0)

                        collection_info = ForensicTriageCollectionInfo(
                            client_id=client_id,
                            hostname=hostname,
                            flow_id=flow_id,
                            artifact_name=artifact_name,
                            status=status,
                            create_time=create_time_seconds,
                            duration=duration_seconds if duration_seconds > 0 else None,
                            total_bytes=total_bytes if total_bytes > 0 else None
                        )

                        collections.append(collection_info)

        channel.close()

        collections = await apply_forensic_ownership_scope(
            db=db,
            collections=collections,
            local_user=local_user,
        )

        logger.info(f"Found {len(collections)} organization-scoped forensic triage collections in last {hours} hours")

        return CollectionHistoryResponse(
            success=True,
            collections=collections,
            count=len(collections)
        )

    except Exception as e:
        logger.error(f"Error fetching recent forensic triage collections: {e}", exc_info=True)
        return CollectionHistoryResponse(
            success=False,
            collections=[],
            count=0,
            error=str(e)
        )


@router.get("/client/{client_id}", response_model=CollectionHistoryResponse)
async def get_client_collections(
    client_id: str,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/forensic-triage-collection/client/*"))):
    """
    Get forensic triage collection history for a specific client

    Args:
        client_id: Velociraptor client ID
        limit: Maximum number of collections to return (default: 50)

    Returns:
        CollectionHistoryResponse with list of collections
    """
    try:
        stub, channel = get_velociraptor_stub()

        # Calculate time threshold (24 hours ago in microseconds)
        time_threshold = datetime.now() - timedelta(hours=24)
        threshold_micros = int(time_threshold.timestamp() * 1_000_000)

        # First get hostname for this client
        hostname_vql = f"""
        SELECT os_info.hostname AS hostname
        FROM clients(client_id='{client_id}')
        LIMIT 1
        """

        hostname_request = api_pb2.VQLCollectorArgs(
            max_wait=5,
            max_row=1,
            Query=[api_pb2.VQLRequest(VQL=hostname_vql)]
        )

        hostname = None
        for response in stub.Query(hostname_request):
            if response.Response:
                results = json.loads(response.Response)
                if results and len(results) > 0:
                    hostname = results[0].get('hostname', '')
                break

        vql = f"""
        SELECT
            client_id,
            session_id AS flow_id,
            state AS State,
            create_time,
            execution_duration,
            request.artifacts AS artifacts,
            total_uploaded_bytes
        FROM flows(client_id='{client_id}')
        WHERE artifacts =~ 'Windows.KapeFiles.Targets|Exchange.Linux.Forensics.Targets'
          AND create_time > {threshold_micros}
        ORDER BY create_time DESC
        LIMIT {limit}
        """

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=limit,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        collections = []
        seen_flow_ids = set()

        for response in stub.Query(request):
            for field, value in response.ListFields():
                if field.name == "Response":
                    results = json.loads(value)
                    for flow_data in results:
                        flow_id = flow_data.get('flow_id', '')

                        # Skip duplicate flow IDs
                        if flow_id in seen_flow_ids:
                            continue
                        seen_flow_ids.add(flow_id)

                        # Extract data
                        artifacts = flow_data.get('artifacts', [])
                        artifact_name = artifacts[0] if artifacts else 'Unknown'

                        # Create time in microseconds -> convert to seconds
                        create_time_micros = flow_data.get('create_time', 0)
                        create_time_seconds = int(create_time_micros / 1_000_000) if create_time_micros else 0

                        # Duration in nanoseconds -> convert to seconds
                        duration_nanos = flow_data.get('execution_duration', 0)
                        duration_seconds = int(duration_nanos / 1_000_000_000) if duration_nanos else 0

                        status = flow_data.get('State', 'UNKNOWN')
                        total_bytes = flow_data.get('total_uploaded_bytes', 0)

                        collection_info = ForensicTriageCollectionInfo(
                            client_id=client_id,
                            hostname=hostname,
                            flow_id=flow_id,
                            artifact_name=artifact_name,
                            status=status,
                            create_time=create_time_seconds,
                            duration=duration_seconds if duration_seconds > 0 else None,
                            total_bytes=total_bytes if total_bytes > 0 else None
                        )

                        collections.append(collection_info)

        channel.close()

        collections = await apply_forensic_ownership_scope(
            db=db,
            collections=collections,
            local_user=local_user,
            client_id=client_id,
        )

        logger.info(f"Found {len(collections)} organization-scoped forensic triage collections for client {client_id}")

        return CollectionHistoryResponse(
            success=True,
            collections=collections,
            count=len(collections)
        )

    except Exception as e:
        logger.error(f"Error fetching client forensic triage collections: {e}", exc_info=True)
        return CollectionHistoryResponse(
            success=False,
            collections=[],
            count=0,
            error=str(e)
        )


class PrepareDownloadRequest(BaseModel):
    """Request model for prepare download"""
    client_id: str
    flow_id: str


class PrepareDownloadResponse(BaseModel):
    """Response model for prepare download - now returns task_id for async tracking"""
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

        stub, channel = get_velociraptor_stub()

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
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/forensic-triage-collection/prepare-download"))):
    """
    Start background task to prepare forensic triage download package.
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
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/forensic-triage-collection/prepare-download/status/*"))):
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
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/forensic-triage-collection/prepare-download/check-flow/*"))):
    """
    Check if there is an existing prepare download task for a specific flow_id.
    This allows the frontend to check if a download is already prepared or in progress
    without needing to know the task_id (e.g. after page refresh).

    Args:
        flow_id: The Velociraptor flow ID

    Returns:
        PrepareDownloadStatusResponse with status of the most recent task for this flow
    """
    try:
        found_task = None
        found_task_id = None

        # Search in the tasks dictionary from newest to oldest
        # We can't easily sort the dict, so we'll iterate and find the best match
        
        with download_tasks_lock:
            # Iterate through all tasks
            for task_id, task_info in download_tasks.items():
                if task_info.get("flow_id") == flow_id:
                    # Found a matching task. 
                    # If we found multiple, we'd ideally want the most recent one.
                    # Since task_id contains timestamp, we could sort by that, 
                    # but for now returning any match that is active (pending) is priority.
                    
                    if found_task is None:
                        found_task = task_info
                        found_task_id = task_id
                    else:
                        # If we already have a found task, update it if this one is seemingly "better"
                        # e.g. prefer pending or completed over failed
                        if task_info["status"] in ["pending", "completed"] and found_task["status"] == "failed":
                            found_task = task_info
                            found_task_id = task_id
                        # If both are valid, maybe rely on timestamp in task_id if implemented, 
                        # but simple iteration is effectively random/insertion order dependent in Py3.7+
        
        if not found_task:
            return PrepareDownloadStatusResponse(
                success=False,
                status="not_found",
                message=f"No prepare download task found for flow {flow_id}"
            )

        # Return status of the found task
        status = found_task["status"]
        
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
                download_info=found_task["result"]
            )
        elif status == "failed":
            return PrepareDownloadStatusResponse(
                success=False,
                status="failed",
                message="Download preparation failed",
                error=found_task["error"]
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
