#!/usr/bin/env python3
"""
ทดสอบการตรวจสอบ high risk processes จาก user directories
"""

import json
from typing import List, Dict, Any
import sys
import os

# เพิ่ม path สำหรับ import velociraptor_agent
sys.path.append('/Users/arsene/code/consolidate_web/velociraptor_agent')
from velociraptor_agent import analyze_high_risk_processes, display_high_risk_processes_terminal

def test_user_directory_processes():
    """
    ทดสอบ processes ที่รันจาก C:\\Users directory
    """
    print("🔍 Testing User Directory High Risk Process Detection")
    print("=" * 70)
    
    # ข้อมูลทดสอบ: processes ที่รันจาก C:\Users 
    processes = [
        # Normal trusted system process
        {
            "Pid": 1000,
            "Ppid": 548,
            "TokenIsElevated": True,
            "Name": "svchost.exe",
            "Exe": "C:\\Windows\\System32\\svchost.exe",
            "CommandLine": "svchost.exe -k netsvcs",
            "Username": "NT AUTHORITY\\SYSTEM",
            "Authenticode.Trusted": "trusted",
            "Hash.MD5": "trusted_hash",
            "Hash.SHA1": "trusted_sha1_hash_12345678",
            "Hash.SHA256": "trusted_sha256_hash"
        },
        # High Risk: Elevated process from C:\Users (even if trusted)
        {
            "Pid": 2000,
            "Ppid": 1500,
            "TokenIsElevated": True,
            "Name": "malware.exe",
            "Exe": "C:\\Users\\Administrator\\Desktop\\malware.exe",
            "CommandLine": "\"C:\\Users\\Administrator\\Desktop\\malware.exe\" --payload",
            "Username": "EC2AMAZ-6V84DSO\\Administrator",
            "Authenticode.Trusted": "trusted",  # Even if trusted, still suspicious from Users folder
            "Hash.MD5": "malware_md5_hash",
            "Hash.SHA1": "malware_sha1_hash_87654321",
            "Hash.SHA256": "malware_sha256_hash"
        },
        # High Risk: Elevated + Untrusted
        {
            "Pid": 3000,
            "Ppid": 1500,
            "TokenIsElevated": True,
            "Name": "suspicious.exe",
            "Exe": "C:\\Users\\victim\\Downloads\\suspicious.exe",
            "CommandLine": "\"C:\\Users\\victim\\Downloads\\suspicious.exe\" -stealth",
            "Username": "DESKTOP-ABC123\\victim",
            "Authenticode.Trusted": "untrusted",
            "Hash.MD5": "suspicious_md5_hash",
            "Hash.SHA1": "suspicious_sha1_hash_11111111",
            "Hash.SHA256": "suspicious_sha256_hash"
        },
        # High Risk: From C:\Temp
        {
            "Pid": 4000,
            "Ppid": 1500,
            "TokenIsElevated": True,
            "Name": "backdoor.exe",
            "Exe": "C:\\Temp\\backdoor.exe",
            "CommandLine": "\"C:\\Temp\\backdoor.exe\" --listen 4444",
            "Username": "NT AUTHORITY\\SYSTEM",
            "Authenticode.Trusted": "trusted",  # Even trusted is suspicious from temp
            "Hash.MD5": "backdoor_md5_hash",
            "Hash.SHA1": "backdoor_sha1_hash_22222222",
            "Hash.SHA256": "backdoor_sha256_hash"
        },
        # NOT High Risk: Not elevated from user dir
        {
            "Pid": 5000,
            "Ppid": 1500,
            "TokenIsElevated": False,
            "Name": "notepad.exe",
            "Exe": "C:\\Users\\Administrator\\Desktop\\notepad.exe",
            "CommandLine": "\"C:\\Users\\Administrator\\Desktop\\notepad.exe\"",
            "Username": "EC2AMAZ-6V84DSO\\Administrator",
            "Authenticode.Trusted": "trusted",
            "Hash.MD5": "notepad_md5_hash",
            "Hash.SHA1": "notepad_sha1_hash_33333333",
            "Hash.SHA256": "notepad_sha256_hash"
        }
    ]
    
    # แปลง processes เป็นรูปแบบที่ velociraptor_agent คาดหวัง
    content = []
    for process in processes:
        content.append({
            'text': json.dumps(process)
        })
    
    pslist_result = {
        'content': content
    }
    
    print("📊 Analyzing processes...")
    print(f"Total processes to analyze: {len(pslist_result['content'])}")
    
    # ตรวจสอบแต่ละ process
    print("\n🔍 Process Analysis:")
    for i, content_item in enumerate(pslist_result['content'], 1):
        process_data = json.loads(content_item['text'])
        
        is_elevated = process_data.get('TokenIsElevated', False)
        is_trusted = process_data.get('Authenticode.Trusted', 'untrusted')
        exe_path = process_data.get('Exe', '')
        sha1_hash = process_data.get('Hash.SHA1', '')
        
        print(f"\n[{i}] {process_data.get('Name', 'Unknown')}")
        print(f"    PID: {process_data.get('Pid', 'N/A')}")
        print(f"    Elevated: {is_elevated}")
        print(f"    Trusted: {is_trusted}")
        print(f"    Path: {exe_path}")
        print(f"    Has SHA1: {bool(sha1_hash)}")
        
        # ตรวจสอบเงื่อนไข suspicious
        is_suspicious = (
            is_trusted == "untrusted" or 
            exe_path.startswith("C:\\Users") or
            exe_path.startswith("C:\\Temp")
        )
        
        is_high_risk = is_elevated and is_suspicious and sha1_hash
        print(f"    🚨 SUSPICIOUS: {is_suspicious}")
        print(f"    🚨 HIGH RISK: {is_high_risk}")
        
        if is_high_risk:
            print(f"    ⚠️  CRITERIA MET:")
            print(f"        ✓ Elevated: {is_elevated}")
            print(f"        ✓ Suspicious: {is_suspicious}")
            print(f"        ✓ Has SHA1: {bool(sha1_hash)}")
            if is_trusted == "untrusted":
                print(f"          - Untrusted signature")
            if exe_path.startswith("C:\\Users"):
                print(f"          - Running from user directory")
            if exe_path.startswith("C:\\Temp"):
                print(f"          - Running from temp directory")
    
    print(f"\n{'='*70}")
    print("🔍 Running analyze_high_risk_processes function...")
    
    # รันฟังก์ชันวิเคราะห์
    high_risk_processes = analyze_high_risk_processes(pslist_result)
    print(f"📊 High risk processes found: {len(high_risk_processes)}")
    
    # แสดงผลใน Terminal
    display_high_risk_processes_terminal(high_risk_processes, print_details=True)
    
    if len(high_risk_processes) > 0:
        print("✅ SUCCESS: High risk processes detected correctly!")
        expected_high_risk = ["malware.exe", "suspicious.exe", "backdoor.exe"]
        detected_names = [p.get('name') for p in high_risk_processes]
        
        print(f"\n📋 Expected: {expected_high_risk}")
        print(f"📋 Detected: {detected_names}")
        
        # ตรวจสอบว่าจับได้ครบหรือไม่
        missing = set(expected_high_risk) - set(detected_names)
        if missing:
            print(f"❌ MISSING: {list(missing)}")
        else:
            print("✅ All expected high-risk processes detected!")
            
    else:
        print("❌ ERROR: No high risk processes detected!")
    
    return high_risk_processes

if __name__ == "__main__":
    test_user_directory_processes()