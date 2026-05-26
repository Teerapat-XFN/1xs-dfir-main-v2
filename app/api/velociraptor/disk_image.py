# -*- coding: utf-8 -*-
"""
FastAPI endpoints for Full Disk Image operations

Provides endpoints to enumerate disks, check space, start disk imaging,
and track imaging operations via Velociraptor VQL.
"""
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import logging
import json
import time
from datetime import datetime, timedelta
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import threading
import re

logger = logging.getLogger(__name__)

from app.auth import auth
from app.config import settings
from app.database import get_db
from app.models.user import User
from app.utils.collection_ownership import (
    collection_owner_matches_user,
    get_allowed_flow_ids,
    get_collection_owner_map,
    get_optional_local_user,
    get_pending_collection_owner,
    record_collection_owner,
    register_pending_collection_owner,
    unregister_pending_collection_owner,
    user_department,
)
from sqlalchemy.ext.asyncio import AsyncSession

# Global tracking for imaging tasks
imaging_tasks = {}
imaging_tasks_lock = threading.Lock()

# Create router
router = APIRouter(prefix="/api/disk-image", tags=["Full Disk Image"])


# ── Pydantic Models ──────────────────────────────────────────────────────────

class ListDisksRequest(BaseModel):
    client_id: str
    os_type: str  # 'windows' or 'linux'


class DiskInfo(BaseModel):
    device_id: str
    size: Optional[int] = None
    model: Optional[str] = None
    interface_type: Optional[str] = None
    partitions: Optional[int] = None


class VolumeInfo(BaseModel):
    mount_point: str          # "C:" or "/"
    total_size: Optional[int] = None
    free_space: Optional[int] = None
    filesystem: Optional[str] = None
    volume_name: Optional[str] = None


class ListDisksResponse(BaseModel):
    success: bool
    disks: List[DiskInfo] = []
    volumes: List[VolumeInfo] = []
    error: Optional[str] = None


class CheckSpaceRequest(BaseModel):
    client_id: str
    os_type: str  # 'windows' or 'linux'
    output_path: str  # path on client where image will be saved
    disk_device_id: str  # source disk device ID


class SpaceCheckResult(BaseModel):
    available_bytes: int = 0
    required_bytes: int = 0
    sufficient: bool = False
    available_human: str = ""
    required_human: str = ""


class CheckSpaceResponse(BaseModel):
    success: bool
    space_info: Optional[SpaceCheckResult] = None
    error: Optional[str] = None


class StartImagingRequest(BaseModel):
    client_id: str
    os_type: str  # 'windows' or 'linux'
    disk_device_id: str  # source disk to image
    output_path: str  # full output path on client (e.g. D:\images\disk.img)
    block_size: str = "4M"  # dd block size (default 4M)


class StartImagingResponse(BaseModel):
    success: bool
    message: str
    flow_id: Optional[str] = None
    task_id: Optional[str] = None
    error: Optional[str] = None


class ImagingStatusResponse(BaseModel):
    success: bool
    status: str  # "pending", "running", "completed", "failed", "not_found"
    message: str
    flow_state: Optional[str] = None
    total_bytes: Optional[int] = None
    duration: Optional[int] = None
    error: Optional[str] = None
    sha256_hash: Optional[str] = None
    compressed_path: Optional[str] = None
    imaging_tool: Optional[str] = None
    phase: Optional[str] = None  # downloading_tool/detecting_tool/imaging/hashing/compressing/completed


class ImagingHistoryItem(BaseModel):
    client_id: str
    hostname: Optional[str] = None
    flow_id: str
    status: str
    create_time: int
    duration: Optional[int] = None
    total_bytes: Optional[int] = None
    disk_device: Optional[str] = None
    output_path: Optional[str] = None
    sha256_hash: Optional[str] = None
    imaging_tool: Optional[str] = None
    owner_username: Optional[str] = None
    owner_department: Optional[str] = None


class ImagingHistoryResponse(BaseModel):
    success: bool
    operations: List[ImagingHistoryItem] = []
    count: int = 0
    error: Optional[str] = None


DISK_IMAGE_COLLECTION_TYPE = "disk_image"


def _task_visible_to_user(task_info: dict, local_user: Optional[User]) -> bool:
    return collection_owner_matches_user(task_info.get("owner_department"), local_user)


async def apply_disk_image_ownership_scope(
    *,
    db: AsyncSession,
    operations: List[ImagingHistoryItem],
    local_user: Optional[User],
    client_id: Optional[str] = None,
) -> List[ImagingHistoryItem]:
    """Filter imaging operations by organization ownership (DB-backed)."""
    allowed_flow_ids = await get_allowed_flow_ids(
        db=db,
        collection_type=DISK_IMAGE_COLLECTION_TYPE,
        user=local_user,
        client_id=client_id,
    )

    scoped = []
    now = time.time()

    for op in operations:
        if op.flow_id in allowed_flow_ids:
            scoped.append(op)
            continue

        # Check pending ownership (for newly started imaging not yet persisted)
        pending_owner = get_pending_collection_owner(
            collection_type=DISK_IMAGE_COLLECTION_TYPE,
            client_id=op.client_id,
            user=local_user,
        )
        if not pending_owner:
            continue

        started_at = pending_owner.get("started_at", now)
        create_time = op.create_time or 0
        created_after_request_started = create_time >= int(started_at) - 120
        if not created_after_request_started:
            continue

        await record_collection_owner(
            db=db,
            collection_type=DISK_IMAGE_COLLECTION_TYPE,
            client_id=op.client_id,
            flow_id=op.flow_id,
            user=local_user,
        )
        allowed_flow_ids.add(op.flow_id)
        scoped.append(op)
        logger.info(
            "Adopted pending disk_image ownership: client=%s flow=%s user=%s",
            op.client_id,
            op.flow_id,
            getattr(local_user, "username", None),
        )

    owner_map = await get_collection_owner_map(
        db=db,
        collection_type=DISK_IMAGE_COLLECTION_TYPE,
        flow_ids=[op.flow_id for op in scoped],
    )
    for op in scoped:
        owner = owner_map.get(op.flow_id)
        if owner:
            op.owner_username = owner.get("owner_username")
            op.owner_department = owner.get("owner_department")

    return scoped


# ── Helper Functions ─────────────────────────────────────────────────────────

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


def _get_shell_artifact(os_type: str) -> str:
    """Return the correct Velociraptor shell artifact name for the given OS."""
    if os_type == 'windows':
        return 'Windows.System.PowerShell'
    return 'Linux.Sys.BashShell'


def _escape_for_vql(command: str) -> str:
    """Escape a command string for embedding in VQL single-quoted strings.
    VQL interprets backslashes as escape characters, so we must double them.
    Single quotes must also be doubled to avoid breaking VQL string delimiters.
    """
    return command.replace('\\', '\\\\').replace(chr(39), chr(39)+chr(39))


