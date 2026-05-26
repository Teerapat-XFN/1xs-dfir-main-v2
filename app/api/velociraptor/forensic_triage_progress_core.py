# -*- coding: utf-8 -*-
"""
Forensic Triage Collection with Progress Tracking
Supports persistent progress across page refreshes
"""
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import time
import threading
from datetime import datetime
from typing import Optional, Dict
from enum import Enum

from app.config import settings


class FlowStatus(str, Enum):
    """Flow status enumeration"""
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    PREPARING = "PREPARING"
    READY = "READY"
    FINISHED = "FINISHED"
    ERROR = "ERROR"


class ForensicTriageProgress:
    """
    Track forensic triage collection progress with persistent state
    """

    def __init__(self, config_path=None):
        self.config_path = config_path or settings.velociraptor_api_config_path
        self.config = pyvelociraptor.LoadConfigFile(self.config_path)
        self.base_url = self._get_base_url()

    def _get_base_url(self):
        """Get Velociraptor web UI base URL"""
        api_connection = self.config['api_connection_string']

        if ':' in api_connection:
            host = api_connection.split(':')[0]
            port = api_connection.split(':')[1]
        else:
            host = api_connection
            port = "8001"

        return "https://{}:{}".format(host, port)

    def _setup_channel(self):
        """Setup gRPC channel"""
        creds = grpc.ssl_channel_credentials(
            root_certificates=self.config["ca_certificate"].encode("utf8"),
            private_key=self.config["client_private_key"].encode("utf8"),
            certificate_chain=self.config["client_cert"].encode("utf8"))

        options = (
            ('grpc.ssl_target_name_override', "VelociraptorServer",),
            ('grpc.max_receive_message_length', 10 * 1024 * 1024),
        )

        return grpc.secure_channel(self.config["api_connection_string"], creds, options)

    def get_flow_progress(self, client_id: str, flow_id: str) -> Dict:
        """
        Get current flow progress and status

        Returns:
            dict with status, progress_percent, total_rows, etc.
        """
        try:
            with self._setup_channel() as channel:
                stub = api_pb2_grpc.APIStub(channel)

                # Query flow details
                vql = """
                SELECT
                    state AS State,
                    create_time,
                    active_time,
                    total_collected_rows,
                    total_expected_uploaded_bytes,
                    total_uploaded_bytes,
                    execution_duration,
                    request.artifacts AS artifacts
                FROM flows(client_id='{}', flow_id='{}')
                """.format(client_id, flow_id)

                request = api_pb2.VQLCollectorArgs(
                    max_wait=5,
                    max_row=1,
                    Query=[api_pb2.VQLRequest(VQL=vql)]
                )

                for response in stub.Query(request):
                    if response.Response:
                        result = json.loads(response.Response)
                        if result and len(result) > 0:
                            flow_data = result[0]

                            state = flow_data.get('State', 'UNKNOWN')
                            total_rows = flow_data.get('total_collected_rows', 0)
                            expected_bytes = flow_data.get('total_expected_uploaded_bytes', 0)
                            uploaded_bytes = flow_data.get('total_uploaded_bytes', 0)
                            duration_nanos = flow_data.get('execution_duration', 0)
                            duration = int(duration_nanos / 1_000_000_000) if duration_nanos else 0
                            artifacts = flow_data.get('artifacts', [])

                            # Calculate progress percentage
                            # Velociraptor uploads in batches — byte-based progress
                            # alone appears frozen during collection phase.
                            # Blend with time-based estimate so the bar always moves.
                            progress_percent = 0
                            if state == 'FINISHED':
                                progress_percent = 100
                            else:
                                byte_pct = 0
                                if expected_bytes > 0:
                                    byte_pct = min(95, int((uploaded_bytes / expected_bytes) * 100))
                                # Time-based: slowly ramp to 90% over ~15 min
                                time_pct = min(90, int(duration * 100 / 900)) if duration > 0 else 0
                                progress_percent = max(byte_pct, time_pct)

                            # Map Velociraptor state to our status
                            status = self._map_state_to_status(state)

                            return {
                                'success': True,
                                'client_id': client_id,
                                'flow_id': flow_id,
                                'status': status,
                                'state': state,
                                'progress_percent': progress_percent,
                                'total_rows': total_rows,
                                'uploaded_bytes': uploaded_bytes,
                                'expected_bytes': expected_bytes,
                                'duration_seconds': duration,
                                'artifacts': artifacts,
                                'create_time': flow_data.get('create_time'),
                                'active_time': flow_data.get('active_time'),
                                'is_complete': state == 'FINISHED',
                                'has_error': state == 'ERROR'
                            }

                return {
                    'success': False,
                    'error': 'Flow not found',
                    'client_id': client_id,
                    'flow_id': flow_id
                }

        except Exception as e:
            return {
                'success': False,
                'error': str(e),
                'client_id': client_id,
                'flow_id': flow_id
            }

    def _map_state_to_status(self, velociraptor_state: str) -> str:
        """Map Velociraptor flow state to our status"""
        if not velociraptor_state:
            return FlowStatus.PENDING
        normalized = velociraptor_state.strip().upper()
        mapping = {
            'RUNNING': FlowStatus.RUNNING,
            'IN_PROGRESS': FlowStatus.RUNNING,
            'FINISHED': FlowStatus.FINISHED,
            'COMPLETED': FlowStatus.FINISHED,
            'ERROR': FlowStatus.ERROR,
            'UNSET': FlowStatus.PENDING,
        }
        return mapping.get(normalized, FlowStatus.RUNNING if normalized else FlowStatus.PENDING)

    def prepare_download_with_progress(self, client_id: str, flow_id: str) -> Dict:
        """
        Prepare download and return URL

        Returns:
            dict with download_url and vfs_path
        """
        try:
            print("Preparing download pack...")

            with self._setup_channel() as channel:
                stub = api_pb2_grpc.APIStub(channel)

                vql = """
                SELECT create_flow_download(
                    client_id='{}',
                    flow_id='{}',
                    wait=TRUE
                ) AS DownloadInfo
                FROM scope()
                """.format(client_id, flow_id)

                request = api_pb2.VQLCollectorArgs(
                    max_wait=120,
                    max_row=1,
                    Query=[api_pb2.VQLRequest(VQL=vql)]
                )

                for response in stub.Query(request):
                    if response.Response:
                        result = json.loads(response.Response)
                        if result and len(result) > 0:
                            vfs_path = result[0].get('DownloadInfo', '')
                            if vfs_path:
                                # Build download URL
                                download_url = self._build_download_url(client_id, flow_id, vfs_path)

                                return {
                                    'success': True,
                                    'status': FlowStatus.READY,
                                    'vfs_path': vfs_path,
                                    'download_url': download_url,
                                    'client_id': client_id,
                                    'flow_id': flow_id
                                }

            return {
                'success': False,
                'error': 'Failed to prepare download',
                'status': FlowStatus.ERROR
            }

        except Exception as e:
            return {
                'success': False,
                'error': str(e),
                'status': FlowStatus.ERROR
            }

    def _build_download_url(self, client_id: str, flow_id: str, vfs_path: str) -> str:
        """Build download URL"""
        import urllib.parse

        # Extract filename from VFS path
        if '/' in vfs_path:
            filename = vfs_path.split('/')[-1]
            if filename.endswith('.zip'):
                filename = filename[:-4]
        else:
            filename = "forensic_triage"

        fs_components = [
            "downloads",
            client_id,
            flow_id,
            filename + ".zip"
        ]

        params = []
        for component in fs_components:
            params.append("fs_components={}".format(component))

        vfs_path_param = "/".join(fs_components)
        params.append("vfs_path={}".format(urllib.parse.quote(vfs_path_param)))
        params.append("org_id=root")

        download_url = "{}/api/v1/DownloadVFSFile?{}".format(
            self.base_url,
            "&".join(params)
        )

        return download_url


