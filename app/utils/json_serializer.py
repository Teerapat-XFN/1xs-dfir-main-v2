#!/usr/bin/env python3
"""
JSON Serializer Helper for Velociraptor Agent
แก้ปัญหา CallToolResult is not JSON serializable
"""

import json
from typing import Any, Dict
import logging

logger = logging.getLogger(__name__)

def make_json_serializable(obj: Any) -> Any:
    """
    แปลง object ใดๆ ให้เป็น JSON serializable
    
    Args:
        obj: Object ที่ต้องการแปลง
    
    Returns:
        JSON serializable object
    """
    
    if obj is None:
        return None
    
    # Handle basic types
    if isinstance(obj, (str, int, float, bool)):
        return obj
    
    # Handle lists and tuples
    if isinstance(obj, (list, tuple)):
        return [make_json_serializable(item) for item in obj]
    
    # Handle dictionaries
    if isinstance(obj, dict):
        return {key: make_json_serializable(value) for key, value in obj.items()}
    
    # Handle CallToolResult และ MCP objects อื่นๆ
    if hasattr(obj, '__dict__'):
        try:
            # Try to convert object attributes to dict
            obj_dict = {}
            for key, value in obj.__dict__.items():
                if not key.startswith('_'):  # Skip private attributes
                    try:
                        obj_dict[key] = make_json_serializable(value)
                    except Exception as e:
                        logger.warning(f"Failed to serialize attribute {key}: {e}")
                        obj_dict[key] = str(value)
            return obj_dict
        except Exception as e:
            logger.warning(f"Failed to serialize object attributes: {e}")
            return str(obj)
    
    # Handle objects with content attribute (common in MCP responses)
    if hasattr(obj, 'content'):
        try:
            content = make_json_serializable(obj.content)
            result = {'content': content}
            
            # Add other attributes if they exist
            for attr in ['_meta', 'isError', 'error', 'type']:
                if hasattr(obj, attr):
                    result[attr] = make_json_serializable(getattr(obj, attr))
            
            return result
        except Exception as e:
            logger.warning(f"Failed to serialize content: {e}")
            return str(obj)
    
    # Handle objects with text attribute
    if hasattr(obj, 'text'):
        try:
            result = {'text': str(obj.text)}
            
            # Add other attributes if they exist
            for attr in ['type', 'annotations']:
                if hasattr(obj, attr):
                    result[attr] = make_json_serializable(getattr(obj, attr))
            
            return result
        except Exception as e:
            logger.warning(f"Failed to serialize text: {e}")
            return str(obj)
    
    # Last resort: convert to string
    try:
        return str(obj)
    except Exception as e:
        logger.error(f"Failed to convert object to string: {e}")
        return f"<Unserializable object of type {type(obj).__name__}>"

def serialize_analysis_results(results: Dict[str, Any]) -> Dict[str, Any]:
    """
    แปลง analysis results ทั้งหมดให้เป็น JSON serializable
    
    Args:
        results: ผลลัพธ์จาก analyze function
    
    Returns:
        JSON serializable dictionary
    """
    
    try:
        logger.info("Starting analysis results serialization")
        
        serialized_results = {}
        
        for key, value in results.items():
            try:
                logger.debug(f"Serializing key: {key}")
                serialized_results[key] = make_json_serializable(value)
            except Exception as e:
                logger.error(f"Failed to serialize key {key}: {e}")
                serialized_results[key] = {
                    "error": f"Serialization failed: {str(e)}",
                    "type": str(type(value).__name__)
                }
        
        logger.info("Analysis results serialization completed successfully")
        return serialized_results
        
    except Exception as e:
        logger.error(f"Failed to serialize analysis results: {e}")
        return {
            "serialization_error": str(e),
            "original_keys": list(results.keys()) if isinstance(results, dict) else "Not a dict"
        }

def safe_json_dump(obj: Any, filepath: str) -> bool:
    """
    บันทึก object เป็น JSON file แบบปลอดภัย
    
    Args:
        obj: Object ที่ต้องการบันทึก
        filepath: Path ของไฟล์
    
    Returns:
        True ถ้าสำเร็จ, False ถ้าไม่สำเร็จ
    """
    
    try:
        serializable_obj = make_json_serializable(obj)
        
        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(serializable_obj, f, indent=2, ensure_ascii=False)
        
        logger.info(f"Successfully saved JSON to {filepath}")
        return True
        
    except Exception as e:
        logger.error(f"Failed to save JSON to {filepath}: {e}")
        return False

# Test function
def test_serialization():
    """ทดสอบ serialization"""
    
    # Mock CallToolResult-like object
    class MockCallToolResult:
        def __init__(self):
            self.content = [
                {"text": '{"Pid": 4, "Name": "System"}', "type": "text", "annotations": None},
                {"text": '{"Pid": 256, "Name": "smss.exe"}', "type": "text", "annotations": None}
            ]
            self._meta = None
            self.isError = False
    
    # Test data
    test_results = {
        "pslist": MockCallToolResult(),
        "analysis_info": {
            "client_id": "TEST001",
            "tools": ["pslist"],
            "timestamp": "2025-09-04"
        },
        "process_tree": {
            "status": "success",
            "total_processes": 59
        }
    }
    
    print("Testing serialization...")
    
    # Test serialization
    serialized = serialize_analysis_results(test_results)
    print(f"Serialized keys: {list(serialized.keys())}")
    
    # Test JSON dump
    success = safe_json_dump(serialized, "/tmp/test_results.json")
    print(f"JSON dump success: {success}")
    
    if success:
        with open("/tmp/test_results.json", 'r') as f:
            loaded = json.load(f)
        print("JSON load test successful!")
        print(f"Loaded pslist content length: {len(loaded.get('pslist', {}).get('content', []))}")

if __name__ == "__main__":
    test_serialization()