def _format_bytes(num_bytes):
    """Format bytes into human-readable string"""
    if num_bytes is None or num_bytes == 0:
        return "0 B"
    for unit in ['B', 'KB', 'MB', 'GB', 'TB']:
        if abs(num_bytes) < 1024.0:
            return f"{num_bytes:.1f} {unit}"
        num_bytes /= 1024.0
    return f"{num_bytes:.1f} PB"


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.post("/list-disks", response_model=ListDisksResponse)
async def list_disks(
    request: ListDisksRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/disk-image/list-disks"))):
    """
    Enumerate physical disks on the target client via VQL.

    Args:
        request: ListDisksRequest with client_id and os_type

    Returns:
        ListDisksResponse with list of available disks
    """
    try:
        stub, channel = get_velociraptor_stub()

        if request.os_type == 'windows':
            command = (
                '$disks = @(Get-WmiObject Win32_DiskDrive | Select-Object DeviceID, Size, Model, InterfaceType, Partitions); '
                '$volumes = @(Get-WmiObject Win32_LogicalDisk -Filter "DriveType=3" | Select-Object DeviceID, Size, FreeSpace, FileSystem, VolumeName); '
                '@{ Disks = $disks; Volumes = $volumes } | ConvertTo-Json -Depth 3'
            )
        else:
            command = (
                'echo "DISKINFO_START"; '
                'lsblk -b -d -n -o NAME,SIZE,TYPE,MODEL --json 2>/dev/null || lsblk -b -d -n -o NAME,SIZE,TYPE,MODEL; '
                'echo "DISKINFO_END"; '
                'echo "VOLINFO_START"; '
                'df -B1 --output=source,size,avail,fstype,target -x tmpfs -x devtmpfs -x squashfs 2>/dev/null | tail -n +2; '
                'echo "VOLINFO_END"'
            )

        artifact = _get_shell_artifact(request.os_type)
        escaped_cmd = _escape_for_vql(command)
        vql = f"""
        LET collection <= collect_client(
            client_id='{request.client_id}',
            urgent=true,
            artifacts='{artifact}',
            env=dict(`Command`='{escaped_cmd}'),
            timeout=30
        )
        SELECT collection.flow_id AS flow_id FROM scope()
        """

        request_vql = api_pb2.VQLCollectorArgs(
            max_wait=40,
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        logger.info(f"[list_disks] Sending VQL to collect_client")
        flow_id = None
        for response in stub.Query(request_vql):
            resp_str = response.Response or ''
            log_str = ''
            try:
                log_str = response.log or ''
            except Exception:
                pass
            if log_str:
                logger.info(f"[list_disks] gRPC log: {log_str[:300]}")
            if resp_str:
                rows = json.loads(resp_str)
                logger.info(f"[list_disks] collect_client FULL response: {json.dumps(rows, default=str)[:2000]}")
                if rows:
                    row = rows[0]
                    flow_id = row.get('flow_id') or row.get('session_id') or row.get('request_id') or ''
                    # Also check inside 'collection' object
                    if not flow_id and row.get('collection'):
                        coll = row['collection']
                        if isinstance(coll, dict):
                            flow_id = coll.get('flow_id') or coll.get('session_id') or coll.get('request_id') or ''
                    if flow_id:
                        break

        if not flow_id:
            channel.close()
            logger.warning(f"[list_disks] No flow_id returned for client {request.client_id}")
            return ListDisksResponse(
                success=False,
                error="Failed to schedule disk enumeration on client"
            )

        logger.info(f"[list_disks] Got flow_id={flow_id}, waiting for completion...")

        # Wait for the flow to complete, polling status
        import asyncio
        flow_completed = False
        for attempt in range(10):  # max 10 seconds
            await asyncio.sleep(1)
            status_vql = f"""
            SELECT state FROM flows(client_id='{request.client_id}', flow_id='{flow_id}')
            """
            status_req = api_pb2.VQLCollectorArgs(
                max_wait=3, max_row=1,
                Query=[api_pb2.VQLRequest(VQL=status_vql)]
            )
            for resp in stub.Query(status_req):
                if resp.Response:
                    status_rows = json.loads(resp.Response)
                    logger.info(f"[list_disks] Flow status attempt {attempt+1}: {status_rows}")
                    if status_rows and status_rows[0].get('state') == 'FINISHED':
                        flow_completed = True
                break
            if flow_completed:
                break

        if not flow_completed:
            logger.warning(f"[list_disks] Flow {flow_id} did not complete in 10s")

        # Get the results from the flow
        result_vql = f"""
        SELECT * FROM source(
            client_id='{request.client_id}',
            flow_id='{flow_id}',
            artifact='{artifact}'
        )
        """

        result_request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=result_vql)]
        )

        disks = []
        volumes = []
        for response in stub.Query(result_request):
            if response.Response:
                results = json.loads(response.Response)
                logger.info(f"[list_disks] source results: {results}")
                for row in results:
                    stdout = row.get('Stdout', '')
                    if stdout:
                        logger.info(f"[list_disks] Stdout from client: {stdout[:500]}")
                        try:
                            if request.os_type == 'windows':
                                data = json.loads(stdout)
                                # Parse disks
                                disk_list = data.get('Disks', [])
                                if isinstance(disk_list, dict):
                                    disk_list = [disk_list]
                                for d in disk_list:
                                    disks.append(DiskInfo(
                                        device_id=d.get('DeviceID', ''),
                                        size=int(d.get('Size', 0)) if d.get('Size') else None,
                                        model=d.get('Model', ''),
                                        interface_type=d.get('InterfaceType', ''),
                                        partitions=int(d.get('Partitions', 0)) if d.get('Partitions') else None
                                    ))
                                # Parse volumes
                                vol_list = data.get('Volumes', [])
                                if isinstance(vol_list, dict):
                                    vol_list = [vol_list]
                                for v in vol_list:
                                    volumes.append(VolumeInfo(
                                        mount_point=v.get('DeviceID', ''),
                                        total_size=int(v.get('Size', 0)) if v.get('Size') else None,
                                        free_space=int(v.get('FreeSpace', 0)) if v.get('FreeSpace') else None,
                                        filesystem=v.get('FileSystem', ''),
                                        volume_name=v.get('VolumeName', '')
                                    ))
                            else:
                                # Linux: split by markers
                                disk_section = ''
                                vol_section = ''
                                if 'DISKINFO_START' in stdout and 'DISKINFO_END' in stdout:
                                    disk_section = stdout.split('DISKINFO_START')[1].split('DISKINFO_END')[0].strip()
                                if 'VOLINFO_START' in stdout and 'VOLINFO_END' in stdout:
                                    vol_section = stdout.split('VOLINFO_START')[1].split('VOLINFO_END')[0].strip()

                                # Parse disk section
                                if disk_section:
                                    try:
                                        lsblk_data = json.loads(disk_section)
                                        block_devices = lsblk_data.get('blockdevices', [])
                                        for d in block_devices:
                                            if d.get('type') == 'disk':
                                                disks.append(DiskInfo(
                                                    device_id=f"/dev/{d.get('name', '')}",
                                                    size=int(d.get('size', 0)) if d.get('size') else None,
                                                    model=d.get('model', '').strip() if d.get('model') else '',
                                                ))
                                    except json.JSONDecodeError:
                                        for line in disk_section.strip().split('\n'):
                                            parts = line.split()
                                            if len(parts) >= 3 and parts[2] == 'disk':
                                                disks.append(DiskInfo(
                                                    device_id=f"/dev/{parts[0]}",
                                                    size=int(parts[1]) if parts[1].isdigit() else None,
                                                    model=parts[3] if len(parts) > 3 else '',
                                                ))

                                # Parse volume section (df output)
                                if vol_section:
                                    for line in vol_section.strip().split('\n'):
                                        parts = line.split()
                                        if len(parts) >= 5:
                                            volumes.append(VolumeInfo(
                                                mount_point=parts[4],
                                                total_size=int(parts[1]) if parts[1].isdigit() else None,
                                                free_space=int(parts[2]) if parts[2].isdigit() else None,
                                                filesystem=parts[3] if len(parts) > 3 else '',
                                            ))
                        except json.JSONDecodeError:
                            # Fallback: try legacy parsing for disks only
                            for line in stdout.strip().split('\n'):
                                parts = line.split()
                                if len(parts) >= 3 and parts[2] == 'disk':
                                    disks.append(DiskInfo(
                                        device_id=f"/dev/{parts[0]}",
                                        size=int(parts[1]) if parts[1].isdigit() else None,
                                        model=parts[3] if len(parts) > 3 else '',
                                    ))

        channel.close()

        return ListDisksResponse(
            success=True,
            disks=disks,
            volumes=volumes
        )

    except Exception as e:
        logger.error(f"Error listing disks: {e}", exc_info=True)
        return ListDisksResponse(
            success=False,
            error=str(e)
        )


