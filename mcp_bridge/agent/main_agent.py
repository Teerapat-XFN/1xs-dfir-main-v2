# main_agent.py
import anthropic
import json
import os
from tool_connectors import run_volatility_command, run_velociraptor_command

# --- ตั้งค่า Claude API Key ---
# แนะนำให้ตั้งค่าผ่าน Environment Variable เพื่อความปลอดภัย
# ใน Terminal: export ANTHROPIC_API_KEY="YOUR_CLAUDE_API_KEY"
try:
    client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))
except TypeError:
    print("!!![Error] กรุณาตั้งค่า ANTHROPIC_API_KEY environment variable")
    client = None


def get_intent_from_claude(user_prompt: str):
    """
    ใช้ Claude API เพื่อวิเคราะห์เจตนาและดึงข้อมูลจากคำสั่งของผู้ใช้
    และบังคับให้ผลลัพธ์เป็น JSON ที่ถูกต้อง
    """
    if not client:
        raise Exception("Anthropic client ไม่ได้ถูกตั้งค่าอย่างถูกต้อง")

    # Prompt ที่ออกแบบมาสำหรับ Claude เพื่อให้ได้ผลลัพธ์เป็น JSON
    system_prompt = """
    คุณคือผู้เชี่ยวชาญด้าน Digital Forensics หน้าที่ของคุณคือการแปลงคำขอของผู้ใช้ให้เป็น JSON object ที่แม่นยำ
    เพื่อใช้สั่งการเครื่องมือวิเคราะห์ อย่าตอบอย่างอื่นนอกจาก JSON object ที่ระบุไว้ในรูปแบบเท่านั้น

    JSON object ต้องมี key ดังนี้:
    - "tool": "volatility" หรือ "velociraptor"
    - "command": ชื่อ plugin ของ Volatility หรือ artifact ของ Velociraptor ที่เจาะจง
    - "target": ชื่อเครื่องเป้าหมายที่ดึงมาจากคำขอ
    - "params": พารามิเตอร์เพิ่มเติมในรูปแบบ object (ถ้ามี)

    ตัวอย่าง:
    User: ช่วยตรวจสอบ process list จาก memory dump ของเครื่อง DC01 หน่อย
    Assistant: {"tool": "volatility", "command": "windows.pslist.PsList", "target": "DC01", "params": {}}

    User: ค้นหาไฟล์ชื่อ evil.exe ในเครื่อง workstation-05
    Assistant: {"tool": "velociraptor", "command": "Windows.Search.FileFinder", "target": "workstation-05", "params": {"SearchGlob": "**/evil.exe"}}

    User: ดูหน่อยว่ามี service อะไรแปลกๆ ในเครื่อง server-db บ้าง
    Assistant: {"tool": "volatility", "command": "windows.svcscan.SvcScan", "target": "server-db", "params": {}}
    """

    try:
        message = client.messages.create(
            model="claude-3-opus-20240229", # หรือใช้รุ่นอื่นเช่น claude-3-sonnet-20240229
            max_tokens=1024,
            system=system_prompt,
            messages=[
                {"role": "user", "content": user_prompt}
            ]
        )
        # Claude API จะคืนค่า content มาเป็น list เราจึงเลือก text block แรก
        json_output = message.content[0].text
        return json.loads(json_output)
    except Exception as e:
        print(f"เกิดข้อผิดพลาดในการเรียก Claude API: {e}")
        return {"tool": "unknown", "command": "", "target": "", "params": {}}

def process_user_command(user_prompt):
    """
    ฟังก์ชันหลักในการประมวลผลคำสั่ง
    """
    print(f"ได้รับคำสั่ง: '{user_prompt}'")

    # 1. วิเคราะห์เจตนาด้วย Claude
    intent = get_intent_from_claude(user_prompt)
    print(f"Claude วิเคราะห์เจตนาได้: {intent}")

    if not intent or intent.get("tool") == "unknown":
        print("ไม่สามารถเข้าใจคำสั่งได้ หรือเกิดข้อผิดพลาดในการวิเคราะห์")
        return

    # 2. เรียกใช้เครื่องมือที่เหมาะสม
    result = None
    if intent["tool"] == "volatility":
        result = run_volatility_command(
            target=intent["target"],
            plugin=intent["command"],
            params=intent["params"]
        )
    elif intent["tool"] == "velociraptor":
        result = run_velociraptor_command(
            target=intent["target"],
            artifact=intent["command"],
            params=intent["params"]
        )

    # 3. แสดงผลลัพธ์
    print("\n--- ผลลัพธ์ ---")
    if result:
        # ใช้ ensure_ascii=False เพื่อให้แสดงผลภาษาไทยได้ถูกต้องใน JSON
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        print("ไม่ได้รับผลลัพธ์")


# --- เริ่มการทำงานของ Agent ---
if __name__ == "__main__":
    if not client:
        exit()

    # ตัวอย่างการรับคำสั่ง
    command1 = "ช่วยตรวจสอบ process list จาก memory dump ของเครื่อง DC01 หน่อย"
    process_user_command(command1)

    print("\n" + "="*50 + "\n")

    command2 = "ค้นหาไฟล์ทั้งหมดที่มีนามสกุล .log ที่ถูกแก้ไขใน 24 ชั่วโมงล่าสุดบนเครื่อง workstation-05"
    # นี่เป็นตัวอย่างคำสั่งที่ซับซ้อนขึ้น Claude ควรจะสามารถแปลงเป็น Artifact ที่ถูกต้องได้
    # สมมติว่า Velociraptor มี Artifact ที่รับ parameter แบบนี้ได้
    # ผลที่คาดหวัง: {"tool": "velociraptor", "command": "Generic.Utils.Search", "target": "workstation-05", "params": {"glob": "*.log", "age": "-24h"}}
    process_user_command(command2)