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
from datetime import datetime
from typing import Optional, Dict
from enum import Enum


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

    def __init__(self, config_path="/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml"):
        self.config = pyvelociraptor.LoadConfigFile(config_path)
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
                    State,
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
                            duration = flow_data.get('execution_duration', 0)
                            artifacts = flow_data.get('artifacts', [])

                            # Calculate progress percentage
                            progress_percent = 0
                            if expected_bytes > 0:
                                progress_percent = min(100, int((uploaded_bytes / expected_bytes) * 100))
                            elif state == 'FINISHED':
                                progress_percent = 100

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
        mapping = {
            'RUNNING': FlowStatus.RUNNING,
            'FINISHED': FlowStatus.FINISHED,
            'ERROR': FlowStatus.ERROR,
            'UNSET': FlowStatus.PENDING
        }
        return mapping.get(velociraptor_state, FlowStatus.PENDING)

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


def save_flow_state(client_id: str, flow_id: str, state_data: Dict):
    """
    Save flow state to persistent storage
    In production, replace with Redis or Database
    """
    key = "{}:{}".format(client_id, flow_id)
    state_data['last_updated'] = datetime.now().isoformat()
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


def get_all_active_flows() -> Dict:
    """
    Get all active flows being tracked
    """
    return {
        key: value for key, value in _flow_state_store.items()
        if value.get('status') not in [FlowStatus.FINISHED, FlowStatus.ERROR, FlowStatus.READY]
    }


# API endpoint functions
def start_forensic_triage_tracking(client_id: str, flow_id: str) -> Dict:
    """
    Start tracking a forensic triage flow

    Args:
        client_id: Client ID
        flow_id: Flow ID

    Returns:
        dict with initial state
    """
    tracker = ForensicTriageProgress()
    progress = tracker.get_flow_progress(client_id, flow_id)

    if progress.get('success'):
        # Save initial state
        save_flow_state(client_id, flow_id, progress)

    return progress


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
    tracker = ForensicTriageProgress()
    progress = tracker.get_flow_progress(client_id, flow_id)

    if progress.get('success'):
        # Update saved state
        save_flow_state(client_id, flow_id, progress)

        # If finished, prepare download
        if progress.get('is_complete') and progress.get('status') == FlowStatus.RUNNING:
            # Auto-prepare download when flow completes
            download_result = tracker.prepare_download_with_progress(client_id, flow_id)
            if download_result.get('success'):
                progress.update({
                    'status': FlowStatus.READY,
                    'download_url': download_result['download_url'],
                    'vfs_path': download_result['vfs_path']
                })
                save_flow_state(client_id, flow_id, progress)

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