@router.post("/check-space", response_model=CheckSpaceResponse)
async def check_space(
    request: CheckSpaceRequest,
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/disk-image/check-space"))):
    """
    Check available disk space at target output path on the client.

    Args:
        request: CheckSpaceRequest with client_id, os_type, output_path, disk_device_id

    Returns:
        CheckSpaceResponse with space availability info
    """
    try:
        # Validate output path format and auto-append default filename if needed
        DEFAULT_FILENAME = 'disk_image.img'
        path = request.output_path.strip()
        if request.os_type == 'windows':
            if len(path) < 3 or path[1] != ':' or path[2] != '\\':
                return CheckSpaceResponse(
                    success=False,
                    error="Invalid output path format. Windows path must start with a drive letter (e.g. D:\\forensic_images\\disk_image.img)"
                )
            # Check if last part has a file extension, otherwise treat as directory
            last_sep = path.rfind('\\')
            last_part = path[last_sep + 1:] if last_sep >= 0 else ''
            if not last_part or '.' not in last_part:
                sep = '' if path.endswith('\\') else '\\'
                path = path + sep + DEFAULT_FILENAME
        else:
            if not path.startswith('/'):
                return CheckSpaceResponse(
                    success=False,
                    error="Invalid output path format. Linux path must start with / (e.g. /tmp/forensic_images/disk_image.img)"
                )
            # Check if last part has a file extension, otherwise treat as directory
            last_sep = path.rfind('/')
            last_part = path[last_sep + 1:] if last_sep >= 0 else ''
            if not last_part or '.' not in last_part:
                sep = '' if path.endswith('/') else '/'
                path = path + sep + DEFAULT_FILENAME

        stub, channel = get_velociraptor_stub()

        # Get source disk size and available space at output path
        # NOTE: Commands must NOT contain single quotes - they break VQL string delimiters
        if request.os_type == 'windows':
            # Extract drive letter from output path (e.g., "D:\images\disk.img" -> "D:")
            drive_letter = path[:2]

            # Extract PHYSICALDRIVEn from \\.\PHYSICALDRIVE0 to avoid backslash escaping issues
            phys_match = re.search(r'(PHYSICALDRIVE\d+)', request.disk_device_id, re.IGNORECASE)
            phys_drive = phys_match.group(1) if phys_match else 'PHYSICALDRIVE0'

            command = (
                '$ds = 0; $fs = 0; '
                '$disk = Get-WmiObject Win32_DiskDrive | Where-Object { $_.DeviceID -like "*' + phys_drive + '*" } | Select-Object -First 1; '
                'if ($disk) { $ds = $disk.Size }; '
                '$drive = Get-WmiObject Win32_LogicalDisk | Where-Object { $_.DeviceID -eq "' + drive_letter + '" } | Select-Object -First 1; '
                'if ($drive) { $fs = $drive.FreeSpace }; '
                '@{ DiskSize = $ds; FreeSpace = $fs } | ConvertTo-Json'
            )
        else:
            # Linux: use simple key:value output, no single quotes (breaks VQL)
            # Walk up the path to find an existing parent directory for df
            # e.g. /forensic_images/disk_image.img -> try /forensic_images, then /
            output_dir = '/'.join(path.split('/')[:-1]) or '/'

            command = (
                f"DISK_SIZE=$(blockdev --getsize64 {request.disk_device_id} 2>/dev/null || echo 0); "
                f"CHECK_DIR=\"{output_dir}\"; "
                f"while [ ! -d \"$CHECK_DIR\" ] && [ \"$CHECK_DIR\" != \"/\" ]; do CHECK_DIR=$(dirname \"$CHECK_DIR\"); done; "
                f"FREE_SPACE=$(df -B1 \"$CHECK_DIR\" 2>/dev/null | tail -1 | tr -s \" \" | cut -d\" \" -f4); "
                f"echo DISK_SIZE:$DISK_SIZE; "
                f"echo FREE_SPACE:$FREE_SPACE"
            )

        artifact = _get_shell_artifact(request.os_type)
        logger.info(f"[check_space] Command: {command[:200]}")
        escaped_cmd = _escape_for_vql(command)
        vql = f"""
        LET collection <= collect_client(
            client_id='{request.client_id}',
            urgent=true,
            artifacts='{artifact}',
            env=dict(`Command`='{escaped_cmd}'),
            timeout=30
        )
        SELECT collection.flow_id AS flow_id FROM scope()
        """
        logger.info(f"[check_space] VQL: {vql[:300]}")

        request_vql = api_pb2.VQLCollectorArgs(
            max_wait=40,
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        flow_id = None
        for response in stub.Query(request_vql):
            if response.Response:
                rows = json.loads(response.Response)
                logger.info(f"[check_space] collect_client response: {rows}")
                if rows:
                    flow_id = rows[0].get('flow_id', '')
                    if flow_id:
                        break

        if not flow_id:
            channel.close()
            return CheckSpaceResponse(
                success=False,
                error="Failed to schedule space check on client"
            )

        # Wait for the flow to complete (poll like list_disks)
        import asyncio
        logger.info(f"[check_space] Got flow_id={flow_id}, waiting for completion...")
        flow_completed = False
        for attempt in range(10):
            await asyncio.sleep(1)
            status_vql = f"""
            SELECT state FROM flows(client_id='{request.client_id}', flow_id='{flow_id}')
            """
            status_req = api_pb2.VQLCollectorArgs(
                max_wait=3, max_row=1,
                Query=[api_pb2.VQLRequest(VQL=status_vql)]
            )
            for resp in stub.Query(status_req):
                if resp.Response:
                    status_rows = json.loads(resp.Response)
                    logger.info(f"[check_space] Flow status attempt {attempt+1}: {status_rows}")
                    if status_rows and status_rows[0].get('state') == 'FINISHED':
                        flow_completed = True
                break
            if flow_completed:
                break

        if not flow_completed:
            logger.warning(f"[check_space] Flow {flow_id} did not complete in 10s")

        # Get the results
        result_vql = f"""
        SELECT * FROM source(
            client_id='{request.client_id}',
            flow_id='{flow_id}',
            artifact='{artifact}'
        )
        """
        logger.info(f"[check_space] Querying source with artifact={artifact}")

        result_request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=result_vql)]
        )

        space_info = None
        for response in stub.Query(result_request):
            if response.Response:
                results = json.loads(response.Response)
                logger.info(f"[check_space] source results: {json.dumps(results, default=str)[:500]}")
                for row in results:
                    stdout = row.get('Stdout', '')
                    if stdout:
                        try:
                            disk_size = 0
                            free_space = 0

                            # Try JSON first (Windows ConvertTo-Json output)
                            try:
                                data = json.loads(stdout.strip())
                                ds_val = data.get('DiskSize') or data.get('disk_size')
                                fs_val = data.get('FreeSpace') or data.get('free_space')
                                disk_size = int(ds_val) if ds_val is not None else 0
                                free_space = int(fs_val) if fs_val is not None else 0
                            except json.JSONDecodeError:
                                # Parse Linux key:value format (DISK_SIZE:123\nFREE_SPACE:456)
                                for line in stdout.strip().split('\n'):
                                    line = line.strip()
                                    if line.startswith('DISK_SIZE:'):
                                        val = line.split(':', 1)[1].strip()
                                        disk_size = int(val) if val else 0
                                    elif line.startswith('FREE_SPACE:'):
                                        val = line.split(':', 1)[1].strip()
                                        free_space = int(val) if val else 0

                            if disk_size > 0 or free_space > 0:
                                space_info = SpaceCheckResult(
                                    available_bytes=free_space,
                                    required_bytes=disk_size,
                                    sufficient=free_space >= disk_size,
                                    available_human=_format_bytes(free_space),
                                    required_human=_format_bytes(disk_size)
                                )
                        except (ValueError, IndexError) as e:
                            logger.warning(f"Failed to parse space check output: {stdout}, error: {e}")

        channel.close()

        if space_info:
            if space_info.available_bytes == 0 and space_info.required_bytes > 0:
                # Disk found but output location not found
                if request.os_type == 'windows':
                    location = path[:2] if len(path) >= 2 and path[1] == ':' else path
                    warn_msg = f"Warning: Output drive {location} not found on client. Available space shows 0."
                else:
                    output_dir = '/'.join(path.split('/')[:-1]) or '/'
                    warn_msg = f"Warning: Could not determine free space for path {output_dir} on client. Available space shows 0."
                return CheckSpaceResponse(
                    success=True,
                    space_info=space_info,
                    error=warn_msg
                )
            return CheckSpaceResponse(
                success=True,
                space_info=space_info
            )
        else:
            return CheckSpaceResponse(
                success=False,
                error="Could not retrieve space information from client"
            )

    except Exception as e:
        logger.error(f"Error checking space: {e}", exc_info=True)
        return CheckSpaceResponse(
            success=False,
            error=str(e)
        )


