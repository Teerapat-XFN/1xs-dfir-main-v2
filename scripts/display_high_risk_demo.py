#!/usr/bin/env python3
"""
Demo script สำหรับแสดง High Risk processes จาก pslist ผลลัพธ์
"""

import json
from typing import List, Dict, Any
import sys
import os

# เพิ่ม path สำหรับ import velociraptor_agent
sys.path.append('/Users/arsene/code/consolidate_web/velociraptor_agent')
from velociraptor_agent import analyze_high_risk_processes, display_high_risk_processes_terminal

def demo_high_risk_display():
    """
    Demo การแสดงผล High Risk processes
    """
    print("🔍 High Risk Process Display Demo")
    print("=" * 50)
    
    # ตัวอย่างข้อมูล pslist result (จำลอง)
    sample_pslist_result = {
        'content': [
            {
                'text': json.dumps({
                    'Pid': 1234,
                    'Name': 'suspicious.exe',
                    'Exe': 'C:\\Windows\\Temp\\suspicious.exe',
                    'CommandLine': 'suspicious.exe --backdoor --connect=192.168.1.100',
                    'Username': 'SYSTEM',
                    'TokenIsElevated': True,
                    'Authenticode.Trusted': 'untrusted',
                    'Hash.SHA1': 'abc123def456789abc123def456789abc123def4',
                    'Hash.MD5': '5d41402abc4b2a76b9719d911017c592',
                    'Hash.SHA256': '2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae'
                })
            },
            {
                'text': json.dumps({
                    'Pid': 5678,
                    'Name': 'malware.exe',
                    'Exe': 'C:\\Users\\victim\\Downloads\\malware.exe',
                    'CommandLine': 'malware.exe --keylogger --steal-data',
                    'Username': 'victim\\user',
                    'TokenIsElevated': True,
                    'Authenticode.Trusted': 'untrusted',
                    'Hash.SHA1': 'def456abc123789def456abc123789def456abc1',
                    'Hash.MD5': '098f6bcd4621d373cade4e832627b4f6',
                    'Hash.SHA256': '3c27b46c68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7af'
                })
            },
            {
                'text': json.dumps({
                    'Pid': 9999,
                    'Name': 'trusted.exe',
                    'Exe': 'C:\\Windows\\System32\\trusted.exe',
                    'CommandLine': 'trusted.exe --normal-operation',
                    'Username': 'SYSTEM',
                    'TokenIsElevated': True,
                    'Authenticode.Trusted': 'trusted',  # This one should NOT appear in high risk
                    'Hash.SHA1': 'trusted123456789abcdef123456789abcdef12345678',
                    'Hash.MD5': 'trusted_md5_hash_value',
                    'Hash.SHA256': 'trusted_sha256_hash_value'
                })
            }
        ]
    }
    
    # วิเคราะห์ High Risk processes
    print("🔍 กำลังวิเคราะห์ High Risk processes...")
    high_risk_processes = analyze_high_risk_processes(sample_pslist_result)
    
    # แสดงผลใน Terminal
    display_high_risk_processes_terminal(high_risk_processes, print_details=True)
    
    print("\n" + "=" * 50)
    print("💡 การใช้งานจริง:")
    print("   - รันคำสั่ง pslist ผ่าน Velociraptor")
    print("   - ผลลัพธ์จะแสดง High Risk processes ดังตัวอย่างข้างต้น")
    print("   - High Risk = Elevated + Untrusted + มี SHA1 hash")

if __name__ == "__main__":
    demo_high_risk_display()