#!/usr/bin/env python3

# Test suspicious path detection logic

def test_suspicious_path_detection():
    # Define suspicious paths (same as in the main code)
    suspicious_paths = [
        "c:\\users",           # User directories
        "c:\\temp",            # Temp directories
        "c:\\tmp",             # Alternative temp
        "c:\\windows\\temp",   # Windows temp directory
    ]
    
    # Test cases
    test_cases = [
        "C:\\TMP\\p.exe",
        "c:\\tmp\\malware.exe", 
        "C:\\USERS\\Guest\\badfile.exe",
        "c:\\temp\\suspicious.exe",
        "C:\\Windows\\System32\\explorer.exe",
        "D:\\Program Files\\app.exe"
    ]
    
    print("Testing suspicious path detection:")
    print("=" * 50)
    
    for test_path in test_cases:
        exe_path_lower = test_path.lower()
        is_suspicious_path = any(exe_path_lower.startswith(path) for path in suspicious_paths)
        
        print(f"Path: {test_path}")
        print(f"Lowercase: {exe_path_lower}")
        print(f"Is Suspicious: {is_suspicious_path}")
        print("-" * 30)

if __name__ == "__main__":
    test_suspicious_path_detection()