# -*- coding: utf-8 -*-
"""
Complete workflow: Prepare Download + Download File
Similar to Memory Acquisition tool workflow
"""
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import os

config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def setup_channel():
    """Setup gRPC channel with proper credentials and options"""
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 500 * 1024 * 1024),  # 500 MB
        ('grpc.max_send_message_length', 500 * 1024 * 1024),
        ('grpc.keepalive_time_ms', 120000),
        ('grpc.keepalive_timeout_ms', 60000),
    )

    return grpc.secure_channel(config["api_connection_string"], creds, options)


def prepare_download(stub, client_id, flow_id):
    """
    Step 1: Prepare download (create ZIP file on server)
    Returns VFS path to the created ZIP file
    """
    print("=" * 70)
    print("STEP 1: Preparing Download")
    print("=" * 70)
    print("Client ID: {}".format(client_id))
    print("Flow ID: {}".format(flow_id))
    print()

    vql = """
    SELECT create_flow_download(
        client_id='{}',
        flow_id='{}',
        wait=TRUE
    ) AS DownloadInfo
    FROM scope()
    """.format(client_id, flow_id)

    request = api_pb2.VQLCollectorArgs(
        max_wait=60,
        max_row=100,
        Query=[api_pb2.VQLRequest(VQL=vql)]
    )

    print("Creating download pack on server...")

    for response in stub.Query(request):
        if response.Response:
            result = json.loads(response.Response)
            if result and len(result) > 0:
                download_info = result[0].get('DownloadInfo', '')
                if download_info:
                    print("Success! Download pack created")
                    print("VFS Path (raw): {}".format(download_info))

                    # Remove .zip extension if present (the actual file doesn't have it)
                    if download_info.endswith('.zip'):
                        download_info = download_info[:-4]
                        print("VFS Path (corrected): {}".format(download_info))

                    return download_info

        elif response.log:
            # Only show important logs, not all DEBUG messages
            if "ERROR" in response.log or "Success" in response.log or "complete" in response.log.lower():
                print("Server: {}".format(response.log))

    print("Error: Failed to create download pack")
    return None