def _build_windows_imaging_script(disk_device_id: str, output_path: str) -> str:
    """Build the PowerShell script for forensic disk imaging on Windows.
    IMPORTANT: No single quotes allowed - they break VQL string delimiters.
    Use double quotes for PowerShell strings throughout.
    Downloads dd.exe from chrysocome.net (zip), extracts, then uses it.
    """
    return (
        f"$ddZipUrl = \"http://www.chrysocome.net/downloads/85d5d3fea1085f866d4e30a70249baa2/dd-0.6beta3.zip\"; "
        f"$ddZipPath = \"$env:TEMP\\dd-0.6beta3.zip\"; "
        f"$ddDir = \"$env:TEMP\\dd-forensic\"; "
        f"$ddPath = \"$ddDir\\dd.exe\"; "
        f"$imgPath = \"{output_path}\"; "
        f"$device = \"{disk_device_id}\"; "
        # Step 1: Download and extract dd.exe
        f"Write-Host \"PHASE:downloading_tool\"; "
        f"$outDir = Split-Path $imgPath -Parent; "
        f"if (-not (Test-Path $outDir)) {{ New-Item -ItemType Directory -Path $outDir -Force | Out-Null }}; "
        f"if (-not (Test-Path $ddPath)) {{ "
        f"[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; "
        f"Write-Host \"Downloading dd.exe from chrysocome.net...\"; "
        f"Invoke-WebRequest -Uri $ddZipUrl -OutFile $ddZipPath -UseBasicParsing; "
        f"if (-not (Test-Path $ddDir)) {{ New-Item -ItemType Directory -Path $ddDir -Force | Out-Null }}; "
        f"Expand-Archive -Path $ddZipPath -DestinationPath $ddDir -Force }}; "
        f"Write-Host \"TOOL:dd.exe (chrysocome.net)\"; "
        # Step 2: Image disk
        f"Write-Host \"PHASE:imaging\"; "
        f"& $ddPath if=$device of=$imgPath bs=4M --progress 2>&1 | ForEach-Object {{ Write-Host $_ }}; "
        f"Write-Host \"IMAGING_COMPLETE\"; "
        # Step 3: SHA256 hash
        f"Write-Host \"PHASE:hashing\"; "
        f"$hashOutput = certutil -hashfile $imgPath SHA256; "
        f"$hash = ($hashOutput | Select-Object -Index 1).Trim(); "
        f"Write-Host \"SHA256:$hash\"; "
        # Step 4: Compress
        f"Write-Host \"PHASE:compressing\"; "
        f"$gzPath = \"$imgPath.gz\"; "
        f"$fsIn = [System.IO.File]::OpenRead($imgPath); "
        f"$fsOut = [System.IO.File]::Create($gzPath); "
        f"$gz = New-Object System.IO.Compression.GZipStream($fsOut, [System.IO.Compression.CompressionMode]::Compress); "
        f"$buffer = New-Object byte[] 4194304; "
        f"while (($read = $fsIn.Read($buffer, 0, $buffer.Length)) -gt 0) {{ $gz.Write($buffer, 0, $read) }}; "
        f"$gz.Close(); $fsOut.Close(); $fsIn.Close(); "
        f"$gzSize = (Get-Item $gzPath).Length; "
        f"Write-Host \"COMPRESSED:$gzPath\"; "
        f"Write-Host \"COMPRESSED_SIZE:$gzSize\"; "
        f"Write-Host \"PHASE:completed\""
    )


