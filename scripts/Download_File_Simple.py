# -*- coding: utf-8 -*-
import pyvelociraptor
from pyvelociraptor import api_pb2
from pyvelociraptor import api_pb2_grpc
import grpc

config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def download_vfs_file(vfs_path, output_path):
    """Download file from Velociraptor VFS"""

    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 500 * 1024 * 1024),  # 500 MB
        ('grpc.max_send_message_length', 500 * 1024 * 1024),
    )

    with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
        stub = api_pb2_grpc.APIStub(channel)

        print(f"Downloading: {vfs_path}")

        try:
            # Use VQL to read the file - data comes back as raw bytes in Response
            vql = f"""
            SELECT upload(file='{vfs_path}', accessor='fs') AS Upload
            FROM scope()
            """

            request = api_pb2.VQLCollectorArgs(
                max_wait=60,
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=vql)]
            )

            file_data = b""

            print("Downloading...")
            for response in stub.Query(request):
                # The file data comes in the response, but we need to handle it differently
                # Try getting raw data from the response
                if hasattr(response, 'Response') and response.Response:
                    # Response contains JSON - but file data might be embedded differently
                    import json
                    try:
                        result = json.loads(response.Response)
                        print(f"Got response: {result}")
                    except:
                        # If not JSON, might be raw bytes
                        file_data += response.Response.encode('latin-1')
                        print(f"Downloaded chunk: {len(response.Response)} bytes")

                if hasattr(response, 'data'):
                    file_data += response.data
                    print(f"Got data chunk: {len(response.data)} bytes")

            # Alternative: use VQL to copy file to a temp location then read it
            # This is more reliable for large files
            import tempfile
            import os

            print("\nTrying alternative method: using file_store()...")

            # Create a unique temp path in VFS
            temp_name = f"temp_download_{os.getpid()}.bin"

            vql_copy = f"""
            SELECT upload(file='{vfs_path}', accessor='fs', name='{temp_name}')
            FROM scope()
            """

            request2 = api_pb2.VQLCollectorArgs(
                max_wait=60,
                max_row=100,
                Query=[api_pb2.VQLRequest(VQL=vql_copy)]
            )

            # This VQL query uploads the file which we can then access
            # But actually, let's use a simpler approach - just get file stats and use glob

            # Most reliable method: enumerate the file and read chunks
            print("\nUsing chunk-based reading...")

            vql_chunks = f"""
            LET FileSize = SELECT Size FROM stat(filename='{vfs_path}', accessor='fs')

            SELECT * FROM foreach(
                row={{
                    SELECT Size FROM stat(filename='{vfs_path}', accessor='fs')
                }},
                query={{
                    SELECT read_file(
                        filename='{vfs_path}',
                        accessor='fs',
                        offset=Offset,
                        length=1048576
                    ) AS Chunk,
                    Offset
                    FROM range(start=0, end=Size, step=1048576)
                }}
            )
            """

            request3 = api_pb2.VQLCollectorArgs(
                max_wait=120,
                max_row=10000,
                Query=[api_pb2.VQLRequest(VQL=vql_chunks)]
            )

            chunks = []
            for response in stub.Query(request3):
                if response.Response:
                    import json
                    result = json.loads(response.Response)
                    if result:
                        for row in result:
                            chunk_data = row.get('Chunk', '')
                            if chunk_data:
                                # Chunk data might be base64 or raw
                                if isinstance(chunk_data, str):
                                    # Try base64 decode
                                    try:
                                        import base64
                                        decoded = base64.b64decode(chunk_data)
                                        chunks.append(decoded)
                                        print(f"Chunk {row.get('Offset', 0)}: {len(decoded)} bytes")
                                    except:
                                        # Not base64, treat as latin-1 encoded binary
                                        chunks.append(chunk_data.encode('latin-1'))
                                        print(f"Chunk {row.get('Offset', 0)}: {len(chunk_data)} bytes (latin-1)")
                                else:
                                    chunks.append(chunk_data)
                                    print(f"Chunk {row.get('Offset', 0)}: {len(chunk_data)} bytes (bytes)")

            if chunks:
                file_data = b"".join(chunks)

            if file_data and len(file_data) > 0:
                with open(output_path, 'wb') as f:
                    f.write(file_data)
                print(f"\nSuccess! Downloaded {len(file_data):,} bytes to {output_path}")
                return True
            else:
                print("Error: No data received")
                return False

        except Exception as e:
            print(f"Error: {e}")
            import traceback
            traceback.print_exc()
            return False


if __name__ == "__main__":
    VFS_PATH = "fs:/downloads/C.1dacb68f8d6a6c22/F.D51EQTEQR09CO/EC2AMAZ-6V84DSO-C.1dacb68f8d6a6c22-F.D51EQTEQR09CO.zip"
    OUTPUT_PATH = "/Users/arsene/Downloads/velociraptor_flow_download.zip"

    download_vfs_file(VFS_PATH, OUTPUT_PATH)
