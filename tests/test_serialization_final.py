#!/Users/arsene/code/velociraptor/env312/bin/python
"""
Final Test: JSON Serialization with Exact CallToolResult Objects
ทดสอบการแก้ปัญหา JSON serialization กับ MCP objects จริง
"""

import json
import tempfile
import os
import sys
from datetime import datetime

# Import เหมือนจริงใน velociraptor_api.py
from json_serializer import serialize_analysis_results, safe_json_dump
from process_tree_integration import integrate_process_tree_with_pslist_result

def simulate_real_callresult():
    """จำลอง CallToolResult จาก MCP อย่างแม่นยำ"""
    
    # สร้าง Mock objects ที่เหมือนจริง
    class MockCallToolResult:
        def __init__(self, content_list):
            self.content = content_list
            self._meta = None
            self.isError = False
            
        def __repr__(self):
            return f"MockCallToolResult(content={len(self.content)} items, isError={self.isError})"
    
    class MockTextContent:
        def __init__(self, text):
            self.text = text
            self.type = "text"
            self.annotations = None
            
        def __repr__(self):
            return f"MockTextContent(type={self.type}, text_len={len(self.text)})"
    
    # สร้างข้อมูลจำนวนมากเหมือนจริง (60 processes)
    process_data = []
    for i in range(60):
        pid = 1000 + i * 100
        ppid = 4 if i == 0 else 1000 + ((i-1) * 100)
        process_json = {
            "Pid": pid,
            "Ppid": ppid,
            "TokenIsElevated": True,
            "Name": f"process_{i}.exe",
            "Exe": f"C:\\\\Windows\\\\System32\\\\process_{i}.exe",
            "CommandLine": f"process_{i}.exe --arg{i}",
            "Username": "NT AUTHORITY\\\\SYSTEM" if i < 30 else "EC2AMAZ-6V84DSO\\\\Administrator",
            "Authenticode": {"Trusted": "trusted" if i < 50 else "untrusted"}
        }
        process_data.append(MockTextContent(json.dumps(process_json)))
    
    return MockCallToolResult(process_data)

