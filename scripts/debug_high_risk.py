#!/usr/bin/env python3
"""
Script สำหรับ debug ปัญหา high risk processes ไม่แสดงใน terminal
"""

import json
from typing import List, Dict, Any
import sys
import os

# เพิ่ม path สำหรับ import velociraptor_agent
sys.path.append('/Users/arsene/code/consolidate_web/velociraptor_agent')
from velociraptor_agent import analyze_high_risk_processes, display_high_risk_processes_terminal

def debug_pslist_analysis(pslist_file_path: str = None):
    """
    Debug การวิเคราะห์ pslist ผลลัพธ์
    """
    print("🔍 Debug High Risk Process Analysis")
    print("=" * 60)
    
    if pslist_file_path and os.path.exists(pslist_file_path):
        print(f"📂 Loading pslist result from: {pslist_file_path}")
        try:
            with open(pslist_file_path, 'r', encoding='utf-8') as f:
                pslist_result = json.load(f)
        except Exception as e:
            print(f"❌ Error loading file: {e}")
            return
    else:
        print("📝 Using sample data for debugging...")
        # ใช้ข้อมูลตัวอย่างสำหรับ debug
        pslist_result = create_debug_sample_data()
    
    print("\n🔍 Analyzing pslist structure...")
    print(f"📊 Type: {type(pslist_result)}")
    
    if isinstance(pslist_result, dict):
        print(f"📊 Keys: {list(pslist_result.keys())}")
        if 'content' in pslist_result:
            print(f"📊 Content items: {len(pslist_result['content'])}")
        else:
            print("❌ Missing 'content' key in pslist_result")
            return
    else:
        print("❌ pslist_result is not a dictionary")
        return
    
    # Debug แต่ละ content item
    print("\n🔍 Debugging each content item:")
    for i, content_item in enumerate(pslist_result.get('content', [])[:5]):  # แค่ 5 items แรก
        print(f"\n[{i+1}] Content Item:")
        print(f"    Type: {type(content_item)}")
        print(f"    Keys: {list(content_item.keys()) if isinstance(content_item, dict) else 'N/A'}")
        
        if isinstance(content_item, dict) and 'text' in content_item:
            try:
                process_data = json.loads(content_item['text'])
                print(f"    Process Name: {process_data.get('Name', 'N/A')}")
                print(f"    PID: {process_data.get('Pid', 'N/A')}")
                print(f"    TokenIsElevated: {process_data.get('TokenIsElevated', 'N/A')}")
                print(f"    Authenticode.Trusted: {process_data.get('Authenticode.Trusted', 'N/A')}")
                print(f"    SHA1: {process_data.get('Hash.SHA1', 'N/A')}")
                
                # ตรวจสอบเงื่อนไข High Risk
                is_elevated = process_data.get('TokenIsElevated', False)
                is_trusted = process_data.get('Authenticode.Trusted', 'untrusted')
                sha1_hash = process_data.get('Hash.SHA1', '')
                
                is_high_risk = is_elevated and is_trusted != 'trusted' and sha1_hash
                print(f"    🚨 IS HIGH RISK: {is_high_risk}")
                
                if is_high_risk:
                    print(f"    ✓ Elevated: {is_elevated}")
                    print(f"    ✓ Not Trusted: {is_trusted != 'trusted'}")
                    print(f"    ✓ Has SHA1: {bool(sha1_hash)}")
                else:
                    print(f"    ✗ Elevated: {is_elevated}")
                    print(f"    ✗ Not Trusted: {is_trusted != 'trusted'} (value: '{is_trusted}')")
                    print(f"    ✗ Has SHA1: {bool(sha1_hash)}")
                    
            except json.JSONDecodeError as e:
                print(f"    ❌ JSON decode error: {e}")
                print(f"    Raw text: {content_item.get('text', '')[:100]}...")
        else:
            print(f"    ❌ No 'text' key or not a dict")
    
    print(f"\n🔍 Running analyze_high_risk_processes...")
    high_risk_processes = analyze_high_risk_processes(pslist_result)
    print(f"📊 Found {len(high_risk_processes)} high risk processes")
    
    # แสดงผลใน Terminal
    display_high_risk_processes_terminal(high_risk_processes, print_details=True)
    
    return high_risk_processes

def create_debug_sample_data():
    """
    สร้างข้อมูลตัวอย่างสำหรับ debug
    """
    return {
        'content': [
            # High Risk Process 1
            {
                'text': json.dumps({
                    'Pid': 1234,
                    'Name': 'malicious.exe',
                    'Exe': 'C:\\Temp\\malicious.exe',
                    'CommandLine': 'malicious.exe --backdoor',
                    'Username': 'SYSTEM',
                    'TokenIsElevated': True,
                    'Authenticode.Trusted': 'untrusted',
                    'Hash.SHA1': 'abc123def456789abc123def456789abc123def4',
                    'Hash.MD5': 'md5hash123',
                    'Hash.SHA256': 'sha256hash123'
                })
            },
            # Normal Process (Elevated but Trusted)
            {
                'text': json.dumps({
                    'Pid': 5678,
                    'Name': 'svchost.exe',
                    'Exe': 'C:\\Windows\\System32\\svchost.exe',
                    'CommandLine': 'svchost.exe -k LocalService',
                    'Username': 'SYSTEM',
                    'TokenIsElevated': True,
                    'Authenticode.Trusted': 'trusted',
                    'Hash.SHA1': 'trusted_hash_123456789',
                    'Hash.MD5': 'trusted_md5',
                    'Hash.SHA256': 'trusted_sha256'
                })
            },
            # Normal Process (Not Elevated)
            {
                'text': json.dumps({
                    'Pid': 9999,
                    'Name': 'notepad.exe',
                    'Exe': 'C:\\Windows\\System32\\notepad.exe',
                    'CommandLine': 'notepad.exe',
                    'Username': 'user\\victim',
                    'TokenIsElevated': False,
                    'Authenticode.Trusted': 'trusted',
                    'Hash.SHA1': 'notepad_hash_123456789',
                    'Hash.MD5': 'notepad_md5',
                    'Hash.SHA256': 'notepad_sha256'
                })
            }
        ]
    }

if __name__ == "__main__":
    # ถ้ามีการส่ง argument เป็น path ของไฟล์ pslist
    if len(sys.argv) > 1:
        debug_pslist_analysis(sys.argv[1])
    else:
        debug_pslist_analysis()