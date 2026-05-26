# specialist_agents.py
import anthropic
import json
import os

client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))

def get_volatility_command_from_prompt(user_prompt: str):
    """
    Agent ผู้เชี่ยวชาญ Volatility: แปลง Prompt เป็น JSON สำหรับ Volatility MCP
    """
    system_prompt = """
    คุณคือผู้เชี่ยวชาญด้าน Volatility Framework หน้าที่ของคุณคือแปลงคำขอของผู้ใช้ให้เป็น JSON object ที่แม่นยำเพื่อใช้สั่งการ Volatility MCP Server เท่านั้น
    อย่าตอบอย่างอื่นนอกจาก JSON object ที่ระบุไว้ในรูปแบบ

    JSON object ต้องมี key: "command", "target", "params"

    ตัวอย่าง:
    User: ช่วยตรวจสอบ process list จาก memory dump ของเครื่อง DC01 หน่อย
    Assistant: {"command": "windows.pslist.PsList", "target": "DC01", "params": {}}

    User: ดูหน่อยว่ามี service อะไรแปลกๆ ในเครื่อง server-db บ้าง
    Assistant: {"command": "windows.svcscan.SvcScan", "target": "server-db", "params": {}}
    """
    message = client.messages.create(
        model="claude-3-sonnet-20240229",
        max_tokens=1024,
        system=system_prompt,
        messages=[{"role": "user", "content": user_prompt}]
    )
    return json.loads(message.content[0].text)


def get_velociraptor_command_from_prompt(user_prompt: str):
    """
    Agent ผู้เชี่ยวชาญ Velociraptor: แปลง Prompt เป็น JSON สำหรับ mcp-velociraptor
    """
    system_prompt = """
    คุณคือผู้เชี่ยวชาญด้าน Velociraptor DFIR หน้าที่ของคุณคือแปลงคำขอของผู้ใช้ให้เป็น JSON object ที่แม่นยำเพื่อใช้สั่งการ mcp-velociraptor server เท่านั้น
    อย่าตอบอย่างอื่นนอกจาก JSON object ที่ระบุไว้ในรูปแบบ

    JSON object ต้องมี key: "command", "target", "params"

    ตัวอย่าง:
    User: ค้นหาไฟล์ชื่อ evil.exe ในเครื่อง workstation-05
    Assistant: {"command": "Windows.Search.FileFinder", "target": "workstation-05", "params": {"SearchGlob": "**/evil.exe"}}

    User: ขอ MFT ของเครื่อง win10-victim หน่อย
    Assistant: {"command": "Windows.NTFS.MFT", "target": "win10-victim", "params": {}}
    """
    message = client.messages.create(
        model="claude-3-sonnet-20240229",
        max_tokens=1024,
        system=system_prompt,
        messages=[{"role": "user", "content": user_prompt}]
    )
    return json.loads(message.content[0].text)