def _build_linux_imaging_script(disk_device_id: str, output_path: str, block_size: str) -> str:
    """Build the bash script for forensic disk imaging on Linux.
    IMPORTANT: No single quotes allowed - they break VQL string delimiters.
    Use double quotes for all bash strings. Use rev|cut|rev instead of awk for field extraction.
    """
    return (
        f"DEVICE=\"{disk_device_id}\"; "
        f"OUTPUT=\"{output_path}\"; "
        f"OUTDIR=$(dirname \"$OUTPUT\"); "
        f"mkdir -p \"$OUTDIR\"; "
        # Step 1: Detect best tool
        f"echo \"PHASE:detecting_tool\"; "
        f"if command -v dc3dd &>/dev/null; then TOOL=\"dc3dd\"; "
        f"elif command -v dcfldd &>/dev/null; then TOOL=\"dcfldd\"; "
        f"else TOOL=\"dd\"; fi; "
        f"echo \"TOOL:$TOOL\"; "
        # Step 2: Image + hash
        f"echo \"PHASE:imaging\"; "
        f"if [ \"$TOOL\" = \"dc3dd\" ]; then "
        f"dc3dd if=\"$DEVICE\" of=\"$OUTPUT\" hash=sha256 log=\"$OUTPUT.log\" 2>&1; "
        f"HASH=$(grep -i sha256 \"$OUTPUT.log\" | rev | cut -d\" \" -f1 | rev | head -1); "
        f"elif [ \"$TOOL\" = \"dcfldd\" ]; then "
        f"dcfldd if=\"$DEVICE\" of=\"$OUTPUT\" hash=sha256 hashlog=\"$OUTPUT.hash\" bs={block_size} 2>&1; "
        f"HASH=$(tail -1 \"$OUTPUT.hash\" | rev | cut -d\" \" -f1 | rev); "
        f"else "
        f"dd if=\"$DEVICE\" of=\"$OUTPUT\" bs={block_size} status=progress conv=sync,noerror 2>&1; "
        f"echo \"PHASE:hashing\"; "
        f"HASH=$(sha256sum \"$OUTPUT\" | cut -d\" \" -f1); "
        f"fi; "
        f"echo \"SHA256:$HASH\"; "
        f"echo \"IMAGING_COMPLETE\"; "
        # Step 3: Compress
        f"echo \"PHASE:compressing\"; "
        f"gzip -k \"$OUTPUT\" 2>&1; "
        f"GZ_SIZE=$(stat -c%s \"${{OUTPUT}}.gz\" 2>/dev/null || stat -f%z \"${{OUTPUT}}.gz\" 2>/dev/null); "
        f"echo \"COMPRESSED:${{OUTPUT}}.gz\"; "
        f"echo \"COMPRESSED_SIZE:$GZ_SIZE\"; "
        f"echo \"PHASE:completed\""
    )


def _parse_imaging_stdout(task_id: str, stdout: str):
    """Parse structured markers from imaging script stdout and update task tracking."""
    if not stdout:
        return

    with imaging_tasks_lock:
        task_info = imaging_tasks.get(task_id)
        if not task_info:
            return

    for line in stdout.strip().split('\n'):
        line = line.strip()
        if line.startswith('PHASE:'):
            phase = line.split(':', 1)[1].strip()
            with imaging_tasks_lock:
                imaging_tasks[task_id]["phase"] = phase
        elif line.startswith('TOOL:'):
            tool = line.split(':', 1)[1].strip()
            with imaging_tasks_lock:
                imaging_tasks[task_id]["imaging_tool"] = tool
        elif line.startswith('SHA256:'):
            sha256 = line.split(':', 1)[1].strip()
            if sha256 and len(sha256) == 64:
                with imaging_tasks_lock:
                    imaging_tasks[task_id]["sha256_hash"] = sha256
        elif line.startswith('COMPRESSED:'):
            compressed = line.split(':', 1)[1].strip()
            with imaging_tasks_lock:
                imaging_tasks[task_id]["compressed_path"] = compressed
        elif line.startswith('COMPRESSED_SIZE:'):
            try:
                size = int(line.split(':', 1)[1].strip())
                with imaging_tasks_lock:
                    imaging_tasks[task_id]["compressed_size"] = size
            except ValueError:
                pass


