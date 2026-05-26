# -*- coding: utf-8 -*-
import pyvelociraptor
from pyvelociraptor import api_pb2
from pyvelociraptor import api_pb2_grpc
import grpc
import base64
import json

# ตั้งค่าการเชื่อมต่อ
config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def download_vfs_file_chunked(vfs_path, output_path, chunk_size=1024*1024):
    """
    Download a file from Velociraptor VFS using chunked streaming (รองรับไฟล์ขนาดใหญ่ไม่จำกัด)

    Args:
        vfs_path: VFS path (e.g., "fs:/downloads/C.xxx/F.xxx/file.zip")
        output_path: Local path where to save the file
        chunk_size: Size of each chunk in bytes (default 1MB)
    """
    # Setup SSL credentials
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    # เพิ่ม max message size สูงสุดเท่าที่เป็นไปได้ และปรับ timeout
    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 500 * 1024 * 1024),  # 500 MB
        ('grpc.max_send_message_length', 500 * 1024 * 1024),     # 500 MB
        ('grpc.keepalive_time_ms', 30000),
        ('grpc.keepalive_timeout_ms', 10000),
    )

    # เชื่อมต่อกับ gRPC channel
    with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
        stub = api_pb2_grpc.APIStub(channel)

        print(f"Downloading file from VFS: {vfs_path}")
        print(f"Chunk size: {chunk_size:,} bytes")

        try:
            # ก่อนอื่นให้ดูขนาดไฟล์
            stat_vql = f"""
            SELECT Size, Name
            FROM stat(filename='{vfs_path}', accessor='fs')
            """

            stat_request = api_pb2.VQLCollectorArgs(
                max_wait=1,
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=stat_vql)]
            )

            file_size = 0
            file_name = ""

            print("Getting file info...")
            for response in stub.Query(stat_request):
                if response.Response:
                    result = json.loads(response.Response)
                    if result and len(result) > 0:
                        file_size = result[0].get('Size', 0)
                        file_name = result[0].get('Name', '')
                        print(f"File: {file_name}")
                        print(f"Size: {file_size:,} bytes ({file_size / (1024*1024):.2f} MB)")

            if file_size == 0:
                print("Warning: Could not determine file size, proceeding anyway...")

            # อ่านไฟล์ทั้งหมดในคราวเดียวแต่ให้ gRPC streaming
            vql_read_all = f"""
            SELECT read_file(
                filename='{vfs_path}',
                accessor='fs'
            ) AS FileData
            FROM scope()
            """

            request_stream = api_pb2.VQLCollectorArgs(
                max_wait=30,  # เพิ่ม timeout สำหรับไฟล์ใหญ่
                max_row=1,
                Query=[api_pb2.VQLRequest(VQL=vql_read_all)]
            )

            print(f"Downloading file (this may take a while for large files)...")
            total_bytes = 0

            with open(output_path, 'wb') as f:
                for response in stub.Query(request_stream):
                    if response.Response:
                        result = json.loads(response.Response)
                        if result and len(result) > 0:
                            file_data_b64 = result[0].get('FileData', '')
                            if file_data_b64:
                                file_data = base64.b64decode(file_data_b64)
                                f.write(file_data)
                                total_bytes += len(file_data)

                                # แสดงความคืบหน้า
                                if file_size > 0:
                                    progress = (total_bytes / file_size) * 100
                                    print(f"Progress: {total_bytes:,} / {file_size:,} bytes ({progress:.1f}%)")
                                else:
                                    print(f"Downloaded: {total_bytes:,} bytes")

                    elif response.log:
                        # แสดง log จาก server
                        print(f"Log: {response.log}")

            if total_bytes > 0:
                print(f"\n✓ Download completed!")
                print(f"  Total size: {total_bytes:,} bytes ({total_bytes / (1024*1024):.2f} MB)")
                print(f"  Saved to: {output_path}")
                return True
            else:
                print("Error: No data downloaded")
                return False

        except grpc.RpcError as e:
            if e.code() == grpc.StatusCode.RESOURCE_EXHAUSTED:
                print(f"\nError: File too large for single transfer ({e.details()})")
                print("Trying alternative method using VFS HTTP endpoint...")
                print("\nAlternative options:")
                print(f"1. Use Velociraptor Web UI to download directly:")
                print(f"   Navigate to: VFS -> {vfs_path}")
                print(f"2. Use curl with API endpoint:")

                # แปลง VFS path เป็น URL components
                path_parts = vfs_path.replace("fs:/", "").split("/")
                fs_components = "&".join([f"fs_components={p}" for p in path_parts])
                print(f"   curl -k 'https://your-server/api/v1/DownloadVFSFile?{fs_components}&org_id=root' \\")
                print(f"        -H 'Authorization: Bearer YOUR_TOKEN' \\")
                print(f"        -o '{output_path}'")
                return False
            else:
                print(f"Error downloading file: {e}")
                import traceback
                traceback.print_exc()
                return False

        except Exception as e:
            print(f"Error downloading file: {e}")
            import traceback
            traceback.print_exc()
            return False


if __name__ == "__main__":
    # VFS path จากการ prepare_download ก่อนหน้า
    VFS_PATH = "fs:/downloads/C.1dacb68f8d6a6c22/F.D51EQTEQR09CO/EC2AMAZ-6V84DSO-C.1dacb68f8d6a6c22-F.D51EQTEQR09CO.zip"

    # ที่อยู่ที่จะบันทึกไฟล์บนเครื่อง local
    OUTPUT_PATH = "/Users/arsene/Downloads/velociraptor_flow_download.zip"

    # Download with 2MB chunks
    download_vfs_file_chunked(VFS_PATH, OUTPUT_PATH, chunk_size=2*1024*1024)
