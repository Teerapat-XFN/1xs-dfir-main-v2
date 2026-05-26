#!/usr/bin/env python3
"""
ทดสอบการ integration VirusTotal results กับ high_risk_processes
"""

import json
from typing import List, Dict, Any
import sys
import os

# เพิ่ม path สำหรับ import velociraptor_agent
sys.path.append('/Users/arsene/code/consolidate_web/velociraptor_agent')
from velociraptor_agent import analyze_high_risk_processes

def test_virustotal_structure():
    """
    ทดสอบ structure ของ high_risk_processes หลังจากเพิ่ม VirusTotal data
    """
    print("🔍 Testing VirusTotal Integration with High Risk Processes")
    print("=" * 70)
    
    # สร้างข้อมูลตัวอย่าง high risk processes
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
            },
            {
                'text': json.dumps({
                    "Pid": 2000,
                    "Ppid": 1500,
                    "TokenIsElevated": True,
                    "Name": "malware.exe",
                    "Exe": "C:\\Users\\Administrator\\Desktop\\malware.exe",
                    "CommandLine": "\"C:\\Users\\Administrator\\Desktop\\malware.exe\" --payload",
                    "Username": "EC2AMAZ-6V84DSO\\Administrator",
                    "Authenticode.Trusted": "trusted",  # Still high-risk from user dir
                    "Hash.MD5": "malware_md5_hash",
                    "Hash.SHA1": "malware_sha1_hash_87654321",
                    "Hash.SHA256": "malware_sha256_hash"
                })
            }
        ]
    }
    
    # รันฟังก์ชันวิเคราะห์
    print("🔬 Running analyze_high_risk_processes...")
    high_risk_processes = analyze_high_risk_processes(sample_data)
    
    print(f"📊 Found {len(high_risk_processes)} high risk processes")
    
    # แสดงโครงสร้างข้อมูล
    for i, process in enumerate(high_risk_processes, 1):
        print(f"\n[{i}] {process.get('name')} (PID: {process.get('pid')})")
        print(f"    📁 Exe: {process.get('exe')}")
        print(f"    🔢 SHA1: {process.get('sha1')}")
        
        # ตรวจสอบ VirusTotal structure
        if 'virustotal' in process:
            vt_data = process['virustotal']
            print(f"    🔍 VirusTotal:")
            print(f"        Checked: {vt_data.get('checked', False)}")
            
            if vt_data.get('checked'):
                print(f"        Positives: {vt_data.get('positives', 0)}")
                print(f"        Total: {vt_data.get('total', 0)}")
                print(f"        Is Malicious: {vt_data.get('is_malicious', False)}")
                if vt_data.get('permalink'):
                    print(f"        Report: {vt_data.get('permalink')}")
                if vt_data.get('error'):
                    print(f"        Error: {vt_data.get('error')}")
            else:
                print(f"        Error: {vt_data.get('error', 'Unknown error')}")
        else:
            print(f"    ❌ No VirusTotal data found")
    
    # แสดง JSON structure สำหรับ web interface
    print(f"\n📋 JSON Structure for Web Interface:")
    print("=" * 50)
    
    if high_risk_processes:
        example_process = high_risk_processes[0]
        print(json.dumps(example_process, indent=2, ensure_ascii=False))
    
    print(f"\n✅ Structure ready for web interface integration!")
    
    return high_risk_processes

def simulate_with_virustotal_data():
    """
    จำลองการทำงานโดยเพิ่ม VirusTotal data เข้าไปใน high_risk_processes
    """
    print(f"\n🧪 Simulating VirusTotal Integration")
    print("=" * 70)
    
    # สร้าง mock high_risk_processes
    high_risk_processes = [
        {
            'pid': 1900,
            'name': 'sysinfo.exe',
            'exe': 'C:\\Users\\Administrator\\Downloads\\sysinfo.exe',
            'sha1': '9a6439d014d4d8c6ebc0510768b8a6faddec20d2',
            'authenticode_trusted': 'untrusted',
            'token_elevated': True
        }
    ]
    
    # จำลอง VirusTotal result
    mock_vt_result = {
        'positives': 5,
        'total': 67,
        'scan_date': '2024-01-05 10:30:00',
        'permalink': 'https://www.virustotal.com/gui/file/9a6439d014d4d8c6ebc0510768b8a6faddec20d2',
        'response_code': 1
    }
    
    # เพิ่ม VirusTotal data
    high_risk_processes[0]['virustotal'] = {
        'checked': True,
        'positives': mock_vt_result.get('positives', 0),
        'total': mock_vt_result.get('total', 0),
        'scan_date': mock_vt_result.get('scan_date'),
        'permalink': mock_vt_result.get('permalink'),
        'response_code': mock_vt_result.get('response_code'),
        'error': mock_vt_result.get('error'),
        'is_malicious': mock_vt_result.get('positives', 0) > 0
    }
    
    print(f"📊 Mock Process with VirusTotal Data:")
    print(json.dumps(high_risk_processes[0], indent=2, ensure_ascii=False))
    
    # แสดงข้อมูลที่ web interface สามารถใช้ได้
    process = high_risk_processes[0]
    vt_data = process['virustotal']
    
    print(f"\n🌐 Data for Web Interface:")
    print(f"Process: {process['name']} (PID: {process['pid']})")
    print(f"Risk Level: HIGH (Elevated + Untrusted)")
    
    if vt_data['checked']:
        if vt_data['is_malicious']:
            print(f"🚨 VirusTotal: MALICIOUS ({vt_data['positives']}/{vt_data['total']} detections)")
        else:
            print(f"✅ VirusTotal: Clean ({vt_data['positives']}/{vt_data['total']} detections)")
        
        if vt_data.get('permalink'):
            print(f"📊 Full Report: {vt_data['permalink']}")
    else:
        print(f"⚠️ VirusTotal: Not checked - {vt_data.get('error', 'Unknown error')}")

if __name__ == "__main__":
    test_virustotal_structure()
    simulate_with_virustotal_data()