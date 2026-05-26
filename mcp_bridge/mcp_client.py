# multi_client.py
import asyncio
from typing import Optional, Dict, List
from mcp.client.session import ClientSession
from mcp.client.stdio import stdio_client

class ServerConnection:
    """
    คลาสสำหรับจัดการการเชื่อมต่อแต่ละ Server
    """
    def __init__(self, name: str, command: List[str]):
        self.name = name
        self.command = command
        self.session: Optional[ClientSession] = None
        self.task: Optional[asyncio.Task] = None

    async def connect(self):
        """สร้างการเชื่อมต่อกับ Server และเก็บ Session ไว้"""
        print(f"กำลังเชื่อมต่อกับ Server '{self.name}'...")
        try:
            # เราต้องเปิด context และเก็บ session กับ __aexit__ เอาไว้
            self.context_manager = stdio_client(self.command)
            self.session = await self.context_manager.__aenter__()
            print(f"✅ เชื่อมต่อ '{self.name}' สำเร็จ!")
            return True
        except Exception as e:
            print(f"❌ ไม่สามารถเชื่อมต่อกับ '{self.name}': {e}")
            return False

    async def disconnect(self):
        """ปิดการเชื่อมต่อกับ Server"""
        if self.context_manager:
            print(f"กำลังตัดการเชื่อมต่อจาก '{self.name}'...")
            await self.context_manager.__aexit__(None, None, None)
            self.session = None
            print(f"🔌 ตัดการเชื่อมต่อ '{self.name}' แล้ว")


class MultiServerMCPClient:
    """
    Client ที่สามารถจัดการการเชื่อมต่อกับ MCP Server ได้หลายตัว
    """
    def __init__(self):
        self.servers: Dict[str, ServerConnection] = {}

    async def add_server(self, name: str, command: List[str]):
        """เพิ่มและเริ่มต้นการเชื่อมต่อกับ Server ใหม่"""
        if name in self.servers:
            print(f"แจ้งเตือน: Server ชื่อ '{name}' มีอยู่แล้ว")
            return
        
        connection = ServerConnection(name, command)
        if await connection.connect():
            self.servers[name] = connection

    async def remove_server(self, name: str):
        """ตัดการเชื่อมต่อและลบ Server ออกจากรายการ"""
        if name in self.servers:
            connection = self.servers.pop(name)
            await connection.disconnect()
        else:
            print(f"❌ ไม่พบ Server ชื่อ '{name}'")
    
    def list_servers(self):
        """แสดงรายชื่อ Server ที่กำลังเชื่อมต่อ"""
        print("\n🌐 รายชื่อ Server ที่เชื่อมต่ออยู่:")
        if not self.servers:
            print("- ไม่มี -")
        else:
            for name in self.servers.keys():
                print(f"- {name}")
        print("-" * 20)

    async def list_all_tools(self):
        """แสดงรายการ Tools ทั้งหมดจากทุก Server ที่เชื่อมต่อ"""
        print("\n🛠️ Tools ทั้งหมดที่ใช้งานได้:")
        if not self.servers:
            print("- ไม่มี -")
            return

        for name, connection in self.servers.items():
            if connection.session:
                try:
                    tools = await connection.session.list_tools()
                    print(f"\n--- จาก Server: {name} ---")
                    for tool in tools:
                        print(f"  - {tool.function.name}: {tool.function.description}")
                except Exception as e:
                    print(f"  - ไม่สามารถโหลด Tools จาก '{name}': {e}")
        print("-" * 20)
    
    async def call_tool_on_server(self, server_name: str, tool_name: str, args: Dict):
        """เรียกใช้ Tool บน Server ที่ระบุ"""
        if server_name not in self.servers:
            print(f"❌ ไม่พบ Server ชื่อ '{server_name}'")
            return

        connection = self.servers[server_name]
        if not connection.session:
            print(f"❌ Server '{server_name}' ไม่ได้เชื่อมต่ออยู่")
            return
            
        try:
            print(f"กำลังส่งคำสั่ง '{tool_name}' ไปยัง Server '{server_name}'...")
            result = await connection.session.call_tool(tool_name, args)
            print("\n🎉 ผลลัพธ์ที่ได้รับ:")
            print(result.result)
        except Exception as e:
            print(f"❌ เกิดข้อผิดพลาดระหว่างเรียก Tool: {e}")

    async def shutdown(self):
        """ปิดการเชื่อมต่อทั้งหมดเมื่อจบโปรแกรม"""
        print("\nกำลังปิดการเชื่อมต่อทั้งหมด...")
        for name in list(self.servers.keys()):
            await self.remove_server(name)

async def main_loop(client: MultiServerMCPClient):
    """
    Loop หลักสำหรับรับคำสั่งจากผู้ใช้
    """
    print("\nยินดีต้อนรับสู่ Multi-Server MCP Client!")
    print("พิมพ์ 'help' เพื่อดูรายการคำสั่งทั้งหมด")

    while True:
        try:
            cmd_input = input("\n> ").strip()
            if not cmd_input:
                continue

            parts = cmd_input.split()
            command = parts[0].lower()

            if command == "quit":
                break
            elif command == "help":
                print("\n--- คำสั่งที่ใช้ได้ ---")
                print("add <server_name> <python_script_path> - เพิ่ม Server ใหม่ (เช่น: add calc simple_server.py)")
                print("remove <server_name>                   - ลบ Server")
                print("servers                              - แสดงรายชื่อ Server ทั้งหมด")
                print("tools                                - แสดง Tools ทั้งหมดที่มี")
                print("call <server_name> <tool_name> [args]  - เรียกใช้ Tool (เช่น: call calc add 5 3)")
                print("quit                                 - ออกจากโปรแกรม")
                print("--------------------")
            elif command == "add":
                # รูปแบบ: add <name> <script_path>
                await client.add_server(name=parts[1], command=["python", parts[2]])
            elif command == "remove":
                # รูปแบบ: remove <name>
                await client.remove_server(name=parts[1])
            elif command == "servers":
                client.list_servers()
            elif command == "tools":
                await client.list_all_tools()
            elif command == "call":
                # รูปแบบ: call <server_name> <tool_name> [arg1] [arg2] ...
                server_name = parts[1]
                tool_name = parts[2]
                
                # แปลง arguments เป็น dict (ตัวอย่างอย่างง่าย)
                args_list = parts[3:]
                args_dict = {}
                if tool_name == 'add':
                    args_dict = {'a': int(args_list[0]), 'b': int(args_list[1])}
                elif tool_name == 'list_files':
                    # รองรับการไม่ใส่ argument (ใช้ค่า default)
                    args_dict = {'directory': args_list[0] if args_list else '.'}

                await client.call_tool_on_server(server_name, tool_name, args_dict)
            else:
                print("❌ ไม่รู้จักคำสั่ง. พิมพ์ 'help' เพื่อดูรายการคำสั่ง")

        except IndexError:
            print("❌ รูปแบบคำสั่งไม่ถูกต้อง. พิมพ์ 'help' เพื่อดูตัวอย่าง")
        except Exception as e:
            print(f"❌ เกิดข้อผิดพลาดที่ไม่คาดคิด: {e}")

async def main():
    client = MultiServerMCPClient()
    
    # เพิ่ม Server เริ่มต้น 2 ตัว
    await client.add_server("calc", ["python", "simple_server.py"])
    await client.add_server("files", ["python", "file_server.py"])

    await main_loop(client)
    await client.shutdown()

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nได้รับคำสั่งให้ออกจากโปรแกรม...")