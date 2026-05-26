#!/usr/bin/env python3
"""
ทดสอบ integration สุดท้าย - รวม high_risk_processes + VirusTotal
"""

import json
import sys
import os

# เพิ่ม path สำหรับ import velociraptor_agent
sys.path.append('/Users/arsene/code/consolidate_web/velociraptor_agent')
from velociraptor_agent import analyze_high_risk_processes

def create_mock_pslist_data():
    """สร้างข้อมูล mock pslist แบบ MCP Response structure"""
    
    # Sample process data - high risk
    high_risk_process = {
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
    }
    
    # Sample process data - normal elevated system
    system_process = {
        "Pid": 4,
        "Ppid": 0,
        "TokenIsElevated": True,
        "Name": "System",
        "Exe": "",
        "CommandLine": "",
        "Username": "NT AUTHORITY\\SYSTEM",
        "Authenticode.Trusted": "trusted",
        "Hash.MD5": "",
        "Hash.SHA1": "",
        "Hash.SHA256": ""
    }
    
    # Sample process data - normal user process
    user_process = {
        "Pid": 2500,
        "Ppid": 1500,
        "TokenIsElevated": False,
        "Name": "notepad.exe",
        "Exe": "C:\\Windows\\System32\\notepad.exe",
        "CommandLine": "notepad.exe",
        "Username": "EC2AMAZ-6V84DSO\\Administrator", 
        "Authenticode.Trusted": "trusted",
        "Hash.MD5": "user_notepad_md5",
        "Hash.SHA1": "user_notepad_sha1",
        "Hash.SHA256": "user_notepad_sha256"
    }
    
    # MCP Response structure
    mock_pslist_result = {
        'content': [
            {'text': json.dumps(high_risk_process)},
            {'text': json.dumps(system_process)},
            {'text': json.dumps(user_process)}
        ]
    }
    
    return mock_pslist_result

def test_integration():
    """ทดสอบ integration ทั้งหมด"""
    print("🚀 Testing Final Integration - High Risk Processes + VirusTotal")
    print("=" * 80)
    
    # 1. สร้างข้อมูล mock
    print("\n📋 Step 1: Creating mock pslist data...")
    mock_data = create_mock_pslist_data()
    print(f"✅ Created mock data with {len(mock_data['content'])} processes")
    
    # 2. รันการวิเคราะห์ high risk processes
    print("\n🔍 Step 2: Analyzing high risk processes...")
    try:
        high_risk_processes = analyze_high_risk_processes(mock_data)
        print(f"✅ Analysis completed successfully!")
        print(f"📊 Found {len(high_risk_processes)} high risk processes")
        
        if high_risk_processes:
            for i, process in enumerate(high_risk_processes, 1):
                print(f"\n[{i}] Process Analysis:")
                print(f"    Name: {process.get('name', 'Unknown')}")
                print(f"    PID: {process.get('pid', 'Unknown')}")
                print(f"    Path: {process.get('exe', 'Unknown')}")
                print(f"    Elevated: {process.get('token_elevated', False)}")
                print(f"    Trusted: {process.get('authenticode_trusted', 'unknown')}")
                print(f"    SHA1: {process.get('sha1', 'None')}")
                
                # ตรวจสอบ VirusTotal data structure
                if 'virustotal' in process:
                    vt_data = process['virustotal']
                    print(f"    🔍 VirusTotal:")
                    print(f"        Checked: {vt_data.get('checked', False)}")
                    
                    if vt_data.get('checked'):
                        print(f"        Positives: {vt_data.get('positives', 0)}")
                        print(f"        Total: {vt_data.get('total', 0)}")
                        print(f"        Is Malicious: {vt_data.get('is_malicious', False)}")
                        if vt_data.get('permalink'):
                            print(f"        Report URL: {vt_data.get('permalink')}")
                        if vt_data.get('scan_date'):
                            print(f"        Scan Date: {vt_data.get('scan_date')}")
                    
                    if vt_data.get('error'):
                        print(f"        Error: {vt_data.get('error')}")
                else:
                    print(f"    ❌ No VirusTotal data")
        else:
            print("❌ No high risk processes found!")
            
    except Exception as e:
        print(f"❌ Error during analysis: {e}")
        return False
    
    # 3. ตรวจสอบ JSON structure สำหรับ web interface
    print(f"\n📋 Step 3: Checking JSON structure for web interface...")
    if high_risk_processes:
        sample_process = high_risk_processes[0]
        
        print("✅ Sample process structure:")
        print(json.dumps(sample_process, indent=2, ensure_ascii=False))
        
        # ตรวจสอบ required fields สำหรับ web interface
        required_fields = ['name', 'pid', 'exe', 'token_elevated', 'authenticode_trusted', 'sha1']
        missing_fields = [field for field in required_fields if field not in sample_process]
        
        if missing_fields:
            print(f"⚠️  Missing required fields: {missing_fields}")
        else:
            print("✅ All required fields present!")
            
        # ตรวจสอบ VirusTotal structure
        if 'virustotal' in sample_process:
            vt_required = ['checked', 'positives', 'total', 'is_malicious']
            vt_data = sample_process['virustotal']
            vt_missing = [field for field in vt_required if field not in vt_data]
            
            if vt_missing:
                print(f"⚠️  Missing VirusTotal fields: {vt_missing}")
            else:
                print("✅ VirusTotal structure complete!")
        else:
            print("❌ No VirusTotal data in sample")
    
    print(f"\n🎉 Integration test completed!")
    return True

def test_web_interface_format():
    """ทดสอบรูปแบบข้อมูลที่ web interface คาดหวัง"""
    print(f"\n🌐 Testing Web Interface Data Format...")
    print("=" * 50)
    
    mock_data = create_mock_pslist_data()
    high_risk_processes = analyze_high_risk_processes(mock_data)
    
    if high_risk_processes:
        # จำลองการส่งข้อมูลไป web interface
        web_data = {
            'high_risk_processes': high_risk_processes,
            'analysis_timestamp': '2024-01-05 12:00:00',
            'total_processes_analyzed': len(mock_data['content']),
            'high_risk_count': len(high_risk_processes)
        }
        
        print("✅ Web interface format ready:")
        print(json.dumps(web_data, indent=2, ensure_ascii=False))
        
        # ตรวจสอบว่า web interface component สามารถอ่านได้
        for process in high_risk_processes:
            print(f"\n📄 Process for Web Display:")
            print(f"   Name: {process['name']} (PID: {process['pid']})")
            print(f"   Risk Level: HIGH")
            print(f"   Reason: {'Elevated + ' + ('Untrusted' if process['authenticode_trusted'] == 'untrusted' else 'User Directory')}")
            
            vt_data = process.get('virustotal', {})
            if vt_data.get('checked'):
                status = "MALICIOUS" if vt_data.get('is_malicious') else "Clean"
                color = "danger" if vt_data.get('is_malicious') else "success"
                print(f"   VirusTotal: {status} ({vt_data.get('positives', 0)}/{vt_data.get('total', 0)}) - {color}")
                if vt_data.get('permalink'):
                    print(f"   Report: {vt_data['permalink']}")
            else:
                print(f"   VirusTotal: Not checked - {vt_data.get('error', 'Unknown error')}")
        
        return True
    else:
        print("❌ No high risk processes to display!")
        return False

if __name__ == "__main__":
    success = test_integration()
    if success:
        test_web_interface_format()