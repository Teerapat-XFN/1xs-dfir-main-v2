import pyvelociraptor
from pyvelociraptor import api_pb2
from pyvelociraptor import api_pb2_grpc
import grpc

# ตั้งค่าการเชื่อมต่อ
config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def download_vfs_file(vfs_path, output_path):
    """
    Download a file from Velociraptor VFS to local machine using VQL

    Args:
        vfs_path: VFS path (e.g., "fs:/downloads/C.xxx/F.xxx/file.zip")
        output_path: Local path where to save the file
    """
    # Setup SSL credentials
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    options = (
        ('grpc.ssl_target_name_override', "VelociraptorServer",),
        ('grpc.max_receive_message_length', 100 * 1024 * 1024),  # 100 MB
        ('grpc.max_send_message_length', 100 * 1024 * 1024),     # 100 MB
    )

    # เชื่อมต่อกับ gRPC channel
    with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
        stub = api_pb2_grpc.APIStub(channel)

        print(f"Downloading file from VFS: {vfs_path}")

        try:
            # ใช้ VQL query กับ read_file() เพื่ออ่านไฟล์และ encode เป็น base64
            vql = f"""
            SELECT upload(
                accessor='fs',
                file='{vfs_path}'
            ) AS Upload
            FROM scope()
            """

            print(f"VQL Query: {vql}")

            # สร้าง VQL request
            request = api_pb2.VQLCollectorArgs(
                max_wait=1,
                max_row=100,
                Query=[api_pb2.VQLRequest(
                    VQL=vql,
                )]
            )

            # Execute VQL query
            file_data = b""
            import json
            import base64

            for response in stub.Query(request):
                if response.Response:
                    result = json.loads(response.Response)
                    print(f"Response: {result}")

                    # อ่านไฟล์แบบ streaming ด้วย VQL
                    # ใช้วิธีอื่น: อ่าน VFS file path โดยตรง
                    break

            # วิธีที่ 2: ใช้ VQL อ่านไฟล์ทีละ chunk
            vql_read = f"""
            SELECT read_file(
                filename='{vfs_path}',
                accessor='fs'
            ) AS FileData
            FROM scope()
            """

            request2 = api_pb2.VQLCollectorArgs(
                max_wait=10,
                max_row=1,
                Query=[api_pb2.VQLRequest(
                    VQL=vql_read,
                )]
            )

            print(f"Reading file with VQL...")
            for response in stub.Query(request2):
                if response.Response:
                    result = json.loads(response.Response)
                    if result and len(result) > 0:
                        # FileData จะเป็น base64 encoded
                        file_data_b64 = result[0].get('FileData', '')
                        if file_data_b64:
                            file_data = base64.b64decode(file_data_b64)
                            print(f"Downloaded {len(file_data):,} bytes")
                elif response.log:
                    print(f"Log: {response.log}")

            if file_data:
                # บันทึกไฟล์
                with open(output_path, 'wb') as f:
                    f.write(file_data)

                print(f"\n✓ Download completed!")
                print(f"  File size: {len(file_data):,} bytes")
                print(f"  Saved to: {output_path}")
                return True
            else:
                print("Error: No data received")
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

    download_vfs_file(VFS_PATH, OUTPUT_PATH)
