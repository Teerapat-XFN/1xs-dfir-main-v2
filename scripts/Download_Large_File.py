# -*- coding: utf-8 -*-
"""
Download large files (up to 2GB) from Velociraptor
For files > 2GB, use chunked reading or Web UI
"""
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json

config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def download_large_file(vfs_path, output_path, max_size_gb=2):
    """
    Download large files up to specified GB size

    Args:
        vfs_path: VFS path to download
        output_path: Local output path
        max_size_gb: Maximum file size in GB (default 2, max 2)
    """

    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    # Set to maximum possible (use signed int32 max: ~2GB)
    # Python gRPC uses int32, so max is 2147483647 bytes (~2.0 GB)
    max_bytes = min(int(max_size_gb * 1024 * 1024 * 1024), 2147483647)

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', max_bytes),
        ('grpc.max_send_message_length', max_bytes),
        ('grpc.keepalive_time_ms', 120000),  # 2 minutes
        ('grpc.keepalive_timeout_ms', 60000),  # 1 minute
        ('grpc.http2.max_pings_without_data', 0),
        ('grpc.http2.min_time_between_pings_ms', 120000),
    )

    with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
        stub = api_pb2_grpc.APIStub(channel)

        print("=" * 70)
        print("Velociraptor Large File Download")
        print("=" * 70)
        print("Source: {}".format(vfs_path))
        print("Destination: {}".format(output_path))
        print("Max size: {} GB".format(max_size_gb))
        print("=" * 70)

        try:
            # First, check file size
            print("\n[1/3] Checking file size...")
            stat_vql = "SELECT Size, Name FROM stat(filename='{}', accessor='fs')".format(vfs_path)

            stat_request = api_pb2.VQLCollectorArgs(
                max_wait=5,
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=stat_vql)]
            )

            file_size = 0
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

                        if file_size > max_bytes:
                            print("\n*** WARNING: File size ({:.2f} GB) exceeds limit ({} GB) ***".format(
                                size_gb, max_size_gb))
                            print("Recommended options:")
                            print("1. Download via Velociraptor Web UI")
                            print("2. Use chunked download method (see Download_Chunked_Streaming.py)")
                            return False

            # Download the file
            print("\n[2/3] Downloading file...")
            print("This may take several minutes for large files...")

            vql = "SELECT read_file(filename='{}', accessor='fs') AS Data FROM scope()".format(vfs_path)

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
                            if isinstance(data, bytes):
                                file_bytes = data
                            elif isinstance(data, str):
                                # Try different encodings
                                import base64
                                try:
                                    file_bytes = base64.b64decode(data)
                                except:
                                    try:
                                        file_bytes = bytes.fromhex(data)
                                    except:
                                        file_bytes = data.encode('utf-8')

                            print("Received {:,} bytes".format(len(file_bytes) if file_bytes else 0))

                elif response.log:
                    # Show progress logs from server
                    if "Sending response" in response.log:
                        print("Server: {}".format(response.log))

            # Save file
            print("\n[3/3] Saving file...")
            if file_bytes and len(file_bytes) > 0:
                with open(output_path, 'wb') as f:
                    f.write(file_bytes)

                downloaded_mb = len(file_bytes) / (1024.0 * 1024.0)
                downloaded_gb = len(file_bytes) / (1024.0 * 1024.0 * 1024.0)

                print("\n" + "=" * 70)
                print("SUCCESS!")
                print("=" * 70)
                print("Downloaded: {:,} bytes ({:.2f} MB / {:.2f} GB)".format(
                    len(file_bytes), downloaded_mb, downloaded_gb))
                print("Saved to: {}".format(output_path))
                print("=" * 70)
                return True
            else:
                print("\nERROR: No data received")
                return False

        except grpc.RpcError as e:
            print("\ngRPC Error: {}".format(e.details()))
            print("Status: {}".format(e.code()))

            if "RESOURCE_EXHAUSTED" in str(e.code()):
                print("\n*** File too large for gRPC transfer ***")
                print("\nAlternative methods:")
                print("1. Use Velociraptor Web UI: https://veloc-dfir.xyz:8001")
                print("2. Use chunked streaming (Download_Chunked_Streaming.py)")
                print("3. Split file on server first, then download parts")

            return False

        except Exception as e:
            print("\nError: {}".format(e))
            import traceback
            traceback.print_exc()
            return False


if __name__ == "__main__":
    # Example usage
    VFS_PATH = "fs:/downloads/C.1dacb68f8d6a6c22/F.D51EQTEQR09CO/EC2AMAZ-6V84DSO-C.1dacb68f8d6a6c22-F.D51EQTEQR09CO.zip"
    OUTPUT_PATH = "/Users/arsene/Downloads/velociraptor_large_download.zip"

    # For files larger than 100MB, increase the limit
    # Maximum is 2GB due to gRPC limitations
    download_large_file(VFS_PATH, OUTPUT_PATH, max_size_gb=2)
