#!/Users/arsene/code/velociraptor/env312/bin/python
"""
Test script สำหรับทดสอบ Process Tree functionality
"""

import json
from process_tree import create_process_tree_from_pslist, analyze_process_tree

def test_with_sample_data():
    """ทดสอบกับข้อมูลจำลอง"""
    
    # ข้อมูลตัวอย่างจากที่ user ให้มา
    sample_pslist = {
        "content": [
            {"text": '{"Pid": 4, "Ppid": 0, "TokenIsElevated": true, "Name": "System", "Exe": "", "CommandLine": "", "Username": "NT AUTHORITY\\\\SYSTEM", "Authenticode.Trusted": null}'},
            {"text": '{"Pid": 256, "Ppid": 4, "TokenIsElevated": true, "Name": "smss.exe", "Exe": "C:\\\\Windows\\\\System32\\\\smss.exe", "CommandLine": "\\\\SystemRoot\\\\System32\\\\smss.exe", "Username": "NT AUTHORITY\\\\SYSTEM", "Authenticode.Trusted": "trusted"}'},
            {"text": '{"Pid": 348, "Ppid": 340, "TokenIsElevated": true, "Name": "csrss.exe", "Exe": "C:\\\\Windows\\\\System32\\\\csrss.exe", "CommandLine": "%SystemRoot%\\\\system32\\\\csrss.exe ObjectDirectory=\\\\Windows SharedSection=1024,20480,768 Windows=On SubSystemType=Windows ServerDll=basesrv,1 ServerDll=winsrv:UserServerDllInitialization,3 ServerDll=sxssrv,4 ProfileControl=Off MaxRequestThreads=16", "Username": "NT AUTHORITY\\\\SYSTEM", "Authenticode.Trusted": "trusted"}'},
            {"text": '{"Pid": 420, "Ppid": 340, "TokenIsElevated": true, "Name": "wininit.exe", "Exe": "C:\\\\Windows\\\\System32\\\\wininit.exe", "CommandLine": "wininit.exe", "Username": "NT AUTHORITY\\\\SYSTEM", "Authenticode.Trusted": "trusted"}'},
            {"text": '{"Pid": 548, "Ppid": 420, "TokenIsElevated": true, "Name": "services.exe", "Exe": "C:\\\\Windows\\\\System32\\\\services.exe", "CommandLine": "C:\\\\Windows\\\\system32\\\\services.exe", "Username": "NT AUTHORITY\\\\SYSTEM", "Authenticode.Trusted": "trusted"}'},
            {"text": '{"Pid": 640, "Ppid": 548, "TokenIsElevated": true, "Name": "svchost.exe", "Exe": "C:\\\\Windows\\\\System32\\\\svchost.exe", "CommandLine": "C:\\\\Windows\\\\system32\\\\svchost.exe -k DcomLaunch", "Username": "NT AUTHORITY\\\\SYSTEM", "Authenticode.Trusted": "trusted"}'},
            {"text": '{"Pid": 2344, "Ppid": 3012, "TokenIsElevated": true, "Name": "explorer.exe", "Exe": "C:\\\\Windows\\\\explorer.exe", "CommandLine": "C:\\\\Windows\\\\Explorer.EXE", "Username": "EC2AMAZ-6V84DSO\\\\Administrator", "Authenticode.Trusted": "trusted"}'},
            {"text": '{"Pid": 3924, "Ppid": 2344, "TokenIsElevated": true, "Name": "msedge.exe", "Exe": "C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe", "CommandLine": "\\"C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe\\" --profile-directory=Default", "Username": "EC2AMAZ-6V84DSO\\\\Administrator", "Authenticode.Trusted": "trusted"}'},
            {"text": '{"Pid": 3940, "Ppid": 3924, "TokenIsElevated": true, "Name": "msedge.exe", "Exe": "C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe", "CommandLine": "\\"C:\\\\Program Files (x86)\\\\Microsoft\\\\Edge\\\\Application\\\\msedge.exe\\" --type=crashpad-handler", "Username": "EC2AMAZ-6V84DSO\\\\Administrator", "Authenticode.Trusted": "trusted"}'},
            {"text": '{"Pid": 1900, "Ppid": 2344, "TokenIsElevated": true, "Name": "sysinfo.exe", "Exe": "C:\\\\Users\\\\Administrator\\\\Downloads\\\\sysinfo.exe", "CommandLine": "\\"C:\\\\Users\\\\Administrator\\\\Downloads\\\\sysinfo.exe\\" ", "Username": "EC2AMAZ-6V84DSO\\\\Administrator", "Authenticode.Trusted": "untrusted"}'}
        ]
    }
    
    print("=== Testing Process Tree Visualization ===")
    print()
    
    # ทดสอบ Text format
    print("1. Text Format:")
    print("-" * 50)
    text_tree = create_process_tree_from_pslist(sample_pslist, 'text')
    print(text_tree)
    print()
    
    # ทดสอบ JSON format
    print("2. JSON Format:")
    print("-" * 50)
    json_tree = create_process_tree_from_pslist(sample_pslist, 'json')
    print(json_tree)
    print()
    
    # ทดสอบการวิเคราะห์
    print("3. Process Analysis:")
    print("-" * 50)
    analysis = analyze_process_tree(sample_pslist)
    
    # แสดงสถิติ
    print(f"Total Processes: {analysis['total_processes']}")
    print(f"Root Processes: {analysis['root_processes']}")
    print(f"Elevated Processes: {analysis['elevated_processes']}")
    print(f"Trusted Processes: {analysis['trusted_processes']}")
    print(f"Untrusted Processes: {analysis['untrusted_processes']}")
    print(f"Unique Users: {analysis['unique_users']}")
    print(f"Users: {', '.join(analysis['users'])}")
    print()
    
    # แสดง suspicious processes
    if analysis['suspicious_processes']:
        print("Suspicious Processes:")
        for proc in analysis['suspicious_processes']:
            print(f"  - {proc['name']} (PID: {proc['pid']}) - {proc['reason']}")
            print(f"    Path: {proc['exe']}")
            print(f"    User: {proc['username']}")
            print()
    
    # ทดสอบ HTML format
    print("4. Generating HTML file...")
    html_content = create_process_tree_from_pslist(sample_pslist, 'html')
    
    # บันทึกเป็นไฟล์ HTML
    with open('/Users/arsene/code/consolidate_web/velociraptor_agent/process_tree_output.html', 'w', encoding='utf-8') as f:
        f.write(html_content)
    
    print("HTML file saved as: process_tree_output.html")
    print("You can open this file in a web browser to view the interactive process tree.")

if __name__ == "__main__":
    test_with_sample_data()