def _start_imaging_background(task_id: str, client_id: str, os_type: str,
                               disk_device_id: str, output_path: str, block_size: str,
                               owner_username: Optional[str] = None,
                               owner_department: Optional[str] = None):
    """
    Background function to start forensic disk imaging on the client.
    Uses forensic-grade tools with hashing and post-imaging compression.
    Runs in a separate thread to avoid blocking the API.
    """
    try:
        logger.info(f"[Task {task_id}] Starting forensic disk imaging for {disk_device_id} -> {output_path}")

        artifact = _get_shell_artifact(os_type)

        with imaging_tasks_lock:
            imaging_tasks[task_id] = {
                "status": "pending",
                "flow_id": None,
                "error": None,
                "client_id": client_id,
                "os_type": os_type,
                "artifact": artifact,
                "disk_device_id": disk_device_id,
                "output_path": output_path,
                "phase": "pending",
                "sha256_hash": None,
                "compressed_path": None,
                "imaging_tool": None,
                "compressed_size": None,
                "owner_username": owner_username,
                "owner_department": owner_department
            }

        stub, channel = get_velociraptor_stub()

        if os_type == 'windows':
            command = _build_windows_imaging_script(disk_device_id, output_path)
        else:
            command = _build_linux_imaging_script(disk_device_id, output_path, block_size)

        escaped_command = _escape_for_vql(command)
        vql = f"""
        LET collection <= collect_client(
            client_id='{client_id}',
            urgent=true,
            artifacts='{artifact}',
            env=dict(`Command`='{escaped_command}'),
            timeout=86400
        )
        SELECT collection.flow_id AS flow_id FROM scope()
        """

        request = api_pb2.VQLCollectorArgs(
            max_wait=86410,
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        logger.info(f"[Task {task_id}] Command length: {len(command)}, VQL length: {len(vql)}")

        flow_id = None
        for response in stub.Query(request):
            log_str = ''
            try:
                log_str = response.log or ''
            except Exception:
                pass
            if log_str:
                logger.info(f"[Task {task_id}] gRPC log: {log_str[:500]}")
            if response.Response:
                rows = json.loads(response.Response)
                logger.info(f"[Task {task_id}] collect_client response: {rows}")
                if rows:
                    flow_id = rows[0].get('flow_id', '')
                    if flow_id:
                        break

        channel.close()

        if flow_id:
            with imaging_tasks_lock:
                imaging_tasks[task_id]["status"] = "running"
                imaging_tasks[task_id]["flow_id"] = flow_id
                imaging_tasks[task_id]["phase"] = "imaging"
            logger.info(f"[Task {task_id}] Imaging flow started: {flow_id}")
        else:
            with imaging_tasks_lock:
                imaging_tasks[task_id]["status"] = "failed"
                imaging_tasks[task_id]["error"] = "Failed to start imaging flow on client"
                imaging_tasks[task_id]["phase"] = "failed"
            logger.error(f"[Task {task_id}] Failed to start imaging flow")

    except Exception as e:
        logger.error(f"[Task {task_id}] Error starting imaging: {e}", exc_info=True)
        with imaging_tasks_lock:
            imaging_tasks[task_id] = {
                "status": "failed",
                "flow_id": None,
                "error": str(e),
                "client_id": client_id,
                "os_type": os_type,
                "artifact": _get_shell_artifact(os_type),
                "disk_device_id": disk_device_id,
                "output_path": output_path,
                "phase": "failed",
                "sha256_hash": None,
                "compressed_path": None,
                "imaging_tool": None,
                "compressed_size": None,
                "owner_username": owner_username,
                "owner_department": owner_department
            }


@router.post("/start", response_model=StartImagingResponse)
async def start_imaging(
    request: StartImagingRequest,
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "POST", "/api/disk-image/start"))):
    """
    Start a full disk image operation on the target client.
    The image is saved on the client machine at the specified output path.

    Args:
        request: StartImagingRequest with imaging parameters

    Returns:
        StartImagingResponse with task_id for tracking
    """
    try:
        task_id = f"img_{request.client_id}_{int(time.time())}"

        logger.info(f"Starting disk imaging task {task_id}: {request.disk_device_id} -> {request.output_path}")

        # Register pending ownership so the /recent endpoint can adopt it
        register_pending_collection_owner(
            collection_type=DISK_IMAGE_COLLECTION_TYPE,
            client_id=request.client_id,
            user=local_user,
        )

        thread = threading.Thread(
            target=_start_imaging_background,
            args=(task_id, request.client_id, request.os_type,
                  request.disk_device_id, request.output_path, request.block_size,
                  getattr(local_user, "username", None), user_department(local_user)),
            daemon=True
        )
        thread.start()

        return StartImagingResponse(
            success=True,
            message="Disk imaging started in background",
            task_id=task_id
        )

    except Exception as e:
        logger.error(f"Error starting imaging: {e}", exc_info=True)
        return StartImagingResponse(
            success=False,
            message="Error starting disk imaging",
            error=str(e)
        )


