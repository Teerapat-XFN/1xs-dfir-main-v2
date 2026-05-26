# -*- coding: utf-8 -*-
"""
List files in VFS directory to find the actual ZIP file
"""
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json

config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def list_vfs_directory(vfs_path):
    """List files in VFS directory"""

    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 10 * 1024 * 1024),
    )

    with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
        stub = api_pb2_grpc.APIStub(channel)

        print("Listing VFS directory: {}".format(vfs_path))
        print("=" * 70)

        try:
            # Use VQL to list directory contents
            # Try different path formats
            paths_to_try = [
                vfs_path,
                vfs_path.rstrip('/') + '/*',
                vfs_path + '/*',
            ]

            for try_path in paths_to_try:
                print("\nTrying path: {}".format(try_path))

                vql = """
                SELECT Name, Size, Mode.String AS Mode, Mtime
                FROM glob(globs='{}', accessor='fs')
                """.format(try_path)

                request = api_pb2.VQLCollectorArgs(
                    max_wait=10,
                    max_row=100,
                    Query=[api_pb2.VQLRequest(VQL=vql)]
                )

                found_files = False
                for response in stub.Query(request):
                    if response.Response:
                        result = json.loads(response.Response)
                        if result:
                            found_files = True
                            print("\nFiles found:")
                            print("-" * 70)
                            for item in result:
                                name = item.get('Name', 'Unknown')
                                size = item.get('Size', 0)
                                mode = item.get('Mode', 'Unknown')
                                mtime = item.get('Mtime', '')

                                size_mb = size / (1024.0 * 1024.0)
                                size_gb = size / (1024.0 * 1024.0 * 1024.0)

                                if size_gb >= 1:
                                    size_str = "{:.2f} GB".format(size_gb)
                                else:
                                    size_str = "{:.2f} MB".format(size_mb)

                                print("  Name: {}".format(name))
                                print("  Size: {:,} bytes ({})".format(size, size_str))
                                print("  Mode: {}".format(mode))
                                print("  Modified: {}".format(mtime))
                                print("-" * 70)

                if found_files:
                    break

            # Also try to check what the path actually is (file or directory)
            print("\n\nChecking path type...")
            stat_vql = "SELECT Name, Size, Mode FROM stat(filename='{}', accessor='fs')".format(vfs_path)

            stat_request = api_pb2.VQLCollectorArgs(
                max_wait=5,
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=stat_vql)]
            )

            for response in stub.Query(stat_request):
                if response.Response:
                    result = json.loads(response.Response)
                    if result:
                        print("\nPath info:")
                        print(json.dumps(result, indent=2))

        except Exception as e:
            print("Error: {}".format(e))
            import traceback
            traceback.print_exc()


if __name__ == "__main__":
    # Check the download directory
    VFS_PATH = "fs:/downloads/C.1dacb68f8d6a6c22/F.D51EQTEQR09CO"

    list_vfs_directory(VFS_PATH)

    # List all files inside the directory
    print("\n\n" + "=" * 70)
    print("Listing all files in directory...")
    print("=" * 70)

    DIR_PATH = VFS_PATH + "/*"
    list_vfs_directory(DIR_PATH)

    # Also try recursive
    print("\n\n" + "=" * 70)
    print("Recursive listing...")
    print("=" * 70)

    RECURSIVE_PATH = VFS_PATH + "/**"
    list_vfs_directory(RECURSIVE_PATH)