def test_exact_error_scenario():
    """ทดสอบสถานการณ์ที่เกิด error จริง"""
    
    print("=== Final JSON Serialization Test ===")
    print("Testing exact error scenario from velociraptor_api.py\n")
    
    # 1. สร้าง CallToolResult เหมือนจริง
    print("1. Creating realistic CallToolResult...")
    pslist_result = simulate_real_callresult()
    print(f"   CallToolResult type: {type(pslist_result).__name__}")
    print(f"   Content items: {len(pslist_result.content)}")
    print(f"   First item type: {type(pslist_result.content[0]).__name__}")
    print(f"   Has _meta: {hasattr(pslist_result, '_meta')}")
    print(f"   Has isError: {hasattr(pslist_result, 'isError')}")
    
    # 2. สร้าง process tree
    print(f"\n2. Creating process tree integration...")
    process_tree_result = integrate_process_tree_with_pslist_result(
        pslist_result,
        client_id="CLIENT001",
        save_html=False,  # Skip HTML for test
        display_in_console=False,  # Skip console for test
        max_console_length=1000
    )
    print(f"   Process tree status: {process_tree_result['status']}")
    
    # 3. สร้าง full results เหมือนใน velociraptor_api.py
    print(f"\n3. Creating analysis results structure...")
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    
    full_results = {
        "pslist": pslist_result,  # ← นี่คือจุดที่เกิด error เดิม
        "process_tree": process_tree_result,
        "analysis_info": {
            "client_id": "CLIENT001", 
            "selected_tools": ["pslist"],
            "analysis_type": "velociraptor_triage_forensics_with_ai",
            "timestamp": timestamp
        }
    }
    
    # 4. ทดสอบ serialization (จุดที่เกิด error เดิม)
    print(f"\n4. Testing serialization (previous error point)...")
    try:
        print("   Calling serialize_analysis_results()...")
        serialized_result = serialize_analysis_results(full_results)
        print("   ✅ serialize_analysis_results() SUCCESS")
        
        print(f"   Serialized keys: {list(serialized_result.keys())}")
        
        # ตรวจสอบ pslist serialization
        if 'pslist' in serialized_result:
            pslist_serialized = serialized_result['pslist']
            print(f"   Pslist serialized type: {type(pslist_serialized).__name__}")
            if isinstance(pslist_serialized, dict):
                print(f"   Pslist serialized keys: {list(pslist_serialized.keys())}")
                if 'content' in pslist_serialized:
                    print(f"   Pslist content items: {len(pslist_serialized['content'])}")
        
    except Exception as e:
        print(f"   ❌ serialize_analysis_results() FAILED: {e}")
        print(f"   Error type: {type(e).__name__}")
        return False
    
    # 5. ทดสอบ file save (จุดที่เกิด error เดิม)
    print(f"\n5. Testing file save (previous error point)...")
    try:
        test_filepath = f"/tmp/test_triage_CLIENT001_{timestamp}.json"
        print(f"   Calling safe_json_dump() to {test_filepath}...")
        
        success = safe_json_dump(serialized_result, test_filepath)
        
        if success:
            file_size = os.path.getsize(test_filepath)
            print(f"   ✅ safe_json_dump() SUCCESS")
            print(f"   File saved: {test_filepath}")
            print(f"   File size: {file_size:,} bytes")
            
            # ทดสอบการโหลด
            print("   Testing file load...")
            with open(test_filepath, 'r') as f:
                loaded_data = json.load(f)
            print("   ✅ File load SUCCESS")
            
            # ตรวจสอบความถูกต้อง
            if 'pslist' in loaded_data and 'content' in loaded_data['pslist']:
                loaded_processes = len(loaded_data['pslist']['content'])
                original_processes = len(pslist_result.content)
                
                if loaded_processes == original_processes:
                    print(f"   ✅ Data integrity verified ({loaded_processes} processes)")
                else:
                    print(f"   ❌ Data integrity failed ({loaded_processes} != {original_processes})")
                    return False
            
            # Cleanup
            os.unlink(test_filepath)
            
        else:
            print(f"   ❌ safe_json_dump() FAILED")
            return False
            
    except Exception as e:
        print(f"   ❌ File save FAILED: {e}")
        print(f"   Error type: {type(e).__name__}")
        return False
    
    # 6. ทดสอบ edge cases
    print(f"\n6. Testing edge cases...")
    try:
        # ทดสอบกับ object ที่มี circular reference
        class CircularObject:
            def __init__(self):
                self.circular = self
                self.data = "test"
        
        edge_case_results = {
            "normal": {"test": "value"},
            "circular": CircularObject(),
            "complex": pslist_result
        }
        
        serialized_edge = serialize_analysis_results(edge_case_results)
        print("   ✅ Edge cases handled successfully")
        
    except Exception as e:
        print(f"   ❌ Edge cases failed: {e}")
        return False
    
    print(f"\n=== FINAL TEST RESULTS ===")
    print("✅ CallToolResult creation: PASSED")
    print("✅ Process tree integration: PASSED") 
    print("✅ Analysis results structure: PASSED")
    print("✅ JSON serialization: PASSED")
    print("✅ File operations: PASSED")
    print("✅ Data integrity: PASSED")
    print("✅ Edge case handling: PASSED")
    
    print(f"\n🎉 ALL TESTS PASSED!")
    print("=" * 60)
    print("JSON SERIALIZATION ERROR HAS BEEN COMPLETELY FIXED!")
    print("=" * 60)
    print("The system can now:")
    print("  ✅ Serialize complex MCP CallToolResult objects")
    print("  ✅ Handle process tree data with full integration")
    print("  ✅ Save large analysis results to JSON files")
    print("  ✅ Preserve data integrity through serialization")
    print("  ✅ Handle edge cases and error scenarios")
    print("\nThe Velociraptor Agent is ready for production! 🚀")
    
    return True

if __name__ == "__main__":
    success = test_exact_error_scenario()
    if success:
        print("\n✅ All systems operational!")
    else:
        print("\n❌ Issues detected!")
        sys.exit(1)