@router.get("/status/{client_id}/{flow_id}", response_model=ImagingStatusResponse)
async def get_imaging_status(
    client_id: str,
    flow_id: str,
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/disk-image/status/*"))):
    """
    Check the status of a disk imaging flow.

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID to check

    Returns:
        ImagingStatusResponse with current flow status
    """
    try:
        stub, channel = get_velociraptor_stub()

        vql = f"""
        SELECT
            session_id AS flow_id,
            state AS State,
            execution_duration,
            total_uploaded_bytes
        FROM flows(client_id='{client_id}')
        WHERE session_id = '{flow_id}'
        LIMIT 1
        """

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=1,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        flow_state = None
        total_bytes = 0
        duration = 0

        for response in stub.Query(request):
            if response.Response:
                results = json.loads(response.Response)
                if results:
                    flow_data = results[0]
                    flow_state = flow_data.get('State', 'UNKNOWN')
                    if not flow_state or flow_state.strip() == "":
                        flow_state = "RUNNING"
                    if flow_state == "IN_PROGRESS":
                        flow_state = "RUNNING"

                    duration_nanos = flow_data.get('execution_duration', 0)
                    duration = int(duration_nanos / 1_000_000_000) if duration_nanos else 0
                    total_bytes = flow_data.get('total_uploaded_bytes', 0)
                break

        channel.close()

        if flow_state is None:
            return ImagingStatusResponse(
                success=False,
                status="not_found",
                message=f"Flow {flow_id} not found for client {client_id}"
            )

        status_map = {
            "FINISHED": "completed",
            "RUNNING": "running",
            "ERROR": "failed",
        }
        normalized = status_map.get(flow_state, "running" if flow_state not in ["FINISHED", "ERROR"] else "failed")

        return ImagingStatusResponse(
            success=True,
            status=normalized,
            message=f"Imaging flow is {flow_state}",
            flow_state=flow_state,
            total_bytes=total_bytes if total_bytes > 0 else None,
            duration=duration if duration > 0 else None
        )

    except Exception as e:
        logger.error(f"Error checking imaging status: {e}", exc_info=True)
        return ImagingStatusResponse(
            success=False,
            status="error",
            message="Error checking imaging status",
            error=str(e)
        )


@router.get("/task-status/{task_id}", response_model=ImagingStatusResponse)
async def get_task_status(
    task_id: str,
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/disk-image/task-status/*"))):
    """
    Check the status of a disk imaging task by task_id.

    Args:
        task_id: The task ID returned from /start endpoint

    Returns:
        ImagingStatusResponse with current task status
    """
    try:
        with imaging_tasks_lock:
            task_info = imaging_tasks.get(task_id)

        if not task_info:
            return ImagingStatusResponse(
                success=False,
                status="not_found",
                message=f"Task {task_id} not found"
            )

        status = task_info["status"]
        flow_id = task_info.get("flow_id")

        # Extract forensic tracking fields from task
        task_phase = task_info.get("phase")
        task_sha256 = task_info.get("sha256_hash")
        task_compressed = task_info.get("compressed_path")
        task_tool = task_info.get("imaging_tool")

        if status == "pending":
            return ImagingStatusResponse(
                success=True,
                status="pending",
                message="Imaging task is being scheduled",
                phase=task_phase or "pending",
                imaging_tool=task_tool
            )
        elif status == "running" and flow_id:
            # Persist ownership to DB when flow_id is available
            if local_user:
                await record_collection_owner(
                    db=db,
                    collection_type=DISK_IMAGE_COLLECTION_TYPE,
                    client_id=task_info.get("client_id"),
                    flow_id=flow_id,
                    user=local_user,
                )

            # Delegate to flow status check
            stub, channel = get_velociraptor_stub()

            vql = f"""
            SELECT
                session_id AS flow_id,
                state AS State,
                execution_duration,
                total_uploaded_bytes
            FROM flows(client_id='{task_info["client_id"]}')
            WHERE session_id = '{flow_id}'
            LIMIT 1
            """

            request = api_pb2.VQLCollectorArgs(
                max_wait=10,
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            flow_state = "RUNNING"
            total_bytes = 0
            duration = 0

            for response in stub.Query(request):
                if response.Response:
                    results = json.loads(response.Response)
                    if results:
                        flow_data = results[0]
                        flow_state = flow_data.get('State', 'RUNNING')
                        if not flow_state or flow_state.strip() == "":
                            flow_state = "RUNNING"
                        if flow_state == "IN_PROGRESS":
                            flow_state = "RUNNING"
                        duration_nanos = flow_data.get('execution_duration', 0)
                        duration = int(duration_nanos / 1_000_000_000) if duration_nanos else 0
                        total_bytes = flow_data.get('total_uploaded_bytes', 0)
                break

            # If flow completed, parse stdout for forensic markers
            if flow_state == "FINISHED":
                try:
                    task_artifact = task_info.get("artifact") or _get_shell_artifact(task_info.get("os_type", "linux"))
                    result_vql = f"""
                    SELECT * FROM source(
                        client_id='{task_info["client_id"]}',
                        flow_id='{flow_id}',
                        artifact='{task_artifact}'
                    )
                    """
                    result_request = api_pb2.VQLCollectorArgs(
                        max_wait=10,
                        max_row=100,
                        Query=[api_pb2.VQLRequest(VQL=result_vql)]
                    )
                    for resp in stub.Query(result_request):
                        if resp.Response:
                            rows = json.loads(resp.Response)
                            for row in rows:
                                stdout = row.get('Stdout', '')
                                if stdout:
                                    _parse_imaging_stdout(task_id, stdout)
                        break
                except Exception as parse_err:
                    logger.warning(f"[Task {task_id}] Failed to parse stdout: {parse_err}")

            channel.close()

            # Update task if flow completed
            if flow_state == "FINISHED":
                with imaging_tasks_lock:
                    imaging_tasks[task_id]["status"] = "completed"
                    if not imaging_tasks[task_id].get("phase") or imaging_tasks[task_id]["phase"] != "completed":
                        imaging_tasks[task_id]["phase"] = "completed"
            elif flow_state == "ERROR":
                with imaging_tasks_lock:
                    imaging_tasks[task_id]["status"] = "failed"
                    imaging_tasks[task_id]["phase"] = "failed"

            # Re-read updated task info after parsing
            with imaging_tasks_lock:
                updated_info = imaging_tasks.get(task_id, {})

            status_map = {
                "FINISHED": "completed",
                "RUNNING": "running",
                "ERROR": "failed",
            }
            normalized = status_map.get(flow_state, "running")

            return ImagingStatusResponse(
                success=True,
                status=normalized,
                message=f"Imaging flow is {flow_state}",
                flow_state=flow_state,
                total_bytes=total_bytes if total_bytes > 0 else None,
                duration=duration if duration > 0 else None,
                phase=updated_info.get("phase", task_phase),
                sha256_hash=updated_info.get("sha256_hash", task_sha256),
                compressed_path=updated_info.get("compressed_path", task_compressed),
                imaging_tool=updated_info.get("imaging_tool", task_tool)
            )
        elif status == "failed":
            return ImagingStatusResponse(
                success=False,
                status="failed",
                message="Imaging task failed",
                error=task_info.get("error"),
                phase=task_phase or "failed",
                imaging_tool=task_tool
            )
        elif status == "completed":
            return ImagingStatusResponse(
                success=True,
                status="completed",
                message="Imaging completed successfully",
                phase=task_phase or "completed",
                sha256_hash=task_sha256,
                compressed_path=task_compressed,
                imaging_tool=task_tool
            )
        else:
            return ImagingStatusResponse(
                success=False,
                status="unknown",
                message=f"Unknown status: {status}"
            )

    except Exception as e:
        logger.error(f"Error checking task status: {e}", exc_info=True)
        return ImagingStatusResponse(
            success=False,
            status="error",
            message="Error checking task status",
            error=str(e)
        )


@router.get("/recent", response_model=ImagingHistoryResponse)
async def get_recent_imaging(
    hours: int = 24,
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/disk-image/recent"))):
    """
    Get recent disk imaging operations within specified hours.

    Args:
        hours: Number of hours to look back (default: 24)

    Returns:
        ImagingHistoryResponse with list of recent imaging operations
    """
    try:
        if not local_user:
            return ImagingHistoryResponse(success=True, operations=[], count=0)

        stub, channel = get_velociraptor_stub()

        time_threshold = datetime.now() - timedelta(hours=hours)
        threshold_micros = int(time_threshold.timestamp() * 1_000_000)

        vql = f"""
        LET imaging_flows = SELECT * FROM foreach(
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
                  AND artifacts =~ 'PowerShell|BashShell|CmdShell'
            }}
        )

        SELECT * FROM imaging_flows
        ORDER BY create_time DESC
        LIMIT 100
        """

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=100,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        operations = []
        seen_flow_ids = set()

        # Collect flow_ids from local tracking to identify imaging ops
        imaging_flow_ids = set()
        with imaging_tasks_lock:
            for task_info in imaging_tasks.values():
                if task_info.get("flow_id"):
                    imaging_flow_ids.add(task_info["flow_id"])

        for response in stub.Query(request):
            for field, value in response.ListFields():
                if field.name == "Response":
                    results = json.loads(value)
                    for flow_data in results:
                        flow_id = flow_data.get('flow_id', '')

                        if flow_id in seen_flow_ids:
                            continue

                        # Only include flows that are in our imaging tasks tracking
                        if flow_id not in imaging_flow_ids:
                            continue

                        seen_flow_ids.add(flow_id)

                        client_id = flow_data.get('client_id', '')
                        hostname = flow_data.get('hostname', '')

                        create_time_micros = flow_data.get('create_time', 0)
                        create_time_seconds = int(create_time_micros / 1_000_000) if create_time_micros else 0

                        duration_nanos = flow_data.get('execution_duration', 0)
                        duration_seconds = int(duration_nanos / 1_000_000_000) if duration_nanos else 0

                        status = flow_data.get('State', 'UNKNOWN')
                        if not status or status.strip() == "":
                            status = "RUNNING"
                        if status == "IN_PROGRESS":
                            status = "RUNNING"

                        total_bytes = flow_data.get('total_uploaded_bytes', 0)

                        # Get disk/output/forensic info from task tracking
                        disk_device = None
                        output_path = None
                        sha256_hash = None
                        imaging_tool = None
                        owner_username = None
                        owner_department = None
                        with imaging_tasks_lock:
                            for task_info in imaging_tasks.values():
                                if task_info.get("flow_id") == flow_id:
                                    disk_device = task_info.get("disk_device_id")
                                    output_path = task_info.get("output_path")
                                    sha256_hash = task_info.get("sha256_hash")
                                    imaging_tool = task_info.get("imaging_tool")
                                    owner_username = task_info.get("owner_username")
                                    owner_department = task_info.get("owner_department")
                                    break

                        operations.append(ImagingHistoryItem(
                            client_id=client_id,
                            hostname=hostname,
                            flow_id=flow_id,
                            status=status,
                            create_time=create_time_seconds,
                            duration=duration_seconds if duration_seconds > 0 else None,
                            total_bytes=total_bytes if total_bytes > 0 else None,
                            disk_device=disk_device,
                            output_path=output_path,
                            sha256_hash=sha256_hash,
                            imaging_tool=imaging_tool,
                            owner_username=owner_username,
                            owner_department=owner_department
                        ))

        channel.close()

        # Also include tasks that are still pending (no flow yet) from local tracking
        with imaging_tasks_lock:
            for task_id, task_info in imaging_tasks.items():
                if task_info.get("status") == "pending" and not task_info.get("flow_id"):
                    operations.append(ImagingHistoryItem(
                        client_id=task_info.get("client_id", ""),
                        flow_id=task_id,
                        status="PENDING",
                        create_time=int(time.time()),
                        disk_device=task_info.get("disk_device_id"),
                        output_path=task_info.get("output_path"),
                        owner_username=task_info.get("owner_username"),
                        owner_department=task_info.get("owner_department")
                    ))

        # Apply DB-backed organization ownership scope
        operations = await apply_disk_image_ownership_scope(
            db=db,
            operations=operations,
            local_user=local_user,
        )

        logger.info(f"Found {len(operations)} disk imaging operations in last {hours} hours")

        return ImagingHistoryResponse(
            success=True,
            operations=operations,
            count=len(operations)
        )

    except Exception as e:
        logger.error(f"Error fetching recent imaging operations: {e}", exc_info=True)
        return ImagingHistoryResponse(
            success=False,
            error=str(e)
        )


@router.get("/client/{client_id}", response_model=ImagingHistoryResponse)
async def get_client_imaging(
    client_id: str,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    local_user: Optional[User] = Depends(get_optional_local_user),
    current_user: dict = Depends(auth.require_authorization("dfir", "GET", "/api/disk-image/client/*"))):
    """
    Get disk imaging history for a specific client.

    Args:
        client_id: Velociraptor client ID
        limit: Maximum number of operations to return

    Returns:
        ImagingHistoryResponse with list of operations for this client
    """
    try:
        if not local_user:
            return ImagingHistoryResponse(success=True, operations=[], count=0)

        # Collect flow_ids from our local tracking for this client (no ownership filter here - DB handles it)
        client_flow_ids = set()
        client_tasks = {}
        with imaging_tasks_lock:
            for task_id, task_info in imaging_tasks.items():
                if task_info.get("client_id") == client_id:
                    if task_info.get("flow_id"):
                        client_flow_ids.add(task_info["flow_id"])
                        client_tasks[task_info["flow_id"]] = task_info

        if not client_flow_ids:
            return ImagingHistoryResponse(
                success=True,
                operations=[],
                count=0
            )

        stub, channel = get_velociraptor_stub()

        # Get hostname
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
                if results:
                    hostname = results[0].get('hostname', '')
            break

        time_threshold = datetime.now() - timedelta(hours=24)
        threshold_micros = int(time_threshold.timestamp() * 1_000_000)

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
        WHERE artifacts =~ 'PowerShell|BashShell|CmdShell'
          AND create_time > {threshold_micros}
        ORDER BY create_time DESC
        LIMIT {limit}
        """

        request = api_pb2.VQLCollectorArgs(
            max_wait=10,
            max_row=limit,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        operations = []
        seen_flow_ids = set()

        for response in stub.Query(request):
            for field, value in response.ListFields():
                if field.name == "Response":
                    results = json.loads(value)
                    for flow_data in results:
                        flow_id = flow_data.get('flow_id', '')

                        if flow_id in seen_flow_ids:
                            continue

                        # Only include flows from our imaging tasks
                        if flow_id not in client_flow_ids:
                            continue

                        seen_flow_ids.add(flow_id)

                        create_time_micros = flow_data.get('create_time', 0)
                        create_time_seconds = int(create_time_micros / 1_000_000) if create_time_micros else 0

                        duration_nanos = flow_data.get('execution_duration', 0)
                        duration_seconds = int(duration_nanos / 1_000_000_000) if duration_nanos else 0

                        status = flow_data.get('State', 'UNKNOWN')
                        if not status or status.strip() == "":
                            status = "RUNNING"
                        if status == "IN_PROGRESS":
                            status = "RUNNING"

                        total_bytes = flow_data.get('total_uploaded_bytes', 0)

                        task_info = client_tasks.get(flow_id, {})

                        operations.append(ImagingHistoryItem(
                            client_id=client_id,
                            hostname=hostname,
                            flow_id=flow_id,
                            status=status,
                            create_time=create_time_seconds,
                            duration=duration_seconds if duration_seconds > 0 else None,
                            total_bytes=total_bytes if total_bytes > 0 else None,
                            disk_device=task_info.get("disk_device_id"),
                            output_path=task_info.get("output_path"),
                            sha256_hash=task_info.get("sha256_hash"),
                            imaging_tool=task_info.get("imaging_tool"),
                            owner_username=task_info.get("owner_username"),
                            owner_department=task_info.get("owner_department")
                        ))

        channel.close()

        # Apply DB-backed organization ownership scope
        operations = await apply_disk_image_ownership_scope(
            db=db,
            operations=operations,
            local_user=local_user,
            client_id=client_id,
        )

        return ImagingHistoryResponse(
            success=True,
            operations=operations,
            count=len(operations)
        )

    except Exception as e:
        logger.error(f"Error fetching client imaging history: {e}", exc_info=True)
        return ImagingHistoryResponse(
            success=False,
            error=str(e)
        )
