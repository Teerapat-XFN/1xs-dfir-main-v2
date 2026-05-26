#!/usr/bin/env python3
"""
ทดสอบ filename ใหม่สำหรับ malware download
"""

import requests
import json

def test_new_filename():
    """ทดสอบการดาวน์โหลดด้วย filename ใหม่"""
    
    api_url = "http://localhost:8001/api/malware/download-sample"
    
    # ข้อมูลทดสอบ - ใช้ SHA256 อื่น
    test_data = {
        "sha256": "abcd1234ef5678901234567890abcdef1234567890abcdef1234567890abcdef",
        "process_name": "suspicious.exe",
        "process_pid": 5678
    }
    
    print("🧪 Testing New Filename Format")
    print(f"URL: {api_url}")
    print(f"Data: {json.dumps(test_data, indent=2)}")
    print("-" * 50)
    
    try:
        response = requests.post(
            api_url,
            headers={'Content-Type': 'application/json'},
            json=test_data,
            timeout=30
        )
        
        print(f"Status Code: {response.status_code}")
        
        if response.status_code == 200:
            response_data = response.json()
            print("✅ Response:")
            print(json.dumps(response_data, indent=2, ensure_ascii=False))
            
            print(f"\n📁 Expected filename pattern: sample_YYYYMMDD_HHMMSS.zip")
            print(f"🎯 Actual filename: {response_data.get('filename')}")
            
            if response_data.get('metadata_file'):
                print(f"📋 Metadata file: {response_data.get('metadata_file')}")
            
        else:
            response_data = response.json()
            print("❌ Error:")
            print(json.dumps(response_data, indent=2, ensure_ascii=False))
            
    except requests.exceptions.ConnectionError:
        print("❌ Connection Error: API server not running")
    except Exception as e:
        print(f"❌ Error: {e}")

if __name__ == "__main__":
    test_new_filename()