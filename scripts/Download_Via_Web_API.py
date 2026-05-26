# -*- coding: utf-8 -*-
"""
Download Velociraptor flow files via Web API (HTTP)
This is the most reliable method for downloading prepared flow files
"""
import requests
import urllib3
import yaml
import urllib.parse

# Disable SSL warnings
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# Load config
config_path = "/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml"
with open(config_path, 'r') as f:
    config = yaml.safe_load(f)


def build_download_url(client_id, flow_id, filename=None):
    """
    Build Velociraptor download URL for a prepared flow

    Args:
        client_id: Client ID (e.g., "C.1dacb68f8d6a6c22")
        flow_id: Flow ID (e.g., "F.D51EQTEQR09CO")
        filename: Optional filename (auto-generated if not provided)

    Returns:
        Complete download URL
    """
    # Get server URL from config
    api_connection = config['api_connection_string']  # e.g., "veloc-dfir.xyz:8001"

    # Remove port if present and build base URL
    if ':' in api_connection:
        host = api_connection.split(':')[0]
        port = api_connection.split(':')[1]
    else:
        host = api_connection
        port = "8001"

    base_url = "https://{}:{}".format(host, port)

    # Auto-generate filename if not provided
    if not filename:
        # Get hostname from client_id or use generic name
        hostname = "flow_data"  # You can improve this by querying client info
        filename = "{}-{}-{}.zip".format(hostname, client_id, flow_id)

    # Build fs_components
    fs_components = [
        "downloads",
        client_id,
        flow_id,
        filename
    ]

    # Build URL parameters
    params = []
    for component in fs_components:
        params.append("fs_components={}".format(component))

    # Add vfs_path (URL encoded)
    vfs_path = "/".join(fs_components)
    params.append("vfs_path={}".format(urllib.parse.quote(vfs_path)))

    # Add org_id
    params.append("org_id=root")

    # Complete URL
    download_url = "{}/api/v1/DownloadVFSFile?{}".format(
        base_url,
        "&".join(params)
    )

    return download_url


def download_flow_via_http(client_id, flow_id, output_path, filename=None):
    """
    Download prepared flow file via HTTP API

    Args:
        client_id: Client ID
        flow_id: Flow ID
        output_path: Local path to save file
        filename: Optional custom filename

    Returns:
        True if successful, False otherwise
    """
    print("=" * 70)
    print("Velociraptor Flow Download via Web API")
    print("=" * 70)
    print("Client ID: {}".format(client_id))
    print("Flow ID: {}".format(flow_id))
    print("Output: {}".format(output_path))
    print("=" * 70)
    print()

    # Build download URL
    download_url = build_download_url(client_id, flow_id, filename)
    print("Download URL:")
    print(download_url)
    print()

    try:
        # Create temp cert file for authentication
        import tempfile
        import os

        with tempfile.NamedTemporaryFile(mode='w', delete=False, suffix='.pem') as cert_file:
            # Combine cert and key for requests library
            cert_file.write(config['client_cert'])
            cert_file.write('\n')
            cert_file.write(config['client_private_key'])
            cert_path = cert_file.name

        try:
            print("Initiating download...")

            # Make HTTP request with client certificate
            response = requests.get(
                download_url,
                cert=cert_path,
                verify=False,  # Disable SSL verification for self-signed certs
                stream=True,   # Stream for large files
                timeout=600    # 10 minute timeout
            )

            response.raise_for_status()

            # Get file size
            total_size = int(response.headers.get('content-length', 0))
            if total_size > 0:
                size_mb = total_size / (1024.0 * 1024.0)
                size_gb = total_size / (1024.0 * 1024.0 * 1024.0)
                print("File size: {:,} bytes ({:.2f} MB / {:.2f} GB)".format(
                    total_size, size_mb, size_gb))
            else:
                print("File size: Unknown (streaming)")

            # Download with progress
            downloaded = 0
            chunk_size = 8192  # 8KB chunks

            print("\nDownloading...")
            with open(output_path, 'wb') as f:
                for chunk in response.iter_content(chunk_size=chunk_size):
                    if chunk:
                        f.write(chunk)
                        downloaded += len(chunk)

                        # Show progress every 10 MB
                        if downloaded % (10 * 1024 * 1024) < chunk_size:
                            if total_size > 0:
                                progress = (downloaded / total_size) * 100
                                print("Progress: {:,} / {:,} bytes ({:.1f}%)".format(
                                    downloaded, total_size, progress))
                            else:
                                mb_downloaded = downloaded / (1024.0 * 1024.0)
                                print("Downloaded: {:.2f} MB".format(mb_downloaded))

            # Final summary
            downloaded_mb = downloaded / (1024.0 * 1024.0)
            downloaded_gb = downloaded / (1024.0 * 1024.0 * 1024.0)

            print()
            print("=" * 70)
            print("SUCCESS!")
            print("=" * 70)
            print("Downloaded: {:,} bytes ({:.2f} MB / {:.2f} GB)".format(
                downloaded, downloaded_mb, downloaded_gb))
            print("Saved to: {}".format(output_path))
            print("=" * 70)

            # Verify ZIP file
            if output_path.endswith('.zip'):
                print("\nVerifying ZIP file...")
                import zipfile
                try:
                    with zipfile.ZipFile(output_path, 'r') as zf:
                        file_count = len(zf.namelist())
                        print("ZIP is valid! Contains {} files/folders".format(file_count))
                except zipfile.BadZipFile:
                    print("Warning: File may not be a valid ZIP archive")

            return True

        finally:
            # Clean up temp cert file
            try:
                os.unlink(cert_path)
            except:
                pass

    except requests.exceptions.HTTPError as e:
        print("\nHTTP Error: {}".format(e))
        print("Status Code: {}".format(e.response.status_code))
        if e.response.status_code == 404:
            print("\nFile not found. Make sure:")
            print("1. You ran 'Prepare Download' first")
            print("2. The filename is correct")
            print("3. The flow exists")
        elif e.response.status_code == 401 or e.response.status_code == 403:
            print("\nAuthentication failed. Check your API config.")
        return False

    except requests.exceptions.ConnectionError as e:
        print("\nConnection Error: {}".format(e))
        print("\nPossible causes:")
        print("1. Server is not reachable")
        print("2. Incorrect hostname or port")
        print("3. Firewall blocking connection")
        return False

    except Exception as e:
        print("\nError: {}".format(e))
        import traceback
        traceback.print_exc()
        return False