# In-memory state store (replace with Redis/Database in production)
_flow_state_store = {}


def save_flow_state(client_id: str, flow_id: str, state_data: Dict,
                    owner_username: Optional[str] = None,
                    owner_department: Optional[str] = None,
                    collection_type: Optional[str] = None):
    """
    Save flow state to persistent storage
    In production, replace with Redis or Database
    """
    key = "{}:{}".format(client_id, flow_id)
    state_data['last_updated'] = datetime.now().isoformat()
    # Preserve existing fields if not provided
    existing = _flow_state_store.get(key, {})
    if owner_username is not None:
        state_data['owner_username'] = owner_username
    elif 'owner_username' not in state_data:
        state_data['owner_username'] = existing.get('owner_username')
    if owner_department is not None:
        state_data['owner_department'] = owner_department
    elif 'owner_department' not in state_data:
        state_data['owner_department'] = existing.get('owner_department')
    if collection_type is not None:
        state_data['collection_type'] = collection_type
    elif 'collection_type' not in state_data:
        state_data['collection_type'] = existing.get('collection_type')
    _flow_state_store[key] = state_data


def get_flow_state(client_id: str, flow_id: str) -> Optional[Dict]:
    """
    Get saved flow state
    """
    key = "{}:{}".format(client_id, flow_id)
    return _flow_state_store.get(key)


def delete_flow_state(client_id: str, flow_id: str):
    """
    Delete flow state when no longer needed
    """
    key = "{}:{}".format(client_id, flow_id)
    if key in _flow_state_store:
        del _flow_state_store[key]


