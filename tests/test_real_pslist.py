#!/usr/bin/env python3
"""
ทดสอบการวิเคราะห์ high risk processes จากข้อมูล pslist จริง
"""

import json
from typing import List, Dict, Any
import sys
import os

# เพิ่ม path สำหรับ import velociraptor_agent
sys.path.append('/Users/arsene/code/consolidate_web/velociraptor_agent')
from velociraptor_agent import analyze_high_risk_processes, display_high_risk_processes_terminal

def create_real_pslist_data():
    """
    สร้างข้อมูล pslist จากข้อมูลจริงที่ผู้ใช้ให้มา
    """
    processes = [
        {
            "Pid": 4,
            "Ppid": 0,
            "TokenIsElevated": True,
            "Name": "System",
            "Exe": "",
            "CommandLine": "",
            "Username": "NT AUTHORITY\\SYSTEM",
            "Authenticode.Trusted": None,
            "Hash.MD5": "d41d8cd98f00b204e9800998ecf8427e",
            "Hash.SHA1": "da39a3ee5e6b4b0d3255bfef95601890afd80709",
            "Hash.SHA256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        },
        {
            "Pid": 256,
            "Ppid": 4,
            "TokenIsElevated": True,
            "Name": "smss.exe",
            "Exe": "C:\\Windows\\System32\\smss.exe",
            "CommandLine": "\\SystemRoot\\System32\\smss.exe",
            "Username": "NT AUTHORITY\\SYSTEM",
            "Authenticode.Trusted": "trusted",
            "Hash.MD5": "ef48ad783a759a092bd0b0e4cb907f6d",
            "Hash.SHA1": "311ea1acf49ef447bd565dc8cac3c23d6901846a",
            "Hash.SHA256": "fe1b4be45147db3b22cb22080cbda05bdff0dde2124ca7231244908a64dcf6d9"
        },
        # High Risk Process!
        {
            "Pid": 1900,
            "Ppid": 2344,
            "TokenIsElevated": True,
            "Name": "sysinfo.exe",
            "Exe": "C:\\Users\\Administrator\\Downloads\\sysinfo.exe",
            "CommandLine": "\"C:\\Users\\Administrator\\Downloads\\sysinfo.exe\" ",
            "Username": "EC2AMAZ-6V84DSO\\Administrator",
            "Authenticode.Trusted": "untrusted",
            "Hash.MD5": "35dfa6dbfaeae44d7964fadba28fc9e0",
            "Hash.SHA1": "9a6439d014d4d8c6ebc0510768b8a6faddec20d2",
            "Hash.SHA256": "9c9e6c54eb9686f0c1264a96c6b567eeca1b9f9d641cdb746b522ba5b02c5f61"
        },
        # Normal trusted process
        {
            "Pid": 2024,
            "Ppid": 548,
            "TokenIsElevated": True,
            "Name": "Velociraptor.exe",
            "Exe": "C:\\Program Files\\Velociraptor\\Velociraptor.exe",
            "CommandLine": "\"C:\\Program Files\\Velociraptor\\Velociraptor.exe\" service run",
            "Username": "NT AUTHORITY\\SYSTEM",
            "Authenticode.Trusted": "trusted",
            "Hash.MD5": "89db979bc4e798e37f16bcb942bf484b",
            "Hash.SHA1": "63a6d9fdef8891b384778322f86422f93d7a1d0d",
            "Hash.SHA256": "76a23342d61554d23ffa282db0b009d6f08a0b594f28fd63fa2efb5877fd276e"
        }
    ]
    
    # แปลง processes เป็นรูปแบบที่ velociraptor_agent คาดหวัง
    content = []
    for process in processes:
        content.append({
            'text': json.dumps(process)
        })
    
    return {
        'content': content
    }

def test_with_real_data():
    """
    ทดสอบด้วยข้อมูลจริง
    """
    print("🔍 Testing High Risk Process Detection with Real Data")
    print("=" * 70)
    
    # สร้างข้อมูล pslist จากข้อมูลจริง
    pslist_result = create_real_pslist_data()
    
    print("📊 Analyzing processes...")
    print(f"Total processes to analyze: {len(pslist_result['content'])}")
    
    # ตรวจสอบแต่ละ process
    print("\n🔍 Process Analysis:")
    for i, content_item in enumerate(pslist_result['content'], 1):
        process_data = json.loads(content_item['text'])
        
        is_elevated = process_data.get('TokenIsElevated', False)
        is_trusted = process_data.get('Authenticode.Trusted', 'untrusted')
        sha1_hash = process_data.get('Hash.SHA1', '')
        
        print(f"\n[{i}] {process_data.get('Name', 'Unknown')}")
        print(f"    PID: {process_data.get('Pid', 'N/A')}")
        print(f"    Elevated: {is_elevated}")
        print(f"    Trusted: {is_trusted}")
        print(f"    Has SHA1: {bool(sha1_hash)}")
        
        # ตรวจสอบเงื่อนไข High Risk
        is_high_risk = is_elevated and is_trusted != 'trusted' and sha1_hash
        print(f"    🚨 HIGH RISK: {is_high_risk}")
        
        if is_high_risk:
            print(f"    ⚠️  CRITERIA MET:")
            print(f"        ✓ Elevated: {is_elevated}")
            print(f"        ✓ Not Trusted: {is_trusted != 'trusted'} (value: '{is_trusted}')")
            print(f"        ✓ Has SHA1: {bool(sha1_hash)}")
    
    print(f"\n{'='*70}")
    print("🔍 Running analyze_high_risk_processes function...")
    
    # รันฟังก์ชันวิเคราะห์
    high_risk_processes = analyze_high_risk_processes(pslist_result)
    print(f"📊 High risk processes found: {len(high_risk_processes)}")
    
    # แสดงผลใน Terminal
    display_high_risk_processes_terminal(high_risk_processes, print_details=True)
    
    if len(high_risk_processes) > 0:
        print("✅ SUCCESS: High risk processes detected and displayed correctly!")
        
        # แสดงรายละเอียดเพิ่มเติม
        print(f"\n📋 Details of detected high risk processes:")
        for i, process in enumerate(high_risk_processes, 1):
            print(f"  [{i}] {process.get('name')} (PID: {process.get('pid')})")
            print(f"      Path: {process.get('exe')}")
            print(f"      SHA1: {process.get('sha1')}")
    else:
        print("❌ ERROR: No high risk processes detected!")
        print("This suggests there might be an issue with the detection logic.")
    
    return high_risk_processes

if __name__ == "__main__":
    test_with_real_data()