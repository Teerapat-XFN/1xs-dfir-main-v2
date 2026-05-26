# -*- coding: utf-8 -*-
"""
Complete Forensic Triage Collection Workflow
For integration with Web UI

Workflow:
1. User selects Forensic Triage Collection
2. Wait for collection to complete
3. Auto-prepare download
4. Return download URL to frontend
5. Frontend opens new tab with download URL
6. Browser auto-downloads file
7. Tab auto-closes when download starts
"""
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import time

from app.config import settings


class ForensicTriageWorkflow:
    """Handle complete forensic triage workflow"""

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

    def wait_for_flow_completion(self, client_id, flow_id, timeout=3600, check_interval=5):
        """
        Wait for flow to complete

        Args:
            client_id: Client ID
            flow_id: Flow ID
            timeout: Maximum wait time in seconds (default 1 hour)
            check_interval: Check every N seconds (default 5)

        Returns:
            True if completed, False if timeout
        """
        print("Waiting for flow {} to complete...".format(flow_id))

        with self._setup_channel() as channel:
            stub = api_pb2_grpc.APIStub(channel)

            start_time = time.time()

            while (time.time() - start_time) < timeout:
                # Check flow status using VQL
                vql = """
                SELECT State, create_time, active_time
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
                            state = result[0].get('State', '')

                            if state == 'FINISHED':
                                print("Flow completed successfully!")
                                return True
                            elif state == 'ERROR':
                                print("Flow failed with error!")
                                return False
                            else:
                                elapsed = int(time.time() - start_time)
                                print("Flow status: {} (elapsed: {}s)".format(state, elapsed))

                # Wait before next check
                time.sleep(check_interval)

            print("Timeout waiting for flow completion")
            return False

    def prepare_download(self, client_id, flow_id):
        """
        Prepare download pack

        Returns:
            VFS path of prepared file, or None if failed
        """
        print("\nPreparing download pack...")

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
                max_wait=120,  # 2 minutes for large collections
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            for response in stub.Query(request):
                if response.Response:
                    result = json.loads(response.Response)
                    if result and len(result) > 0:
                        vfs_path = result[0].get('DownloadInfo', '')
                        if vfs_path:
                            print("Download pack ready!")
                            print("VFS Path: {}".format(vfs_path))
                            return vfs_path

            print("Failed to prepare download")
            return None

    def build_download_url(self, client_id, flow_id, vfs_path):
        """
        Build download URL for browser

        Args:
            client_id: Client ID
            flow_id: Flow ID
            vfs_path: VFS path from prepare_download

        Returns:
            Complete download URL
        """
        # Extract filename from VFS path
        # fs:/downloads/C.xxx/F.xxx/filename.zip -> filename
        if '/' in vfs_path:
            filename = vfs_path.split('/')[-1]
            # Remove .zip extension if present
            if filename.endswith('.zip'):
                filename = filename[:-4]
        else:
            filename = "forensic_triage"

        # Build URL components
        import urllib.parse

        fs_components = [
            "downloads",
            client_id,
            flow_id,
            filename + ".zip"
        ]

        # Build query parameters
        params = []
        for component in fs_components:
            params.append("fs_components={}".format(component))

        vfs_path_param = "/".join(fs_components)
        params.append("vfs_path={}".format(urllib.parse.quote(vfs_path_param)))
        params.append("org_id=root")

        # Complete URL
        download_url = "{}/api/v1/DownloadVFSFile?{}".format(
            self.base_url,
            "&".join(params)
        )

        return download_url

    def run_complete_workflow(self, client_id, flow_id, wait_for_completion=True):
        """
        Run complete workflow

        Args:
            client_id: Client ID
            flow_id: Flow ID
            wait_for_completion: Wait for flow to complete (default True)

        Returns:
            dict with download_url and metadata
        """
        result = {
            'success': False,
            'client_id': client_id,
            'flow_id': flow_id,
            'download_url': None,
            'vfs_path': None,
            'error': None
        }

        try:
            print("=" * 70)
            print("FORENSIC TRIAGE COLLECTION WORKFLOW")
            print("=" * 70)
            print("Client ID: {}".format(client_id))
            print("Flow ID: {}".format(flow_id))
            print("=" * 70)
            print()

            # Step 1: Wait for flow completion (if requested)
            if wait_for_completion:
                print("STEP 1: Waiting for collection to complete...")
                print("-" * 70)

                completed = self.wait_for_flow_completion(client_id, flow_id)

                if not completed:
                    result['error'] = "Flow did not complete in time"
                    return result

                print()

            # Step 2: Prepare download
            print("STEP 2: Preparing download pack...")
            print("-" * 70)

            vfs_path = self.prepare_download(client_id, flow_id)

            if not vfs_path:
                result['error'] = "Failed to prepare download"
                return result

            result['vfs_path'] = vfs_path
            print()

            # Step 3: Build download URL
            print("STEP 3: Building download URL...")
            print("-" * 70)

            download_url = self.build_download_url(client_id, flow_id, vfs_path)

            result['download_url'] = download_url
            result['success'] = True

            print("Download URL ready!")
            print()
            print("=" * 70)
            print("SUCCESS!")
            print("=" * 70)
            print("Download URL:")
            print(download_url)
            print("=" * 70)
            print()
            print("Next steps:")
            print("1. Open this URL in a browser that is logged into Velociraptor")
            print("2. The download will start automatically")
            print("3. The browser tab can be closed after download starts")
            print()

            return result

        except Exception as e:
            result['error'] = str(e)
            print("\nError: {}".format(e))
            import traceback
            traceback.print_exc()
            return result


# API endpoint functions for FastAPI/Flask integration
def forensic_triage_prepare(client_id, flow_id, wait=True):
    """
    API function to prepare forensic triage download

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID from collection
        wait: Wait for flow completion (default True)

    Returns:
        dict with download URL and status
    """
    workflow = ForensicTriageWorkflow()
    return workflow.run_complete_workflow(client_id, flow_id, wait)


def get_download_url_only(client_id, flow_id, vfs_path=None):
    """
    Get download URL for already-prepared flow

    Args:
        client_id: Client ID
        flow_id: Flow ID
        vfs_path: Optional VFS path (will call prepare if not provided)

    Returns:
        dict with download URL
    """
    workflow = ForensicTriageWorkflow()

    if not vfs_path:
        # Prepare download first
        vfs_path = workflow.prepare_download(client_id, flow_id)
        if not vfs_path:
            return {
                'success': False,
                'error': 'Failed to prepare download'
            }

    download_url = workflow.build_download_url(client_id, flow_id, vfs_path)

    return {
        'success': True,
        'download_url': download_url,
        'client_id': client_id,
        'flow_id': flow_id
    }


if __name__ == "__main__":
    # Example usage
    CLIENT_ID = "C.1dacb68f8d6a6c22"
    FLOW_ID = "F.D51EQTEQR09CO"

    # Run complete workflow
    workflow = ForensicTriageWorkflow()
    result = workflow.run_complete_workflow(CLIENT_ID, FLOW_ID, wait_for_completion=False)

    if result['success']:
        print("\nWorkflow completed successfully!")
        print("Download URL:", result['download_url'])
    else:
        print("\nWorkflow failed!")
        print("Error:", result['error'])