def get_all_active_flows(user_department: Optional[str] = None,
                         can_view_all: bool = False,
                         collection_type: Optional[str] = None) -> Dict:
    """
    Get all active flows being tracked, filtered by organization and collection type.
    """
    result = {}
    for key, value in _flow_state_store.items():
        if value.get('status') in [FlowStatus.FINISHED, FlowStatus.ERROR, FlowStatus.READY]:
            continue
        # Collection type filtering
        if collection_type and value.get('collection_type') != collection_type:
            continue
        # Organization filtering
        if not can_view_all and user_department is not None:
            flow_dept = (value.get('owner_department') or '').strip()
            if flow_dept and flow_dept != user_department:
                continue
        result[key] = value
    return result


# API endpoint functions
def start_forensic_triage_tracking(client_id: str, flow_id: str,
                                    owner_username: Optional[str] = None,
                                    owner_department: Optional[str] = None,
                                    collection_type: Optional[str] = None) -> Dict:
    """
    Start tracking a forensic triage flow

    Args:
        client_id: Client ID
        flow_id: Flow ID
        owner_username: Username of the user who started the tracking
        owner_department: Department of the user who started the tracking
        collection_type: Type of collection (forensic_triage, memory, etc.)

    Returns:
        dict with initial state
    """
    tracker = ForensicTriageProgress()
    progress = tracker.get_flow_progress(client_id, flow_id)

    if progress.get('success'):
        # Save initial state with owner info
        save_flow_state(client_id, flow_id, progress,
                        owner_username=owner_username,
                        owner_department=owner_department,
                        collection_type=collection_type)

    return progress


def _prepare_download_background(client_id: str, flow_id: str):
    """Background thread to prepare download package."""
    try:
        tracker = ForensicTriageProgress()
        download_result = tracker.prepare_download_with_progress(client_id, flow_id)
        if download_result.get('success'):
            state = get_flow_state(client_id, flow_id) or {}
            state.update({
                'status': FlowStatus.READY,
                'progress_percent': 100,
                'download_url': download_result['download_url'],
                'vfs_path': download_result['vfs_path'],
            })
            save_flow_state(client_id, flow_id, state)
        else:
            state = get_flow_state(client_id, flow_id) or {}
            state.update({
                'status': FlowStatus.ERROR,
                'error': download_result.get('error', 'Failed to prepare download'),
            })
            save_flow_state(client_id, flow_id, state)
    except Exception as e:
        state = get_flow_state(client_id, flow_id) or {}
        state.update({
            'status': FlowStatus.ERROR,
            'error': str(e),
        })
        save_flow_state(client_id, flow_id, state)


def get_forensic_triage_progress(client_id: str, flow_id: str) -> Dict:
    """
    Get current progress for a flow

    This endpoint is called by frontend polling

    Args:
        client_id: Client ID
        flow_id: Flow ID

    Returns:
        dict with current progress
    """
    # Check if already PREPARING or READY — return saved state directly
    cached = get_flow_state(client_id, flow_id)
    if cached and cached.get('status') in (FlowStatus.PREPARING, FlowStatus.READY):
        return {
            'success': True,
            'client_id': client_id,
            'flow_id': flow_id,
            **cached,
        }

    tracker = ForensicTriageProgress()
    progress = tracker.get_flow_progress(client_id, flow_id)

    if progress.get('success'):
        # Update saved state
        save_flow_state(client_id, flow_id, progress)

        # If finished, transition to PREPARING and start background prepare
        if progress.get('is_complete') and progress.get('status') in (FlowStatus.FINISHED, FlowStatus.RUNNING):
            progress['status'] = FlowStatus.PREPARING
            save_flow_state(client_id, flow_id, progress)

            thread = threading.Thread(
                target=_prepare_download_background,
                args=(client_id, flow_id),
                daemon=True,
            )
            thread.start()

    return progress


def prepare_download_endpoint(client_id: str, flow_id: str) -> Dict:
    """
    Prepare download for completed flow

    Args:
        client_id: Client ID
        flow_id: Flow ID

    Returns:
        dict with download URL
    """
    tracker = ForensicTriageProgress()
    return tracker.prepare_download_with_progress(client_id, flow_id)


if __name__ == "__main__":
    # Example usage
    CLIENT_ID = "C.1dacb68f8d6a6c22"
    FLOW_ID = "F.D51EQTEQR09CO"

    # Start tracking
    print("Starting progress tracking...")
    initial_state = start_forensic_triage_tracking(CLIENT_ID, FLOW_ID)
    print(json.dumps(initial_state, indent=2))

    # Simulate polling
    print("\nPolling for progress...")
    for i in range(5):
        time.sleep(2)
        progress = get_forensic_triage_progress(CLIENT_ID, FLOW_ID)
        print("\nPoll #{}: Status={}, Progress={}%".format(
            i+1,
            progress.get('status'),
            progress.get('progress_percent', 0)
        ))

        if progress.get('status') == FlowStatus.READY:
            print("\nDownload URL ready:")
            print(progress.get('download_url'))
            break