def prepare_and_download_via_http(client_id, flow_id, output_path):
    """
    Complete workflow: Prepare download (via gRPC) then download via HTTP

    Args:
        client_id: Client ID
        flow_id: Flow ID
        output_path: Where to save the file
    """
    import pyvelociraptor
    from pyvelociraptor import api_pb2, api_pb2_grpc
    import grpc
    import json

    print("\n")
    print("*" * 70)
    print("COMPLETE WORKFLOW: PREPARE + DOWNLOAD")
    print("*" * 70)
    print()

    # Step 1: Prepare download via gRPC
    print("STEP 1: Preparing download on server...")
    print("-" * 70)

    config_grpc = pyvelociraptor.LoadConfigFile(config_path)

    creds = grpc.ssl_channel_credentials(
        root_certificates=config_grpc["ca_certificate"].encode("utf8"),
        private_key=config_grpc["client_private_key"].encode("utf8"),
        certificate_chain=config_grpc["client_cert"].encode("utf8"))

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 10 * 1024 * 1024),
    )

    with grpc.secure_channel(config_grpc["api_connection_string"], creds, options) as channel:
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
            max_wait=60,
            max_row=1,
            Query=[api_pb2.VQLRequest(VQL=vql)]
        )

        prepared_path = None
        for response in stub.Query(request):
            if response.Response:
                result = json.loads(response.Response)
                if result and len(result) > 0:
                    prepared_path = result[0].get('DownloadInfo', '')
                    if prepared_path:
                        print("Download pack prepared!")
                        print("VFS Path: {}".format(prepared_path))

                        # Extract filename from path
                        if '/' in prepared_path:
                            filename = prepared_path.split('/')[-1]
                            # Remove .zip extension if present
                            if filename.endswith('.zip'):
                                filename = filename[:-4]
                            print("Filename: {}".format(filename))
                        break

    if not prepared_path:
        print("ERROR: Failed to prepare download")
        return False

    print()
    print("STEP 2: Downloading via HTTP API...")
    print("-" * 70)
    print()

    # Extract filename from prepared path for HTTP download
    if '/' in prepared_path:
        filename = prepared_path.split('/')[-1]
        if filename.endswith('.zip'):
            filename = filename[:-4]
    else:
        filename = None

    # Step 2: Download via HTTP
    success = download_flow_via_http(client_id, flow_id, output_path, filename)

    return success


if __name__ == "__main__":
    # Configuration
    CLIENT_ID = "C.1dacb68f8d6a6c22"
    FLOW_ID = "F.D51EQTEQR09CO"
    OUTPUT_PATH = "/Users/arsene/Downloads/forensic_triage.zip"

    # Option 1: If you already prepared the download, just download
    # filename = "EC2AMAZ-6V84DSO-C.1dacb68f8d6a6c22-F.D51EQTEQR09CO"
    # download_flow_via_http(CLIENT_ID, FLOW_ID, OUTPUT_PATH, filename)

    # Option 2: Complete workflow (prepare + download)
    success = prepare_and_download_via_http(CLIENT_ID, FLOW_ID, OUTPUT_PATH)

    if success:
        print("\n\nAll done! File ready for analysis.")
    else:
        print("\n\nDownload failed. Please check errors above.")
