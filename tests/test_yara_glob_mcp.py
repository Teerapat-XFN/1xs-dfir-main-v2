import asyncio
import os
from mcp import StdioServerParameters, ClientSession
from mcp.client.stdio import stdio_client

# กำหนด path MCP server script และ environment
PYTHON_PATH = "/Users/arsene/code/velociraptor/env312/bin/python"
SERVER_SCRIPT = "/Users/arsene/code/velociraptor/mcp-velociraptor/mcp_velociraptor_bridge.py"
WORKING_DIR = "/Users/arsene/code/velociraptor/mcp-velociraptor"

# ฟังก์ชันช่วยดึง content จาก MCP response
def extract_mcp_content(mcp_result):
    if (mcp_result and 
        hasattr(mcp_result, 'content') and 
        mcp_result.content and 
        len(mcp_result.content) > 0 and
        hasattr(mcp_result.content[0], 'text')):
        return mcp_result.content[0].text
    return None

CLIENT_ID = "C.1dacb68f8d6a6c22"  # เปลี่ยนเป็น client_id จริง
PATH_GLOB = "C:/Users/**/*"
YARA_RULE = r"""
rule detect_eicar
{
    meta:
        description = "Detects EICAR antivirus test string"
        author = "Steven"
        date = "2025-06-28"

    strings:

        $eicar = "X5O!P%@AP[4\\\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
        $eicar_hex = { 58 35 4f 21 50 25 40 41 50 5b 34 5c 50 5a 58 35 
                    34 28 50 2a 29 37 43 43 29 37 7d 45 49 43 41 
                    52 2d 53 54 41 4e 44 41 52 44 2d 41 4e 54 49 56 
                    49 52 55 53 2d 54 45 53 54 2d 46 49 4c 45 21 24 
                    48 2b 48 2a 0a}

    condition:
        any of($*)
}
"""

async def main():
    print("เชื่อมต่อ MCP server ด้วย stdio_client...")
    server_params = StdioServerParameters(
        command=PYTHON_PATH,
        args=[SERVER_SCRIPT],
        env={},
        cwd=WORKING_DIR
    )
    async with stdio_client(server_params) as streams:
        async with ClientSession(*streams) as session:
            await session.initialize()
            print("เชื่อมต่อสำเร็จ! เรียกใช้งาน generic_detection_yara_glob...")
            params = {
                "client_id": CLIENT_ID,
                "PathGlob": PATH_GLOB,
                "YaraRule": YARA_RULE,
                "NumberOfHits": 2,
                "ContextBytes": 0,
                "UploadHits": False
            }
            result = await session.call_tool("generic_detection_yara_glob", params)
            print("\n=== ผลลัพธ์ที่ได้จาก Velociraptor ===")
            print(extract_mcp_content(result))

if __name__ == "__main__":
    asyncio.run(main()) 