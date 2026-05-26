# -*- coding: utf-8 -*-
"""
Working download script for files up to 100MB
Uses simple VQL read_file with increased gRPC limits
"""
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import base64

config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def download_file(vfs_path, output_path):
    """Download file from Velociraptor VFS"""

    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    # Increase limits to 100MB
    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 100 * 1024 * 1024),
        ('grpc.max_send_message_length', 100 * 1024 * 1024),
    )

    with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
        stub = api_pb2_grpc.APIStub(channel)

        print("Downloading: {}".format(vfs_path))

        try:
            # Simple VQL - read entire file
            vql = "SELECT read_file(filename='{}', accessor='fs') AS Data FROM scope()".format(vfs_path)

            request = api_pb2.VQLCollectorArgs(
                max_wait=60,
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            print("Executing VQL query...")
            file_bytes = None

            for response in stub.Query(request):
                if response.Response:
                    result = json.loads(response.Response)
                    if result and len(result) > 0:
                        data = result[0].get('Data', '')
                        if data:
                            # Data might be in different formats
                            if isinstance(data, bytes):
                                file_bytes = data
                            elif isinstance(data, str):
                                # Could be base64 or hex-encoded
                                try:
                                    # Try base64
                                    file_bytes = base64.b64decode(data)
                                except:
                                    try:
                                        # Try hex
                                        file_bytes = bytes.fromhex(data)
                                    except:
                                        # Try as UTF-8 bytes
                                        file_bytes = data.encode('utf-8')

                            print("Received {} bytes".format(len(file_bytes) if file_bytes else 0))

                elif response.log:
                    print("Log: {}".format(response.log))

            if file_bytes and len(file_bytes) > 0:
                with open(output_path, 'wb') as f:
                    f.write(file_bytes)
                print("\nSuccess! Downloaded {:,} bytes ({:.2f} MB)".format(
                    len(file_bytes), len(file_bytes) / (1024.0 * 1024.0)))
                print("Saved to: {}".format(output_path))
                return True
            else:
                print("No data received or file is empty")
                print("\nAlternative: Download via Web UI")
                print("1. Open https://veloc-dfir.xyz:8001 in browser")
                print("2. Navigate to VFS -> {}".format(vfs_path))
                print("3. Click download button")
                return False

        except grpc.RpcError as e:
            print("gRPC Error: {}".format(e.details()))
            print("Status: {}".format(e.code()))

            if "RESOURCE_EXHAUSTED" in str(e.code()):
                print("\nFile too large for gRPC transfer.")
                print("Please use Velociraptor Web UI to download:")
                print("https://veloc-dfir.xyz:8001")

            return False

        except Exception as e:
            print("Error: {}".format(e))
            import traceback
            traceback.print_exc()
            return False


if __name__ == "__main__":
    VFS_PATH = "fs:/downloads/C.1dacb68f8d6a6c22/F.D51EQTEQR09CO/EC2AMAZ-6V84DSO-C.1dacb68f8d6a6c22-F.D51EQTEQR09CO.zip"
    OUTPUT_PATH = "/Users/arsene/Downloads/velociraptor_flow_download.zip"

    print("=" * 60)
    print("Velociraptor File Download")
    print("=" * 60)

    success = download_file(VFS_PATH, OUTPUT_PATH)

    if not success:
        print("\n" + "=" * 60)
        print("RECOMMENDED: Use Web UI for reliable downloads")
        print("=" * 60)
