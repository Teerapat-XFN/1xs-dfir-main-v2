# orchestrator_agent.py
import anthropic
import json
import os
import sys
from tool_connectors import run_volatility_command, run_velociraptor_command
from specialist_agents import get_volatility_command_from_prompt, get_velociraptor_command_from_prompt

# --- ตั้งค่า Client ---
try:
    client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))
    print(os.environ.get("ANTHROPIC_API_KEY"))
except TypeError:
    print("!!![CRITICAL ERROR] กรุณาตั้งค่า ANTHROPIC_API_KEY environment variable ก่อนใช้งาน")
    sys.exit(1) # ออกจากโปรแกรมทันทีถ้าไม่มี Key


def choose_specialist_agent(user_prompt: str) -> str:
    """
    Orchestrator AI: ตัดสินใจว่าจะใช้ 'volatility' หรือ 'velociraptor'
    """
    system_prompt = """
    คุณคือ AI Orchestrator ที่มีประสิทธิภาพ หน้าที่ของคุณคือวิเคราะห์คำขอของผู้ใช้และตัดสินใจว่าควรส่งต่อให้ทีมใด
    - ถ้าคำขอเกี่ยวกับการวิเคราะห์ 'หน่วยความจำ' (memory), 'memory dump', 'process list', 'network connections from dump', 'services from dump' ให้ตอบว่า 'volatility'
    - ถ้าคำขอเกี่ยวกับการค้นหา 'ไฟล์' (file), 'registry', 'event logs', 'MFT', หรือการดำเนินการบนเครื่องที่กำลังทำงาน (live system) ให้ตอบว่า 'velociraptor'
    - ตอบกลับด้วยคำเดียวเท่านั้น: 'volatility' หรือ 'velociraptor'
    """
    message = client.messages.create(
        model="claude-3-haiku-20240307", # ใช้ Haiku ที่เร็วและถูกกว่าสำหรับงานตัดสินใจง่ายๆ นี้
        max_tokens=10,
        system=system_prompt,
        messages=[{"role": "user", "content": user_prompt}]
    )
    decision = message.content[0].text.strip().lower()
    return decision


def main_workflow(user_prompt: str):
    """
    กระบวนการทำงานหลักทั้งหมด
    """
    print(f"--- เริ่มกระบวนการสำหรับ Prompt: '{user_prompt}' ---")

    # 1. Orchestrator ตัดสินใจ
    chosen_agent = choose_specialist_agent(user_prompt)
    print(f"Orchestrator ตัดสินใจเลือก: '{chosen_agent}'")

    command_details = None
    result = None

    # 2. ส่งต่อให้ Specialist Agent ที่เหมาะสม
    if chosen_agent == "volatility":
        print("กำลังส่งต่อให้ Volatility Specialist Agent...")
        command_details = get_volatility_command_from_prompt(user_prompt)
        print(f"Volatility Specialist สร้างคอมมานด์: {command_details}")
        if command_details:
            result = run_volatility_command(
                plugin=command_details['command'],
                target=command_details['target'],
                params=command_details['params']
            )

    elif chosen_agent == "velociraptor":
        print("กำลังส่งต่อให้ Velociraptor Specialist Agent...")
        command_details = get_velociraptor_command_from_prompt(user_prompt)
        print(f"Velociraptor Specialist สร้างคอมมานด์: {command_details}")
        if command_details:
            result = run_velociraptor_command(
                artifact=command_details['command'],
                target=command_details['target'],
                params=command_details['params']
            )

    else:
        print(f"Orchestrator ไม่สามารถตัดสินใจได้จากคำว่า '{chosen_agent}'")
        return

    # 3. แสดงผลลัพธ์สุดท้าย
    print("\n--- ผลลัพธ์สุดท้าย ---")
    if result:
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        print("ไม่สามารถดำเนินการหรือดึงผลลัพธ์ได้")
    print("-" * 25)


# --- เริ่มการทำงานของ Agent ---
if __name__ == "__main__":
    # ตัวอย่างการใช้งาน
    prompt1 = "ขอ process list และ network connection จาก memory dump ของเครื่อง web-server-01"
    main_workflow(prompt1)

    print("\n" + "="*50 + "\n")

    prompt2 = "ค้นหาไฟล์ชื่อ credentials.txt ทั้งหมดในไดรฟ์ C: ของเครื่อง DC01"
    main_workflow(prompt2)