# -*- coding: utf-8 -*-
"""
Download files of ANY SIZE using chunked streaming
This method has no file size limit
"""
import pyvelociraptor
from pyvelociraptor import api_pb2, api_pb2_grpc
import grpc
import json
import base64

config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def download_chunked(vfs_path, output_path, chunk_size_mb=10):
    """
    Download file in chunks - supports files of any size

    Args:
        vfs_path: VFS path to download
        output_path: Local output path
        chunk_size_mb: Size of each chunk in MB (default 10MB)
    """

    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    chunk_size = chunk_size_mb * 1024 * 1024

    # Conservative limits for chunk operations
    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 50 * 1024 * 1024),  # 50 MB buffer
        ('grpc.max_send_message_length', 50 * 1024 * 1024),
        ('grpc.keepalive_time_ms', 30000),
        ('grpc.keepalive_timeout_ms', 10000),
    )

    with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
        stub = api_pb2_grpc.APIStub(channel)

        print("=" * 70)
        print("Velociraptor Chunked File Download (No Size Limit)")
        print("=" * 70)
        print("Source: {}".format(vfs_path))
        print("Destination: {}".format(output_path))
        print("Chunk size: {} MB".format(chunk_size_mb))
        print("=" * 70)

        try:
            # Get file size
            print("\n[1/3] Getting file information...")
            stat_vql = "SELECT Size, Name FROM stat(filename='{}', accessor='fs')".format(vfs_path)

            stat_request = api_pb2.VQLCollectorArgs(
                max_wait=5,
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=stat_vql)]
            )

            file_size = 0
            file_name = ""

            for response in stub.Query(stat_request):
                if response.Response:
                    result = json.loads(response.Response)
                    if result and len(result) > 0:
                        file_size = result[0].get('Size', 0)
                        file_name = result[0].get('Name', '')

                        print("File: {}".format(file_name))
                        print("Size: {:,} bytes ({:.2f} GB)".format(
                            file_size, file_size / (1024.0 * 1024.0 * 1024.0)))

            if file_size == 0:
                print("Error: Could not determine file size")
                return False

            # Calculate number of chunks
            num_chunks = (file_size + chunk_size - 1) // chunk_size
            print("Total chunks: {}".format(num_chunks))

            # Download chunks
            print("\n[2/3] Downloading file in chunks...")

            total_downloaded = 0

            with open(output_path, 'wb') as output_file:
                for chunk_num in range(num_chunks):
                    offset = chunk_num * chunk_size
                    remaining = file_size - offset
                    read_size = min(chunk_size, remaining)

                    # Read one chunk
                    chunk_vql = """
                    SELECT read_file(
                        filename='{}',
                        accessor='fs',
                        offset={},
                        length={}
                    ) AS ChunkData
                    FROM scope()
                    """.format(vfs_path, offset, read_size)

                    chunk_request = api_pb2.VQLCollectorArgs(
                        max_wait=60,
                        max_row=1,
                        Query=[api_pb2.VQLRequest(VQL=chunk_vql)]
                    )

                    chunk_data = None

                    for response in stub.Query(chunk_request):
                        if response.Response:
                            result = json.loads(response.Response)
                            if result and len(result) > 0:
                                data = result[0].get('ChunkData', '')
                                if data:
                                    # Decode data
                                    if isinstance(data, bytes):
                                        chunk_data = data
                                    elif isinstance(data, str):
                                        try:
                                            chunk_data = base64.b64decode(data)
                                        except:
                                            try:
                                                chunk_data = bytes.fromhex(data)
                                            except:
                                                chunk_data = data.encode('utf-8')

                    if chunk_data:
                        output_file.write(chunk_data)
                        total_downloaded += len(chunk_data)

                        # Show progress
                        progress = (total_downloaded / float(file_size)) * 100
                        print("Chunk {}/{}: {:,} bytes | Total: {:,}/{:,} ({:.1f}%)".format(
                            chunk_num + 1, num_chunks, len(chunk_data),
                            total_downloaded, file_size, progress))
                    else:
                        print("Warning: Chunk {} returned no data".format(chunk_num + 1))

            # Verify download
            print("\n[3/3] Verifying download...")
            if total_downloaded == file_size:
                print("\n" + "=" * 70)
                print("SUCCESS! Download complete and verified")
                print("=" * 70)
                print("Downloaded: {:,} bytes ({:.2f} GB)".format(
                    total_downloaded, total_downloaded / (1024.0 * 1024.0 * 1024.0)))
                print("Saved to: {}".format(output_path))
                print("=" * 70)
                return True
            else:
                print("\nWARNING: Size mismatch!")
                print("Expected: {:,} bytes".format(file_size))
                print("Downloaded: {:,} bytes".format(total_downloaded))
                return False

        except grpc.RpcError as e:
            print("\ngRPC Error: {}".format(e.details()))
            print("Status: {}".format(e.code()))
            return False

        except Exception as e:
            print("\nError: {}".format(e))
            import traceback
            traceback.print_exc()
            return False


if __name__ == "__main__":
    VFS_PATH = "fs:/downloads/C.1dacb68f8d6a6c22/F.D51EQTEQR09CO/EC2AMAZ-6V84DSO-C.1dacb68f8d6a6c22-F.D51EQTEQR09CO.zip"
    OUTPUT_PATH = "/Users/arsene/Downloads/velociraptor_chunked_download.zip"

    # Chunk size: smaller = slower but more reliable, larger = faster but may fail for huge files
    # For 1GB+ files, use 5-10 MB chunks
    # For 10GB+ files, use 2-5 MB chunks
    download_chunked(VFS_PATH, OUTPUT_PATH, chunk_size_mb=10)