def download_file(stub, vfs_path, output_path):
    """
    Step 2: Download the prepared file from VFS
    """
    print()
    print("=" * 70)
    print("STEP 2: Downloading File")
    print("=" * 70)
    print("VFS Path: {}".format(vfs_path))
    print("Output: {}".format(output_path))
    print()

    # First check file size using 'ds' accessor for datastore files
    stat_vql = "SELECT Size, Name FROM stat(filename='{}', accessor='ds') FROM scope()".format(vfs_path)

    stat_request = api_pb2.VQLCollectorArgs(
        max_wait=5,
        max_row=1,
        Query=[api_pb2.VQLRequest(VQL=stat_vql)]
    )

    file_size = 0
    print("Checking file size...")

    for response in stub.Query(stat_request):
        if response.Response:
            result = json.loads(response.Response)
            if result and len(result) > 0:
                file_size = result[0].get('Size', 0)
                file_name = result[0].get('Name', '')

                size_mb = file_size / (1024.0 * 1024.0)
                size_gb = file_size / (1024.0 * 1024.0 * 1024.0)

                print("File: {}".format(file_name))
                print("Size: {:,} bytes ({:.2f} MB / {:.2f} GB)".format(
                    file_size, size_mb, size_gb))

    # Download the file using 'ds' accessor for datastore
    print("\nDownloading file...")
    print("This may take a while for large files...")

    vql = "SELECT read_file(filename='{}', accessor='ds') AS Data FROM scope()".format(vfs_path)

    request = api_pb2.VQLCollectorArgs(
        max_wait=300,  # 5 minutes timeout
        max_row=1,
        Query=[api_pb2.VQLRequest(VQL=vql)]
    )

    file_bytes = None

    for response in stub.Query(request):
        if response.Response:
            result = json.loads(response.Response)
            if result and len(result) > 0:
                data = result[0].get('Data', '')
                if data:
                    # Handle different data encodings
                    if isinstance(data, bytes):
                        file_bytes = data
                    elif isinstance(data, str):
                        import base64
                        try:
                            file_bytes = base64.b64decode(data)
                        except:
                            try:
                                file_bytes = bytes.fromhex(data)
                            except:
                                file_bytes = data.encode('utf-8')

                    received_mb = len(file_bytes) / (1024.0 * 1024.0)
                    print("Received: {:,} bytes ({:.2f} MB)".format(
                        len(file_bytes), received_mb))

        elif response.log:
            if "Sending response" in response.log:
                print("Server: {}".format(response.log))

    # Save file
    if file_bytes and len(file_bytes) > 0:
        print("\nSaving file...")
        with open(output_path, 'wb') as f:
            f.write(file_bytes)

        downloaded_mb = len(file_bytes) / (1024.0 * 1024.0)
        downloaded_gb = len(file_bytes) / (1024.0 * 1024.0 * 1024.0)

        print()
        print("=" * 70)
        print("SUCCESS!")
        print("=" * 70)
        print("Downloaded: {:,} bytes ({:.2f} MB / {:.2f} GB)".format(
            len(file_bytes), downloaded_mb, downloaded_gb))
        print("Saved to: {}".format(output_path))
        print("=" * 70)

        # Verify it's a valid ZIP
        if output_path.endswith('.zip'):
            print("\nVerifying ZIP file...")
            import zipfile
            try:
                with zipfile.ZipFile(output_path, 'r') as zf:
                    file_list = zf.namelist()
                    print("ZIP is valid!")
                    print("Contains {} files/folders".format(len(file_list)))
                    if len(file_list) <= 10:
                        print("Contents:")
                        for f in file_list[:10]:
                            print("  - {}".format(f))
            except zipfile.BadZipFile:
                print("Warning: File may not be a valid ZIP archive")

        return True
    else:
        print()
        print("=" * 70)
        print("ERROR: No data received")
        print("=" * 70)
        print("\nTroubleshooting:")
        print("1. File may not exist in VFS datastore")
        print("2. Try using Velociraptor Web UI instead")
        print("3. Check if accessor='ds' works for this file type")
        print("4. File path: {}".format(vfs_path))
        return False


def prepare_and_download_flow(client_id, flow_id, output_path=None):
    """
    Complete workflow: Prepare download and download file

    Args:
        client_id: Velociraptor client ID
        flow_id: Flow ID to download
        output_path: Local path to save (optional, auto-generated if not provided)
    """
    if output_path is None:
        output_path = "/Users/arsene/Downloads/flow_{}.zip".format(flow_id)

    print("\n")
    print("*" * 70)
    print("VELOCIRAPTOR FLOW DOWNLOAD")
    print("*" * 70)
    print("Client: {}".format(client_id))
    print("Flow: {}".format(flow_id))
    print("Output: {}".format(output_path))
    print("*" * 70)
    print()

    with setup_channel() as channel:
        stub = api_pb2_grpc.APIStub(channel)

        # Step 1: Prepare download
        vfs_path = prepare_download(stub, client_id, flow_id)

        if not vfs_path:
            print("\nFailed to prepare download. Exiting.")
            return False

        # Step 2: Download file
        success = download_file(stub, vfs_path, output_path)

        return success


if __name__ == "__main__":
    # Configuration
    CLIENT_ID = "C.1dacb68f8d6a6c22"
    FLOW_ID = "F.D51EQTEQR09CO"
    OUTPUT_PATH = "/Users/arsene/Downloads/flow_download.zip"

    # Run complete workflow
    success = prepare_and_download_flow(CLIENT_ID, FLOW_ID, OUTPUT_PATH)

    if success:
        print("\n\nDownload completed successfully!")
        print("File saved to: {}".format(OUTPUT_PATH))
    else:
        print("\n\nDownload failed!")
        print("\nAlternative: Use Velociraptor Web UI")
        print("URL: https://veloc-dfir.xyz:8001")
        print("Navigate to: VFS -> C.{} -> collections -> {}".format(
            CLIENT_ID.replace('C.', ''), FLOW_ID))
