#!/usr/bin/env python3
"""
Debug script เพื่อตรวจสอบโครงสร้างข้อมูล pslist_result
"""

import json
from typing import Dict, Any
import sys
import os

# เพิ่ม path สำหรับ import velociraptor_agent
sys.path.append('/Users/arsene/code/consolidate_web/velociraptor_agent')
from velociraptor_agent import analyze_high_risk_processes

def debug_pslist_structure(pslist_result: Dict[str, Any]):
    """
    Debug โครงสร้างข้อมูล pslist_result และตรวจสอบทีละขั้นตอน
    """
    print("🔍 DEBUG: Analyzing pslist_result structure")
    print("=" * 80)
    
    # 1. ตรวจสอบโครงสร้างพื้นฐาน
    print(f"1. Type: {type(pslist_result)}")
    print(f"2. Is None: {pslist_result is None}")
    print(f"3. Is empty: {not pslist_result}")
    
    if isinstance(pslist_result, dict):
        print(f"4. Keys: {list(pslist_result.keys())}")
        print(f"5. Has 'content' key: {'content' in pslist_result}")
    
    # 2. ตรวจสอบเงื่อนไขแรก
    initial_check = not pslist_result or 'content' not in pslist_result
    print(f"6. Initial check (should return []): {initial_check}")
    
    if initial_check:
        print("❌ Function will return [] due to initial check")
        return []
    
    # 3. ตรวจสอบ content
    content = pslist_result.get('content', [])
    print(f"7. Content type: {type(content)}")
    print(f"8. Content length: {len(content) if hasattr(content, '__len__') else 'N/A'}")
    
    if hasattr(content, '__len__') and len(content) > 0:
        print(f"9. First content item type: {type(content[0])}")
        if isinstance(content[0], dict):
            print(f"10. First content item keys: {list(content[0].keys())}")
    
    # 4. ตรวจสอบแต่ละ content item
    print(f"\n🔍 Checking each content item:")
    high_risk_count = 0
    
    for i, content_item in enumerate(content[:5]):  # แค่ 5 items แรก
        print(f"\n[{i+1}] Content Item Analysis:")
        print(f"    Type: {type(content_item)}")
        
        try:
            # Handle both dict and object with text attribute
            if isinstance(content_item, dict) and 'text' in content_item:
                process_text = content_item['text']
                print(f"    Has 'text' key: True")
            elif hasattr(content_item, 'text'):
                process_text = content_item.text
                print(f"    Has text attribute: True")
            else:
                print(f"    ❌ No 'text' key or attribute - SKIPPED")
                continue
            
            print(f"    Text length: {len(process_text)}")
            print(f"    Text preview: {process_text[:100]}...")
            
            # Parse JSON
            try:
                process_data = json.loads(process_text)
                print(f"    ✅ JSON parsed successfully")
            except json.JSONDecodeError as e:
                print(f"    ❌ JSON parse error: {e} - SKIPPED")
                continue
            
            # ตรวจสอบ fields ที่จำเป็น
            pid = process_data.get('Pid', 'N/A')
            name = process_data.get('Name', 'Unknown')
            is_elevated = process_data.get('TokenIsElevated', False)
            is_trusted = process_data.get('Authenticode.Trusted', 'untrusted')
            exe_path = process_data.get('Exe', '')
            sha1_hash = process_data.get('Hash.SHA1', '')
            
            print(f"    Process: {name} (PID: {pid})")
            print(f"    Elevated: {is_elevated}")
            print(f"    Trusted: {is_trusted}")
            print(f"    Exe: {exe_path}")
            print(f"    SHA1: {sha1_hash[:16]}..." if sha1_hash else "    SHA1: None")
            
            # ตรวจสอบ system process exclusion
            process_name = process_data.get('Name', '').lower()
            system_processes = ['system', 'smss.exe', 'csrss.exe', 'wininit.exe', 'winlogon.exe']
            if process_name in system_processes or not exe_path:
                print(f"    🚫 EXCLUDED: System process or no exe path")
                continue
            
            # ตรวจสอบ suspicious conditions
            is_suspicious = (
                is_trusted == "untrusted" or 
                exe_path.startswith("C:\\Users") or
                exe_path.startswith("C:\\Temp")
            )
            
            # Final high risk check
            is_high_risk = is_elevated and is_suspicious and sha1_hash
            
            print(f"    Suspicious: {is_suspicious}")
            if is_suspicious:
                reasons = []
                if is_trusted == "untrusted":
                    reasons.append("untrusted")
                if exe_path.startswith("C:\\Users"):
                    reasons.append("user directory")
                if exe_path.startswith("C:\\Temp"):
                    reasons.append("temp directory")
                print(f"    Suspicious reasons: {', '.join(reasons)}")
            
            print(f"    🚨 HIGH RISK: {is_high_risk}")
            
            if is_high_risk:
                high_risk_count += 1
                print(f"    ✅ WILL BE INCLUDED in high_risk_processes")
            else:
                reasons = []
                if not is_elevated:
                    reasons.append("not elevated")
                if not is_suspicious:
                    reasons.append("not suspicious")
                if not sha1_hash:
                    reasons.append("no SHA1")
                print(f"    ❌ EXCLUDED: {', '.join(reasons)}")
                
        except Exception as e:
            print(f"    ❌ Error processing item: {e}")
            continue
    
    print(f"\n📊 Expected high_risk_processes count: {high_risk_count}")
    return high_risk_count

def test_with_sample_data():
    """ทดสอบด้วยข้อมูลตัวอย่าง"""
    print("🧪 Testing with sample data...")
    
    sample_data = {
        'content': [
            {
                'text': json.dumps({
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
                })
            }
        ]
    }
    
    expected_count = debug_pslist_structure(sample_data)
    
    # รันฟังก์ชันจริง
    print(f"\n🔬 Running actual analyze_high_risk_processes...")
    actual_result = analyze_high_risk_processes(sample_data)
    actual_count = len(actual_result)
    
    print(f"📊 Expected count: {expected_count}")
    print(f"📊 Actual count: {actual_count}")
    print(f"✅ Match: {expected_count == actual_count}")
    
    if actual_result:
        print(f"\n📋 Actual results:")
        for i, proc in enumerate(actual_result, 1):
            print(f"  [{i}] {proc.get('name')} (PID: {proc.get('pid')})")

if __name__ == "__main__":
    test_with_sample_data()