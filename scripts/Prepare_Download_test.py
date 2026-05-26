import pyvelociraptor
from pyvelociraptor import api_pb2
from pyvelociraptor import api_pb2_grpc
import grpc

# ตั้งค่าการเชื่อมต่อ (ปกติจะใช้ไฟล์ api.config.yaml ที่ได้จากเซิร์ฟเวอร์)
config = pyvelociraptor.LoadConfigFile("/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml")

def prepare_download(client_id, flow_id):
    # Setup SSL credentials
    creds = grpc.ssl_channel_credentials(
        root_certificates=config["ca_certificate"].encode("utf8"),
        private_key=config["client_private_key"].encode("utf8"),
        certificate_chain=config["client_cert"].encode("utf8"))

    options = (('grpc.ssl_target_name_override', "VelociraptorServer",),)

    # เชื่อมต่อกับ gRPC channel
    with grpc.secure_channel(config["api_connection_string"], creds, options) as channel:
        stub = api_pb2_grpc.APIStub(channel)

        # ใช้ VQL query เพื่อสร้าง download pack (เหมือนกดปุ่ม Prepare Download)
        # create_flow_download() จะสร้างไฟล์ ZIP บน server
        vql = f"""
        SELECT create_flow_download(
            client_id='{client_id}',
            flow_id='{flow_id}',
            wait=TRUE
        ) AS DownloadInfo
        FROM scope()
        """

        print(f"Preparing download for Flow: {flow_id}...")
        print(f"VQL Query: {vql}")

        try:
            # สร้าง VQL request
            request = api_pb2.VQLCollectorArgs(
                max_wait=1,
                max_row=100,
                Query=[api_pb2.VQLRequest(
                    VQL=vql,
                )]
            )

            # Execute VQL query
            for response in stub.Query(request):
                if response.Response:
                    import json
                    result = json.loads(response.Response)
                    print(f"Download prepared successfully!")
                    print(f"Result: {json.dumps(result, indent=2)}")

                    # VFS path ของไฟล์ที่สร้างจะอยู่ใน result
                    if result:
                        print(f"\nDownload file is ready at VFS path")
                        return result
                elif response.log:
                    print(f"Log: {response.log}")

            print("Download preparation completed.")

        except Exception as e:
            print(f"Error: {e}")
            import traceback
            traceback.print_exc()

# แทนค่าด้วยข้อมูลจากหน้าจอของคุณ
CLIENT_ID = "C.1dacb68f8d6a6c22" # ระบุ Client ID ของเครื่องเป้าหมาย
FLOW_ID = "F.D51EQTEQR09CO"  # ID ที่ปรากฏในรูปภาพของคุณ

prepare_download(CLIENT_ID, FLOW_ID)