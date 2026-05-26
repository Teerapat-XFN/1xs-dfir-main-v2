#!/usr/bin/env python3
"""
Quick fix script to diagnose and fix timeline issue
"""

import os
import sys
import subprocess
import json
from pathlib import Path

def check_timeline_builder_exists():
    """Check if timeline_builder.py exists"""
    print("\n1. Checking timeline_builder.py...")
    filepath = Path("velociraptor_agent/timeline_builder.py")

    if filepath.exists():
        print(f"   ✅ Found: {filepath}")
        with open(filepath, 'r') as f:
            lines = f.readlines()
        print(f"   Lines: {len(lines)}")

        # Check for key function
        has_unwrap = any('Unwrapping MCP content' in line for line in lines)
        if has_unwrap:
            print("   ✅ Has MCP content unwrapping code")
        else:
            print("   ❌ Missing MCP content unwrapping code")
            return False
        return True
    else:
        print(f"   ❌ Not found: {filepath}")
        return False

def check_velociraptor_agent_import():
    """Check if velociraptor_agent.py imports timeline_builder"""
    print("\n2. Checking velociraptor_agent.py imports...")
    filepath = Path("velociraptor_agent/velociraptor_agent.py")

    if not filepath.exists():
        print(f"   ❌ Not found: {filepath}")
        return False

    with open(filepath, 'r') as f:
        content = f.read()

    if 'from timeline_builder import' in content:
        print("   ✅ Has timeline_builder import")
    else:
        print("   ❌ Missing timeline_builder import")
        return False

    if '=== Creating Timeline ===' in content:
        print("   ✅ Has timeline creation code")
    else:
        print("   ❌ Missing timeline creation code")
        return False

    return True

def check_api_server_running():
    """Check if API server is running"""
    print("\n3. Checking API server...")
    try:
        result = subprocess.run(['pgrep', '-f', 'velociraptor_api.py'],
                              capture_output=True, text=True)
        if result.returncode == 0:
            pids = result.stdout.strip().split('\n')
            print(f"   ⚠️  API server is running (PIDs: {', '.join(pids)})")
            print("   ⚠️  Server needs to be restarted to load new code")
            return pids
        else:
            print("   ✅ No API server running")
            return []
    except Exception as e:
        print(f"   ⚠️  Could not check: {e}")
        return []

def clear_python_cache():
    """Clear Python cache files"""
    print("\n4. Clearing Python cache...")
    count = 0

    # Clear __pycache__ directories
    for root, dirs, files in os.walk('velociraptor_agent'):
        if '__pycache__' in dirs:
            pycache_dir = os.path.join(root, '__pycache__')
            try:
                subprocess.run(['rm', '-rf', pycache_dir], check=True)
                count += 1
            except Exception as e:
                print(f"   ⚠️  Could not remove {pycache_dir}: {e}")

    # Clear .pyc files
    for root, dirs, files in os.walk('velociraptor_agent'):
        for file in files:
            if file.endswith('.pyc'):
                filepath = os.path.join(root, file)
                try:
                    os.remove(filepath)
                    count += 1
                except Exception as e:
                    print(f"   ⚠️  Could not remove {filepath}: {e}")

    print(f"   ✅ Cleared {count} cache items")

def test_timeline_builder_import():
    """Test if timeline_builder can be imported"""
    print("\n5. Testing timeline_builder import...")

    sys.path.insert(0, 'velociraptor_agent')

    try:
        from timeline_builder import TimelineBuilder
        print("   ✅ TimelineBuilder imported successfully")

        # Test with sample data
        builder = TimelineBuilder("C.test", output_dir="test_timeline_output")
        sample_data = {
            "netstat": {
                "content": [
                    {
                        "type": "text",
                        "text": json.dumps({
                            "Timestamp": "2025-10-06T10:00:00Z",
                            "Laddr": "127.0.0.1",
                            "Lport": "8080",
                            "Raddr": "127.0.0.1",
                            "Rport": "9090",
                            "Status": "ESTABLISHED",
                            "Name": "test.exe",
                            "Pid": "1234"
                        })
                    }
                ]
            }
        }

        events = builder.build_timeline(sample_data)
        if events:
            print(f"   ✅ Successfully created {len(events)} test events")
            return True
        else:
            print("   ❌ No events created from test data")
            return False

    except Exception as e:
        print(f"   ❌ Import failed: {e}")
        import traceback
        traceback.print_exc()
        return False

def check_latest_triage_file():
    """Check latest triage file for timeline data"""
    print("\n6. Checking latest triage file...")

    results_dir = Path("triage_results")
    if not results_dir.exists():
        print("   ⚠️  triage_results directory not found")
        return

    triage_files = list(results_dir.glob("triage_*.json"))
    if not triage_files:
        print("   ⚠️  No triage files found")
        return

    latest_file = max(triage_files, key=lambda p: p.stat().st_mtime)
    print(f"   Latest: {latest_file.name}")

    with open(latest_file, 'r') as f:
        data = json.load(f)

    if 'timeline' in data:
        timeline = data['timeline']
        total = timeline.get('total_events', 0)
        if total > 0:
            print(f"   ✅ Has timeline with {total} events")
        else:
            print(f"   ❌ Timeline has 0 events")
            if 'message' in timeline:
                print(f"   Message: {timeline['message']}")
    else:
        print("   ❌ No timeline key in data")

def main():
    print("=" * 60)
    print("Timeline Issue Diagnosis and Fix")
    print("=" * 60)

    all_ok = True

    # Run checks
    if not check_timeline_builder_exists():
        all_ok = False

    if not check_velociraptor_agent_import():
        all_ok = False

    pids = check_api_server_running()

    clear_python_cache()

    if not test_timeline_builder_import():
        all_ok = False

    check_latest_triage_file()

    # Print summary
    print("\n" + "=" * 60)
    print("Summary")
    print("=" * 60)

    if all_ok and not pids:
        print("\n✅ All checks passed!")
        print("\nNext steps:")
        print("  1. Start API server:")
        print("     cd velociraptor_agent && python velociraptor_api.py")
        print("  2. Run new analysis from web interface")
        print("  3. Timeline should appear!")

    elif all_ok and pids:
        print("\n⚠️  Code is OK but API server needs restart!")
        print("\nNext steps:")
        print(f"  1. Kill existing server(s): kill {' '.join(pids)}")
        print("  2. Start API server:")
        print("     cd velociraptor_agent && python velociraptor_api.py")
        print("  3. Run new analysis from web interface")

    else:
        print("\n❌ Issues found! Please check the output above.")
        print("\nTry:")
        print("  1. Fix any import or file errors")
        print("  2. Run this script again")
        print("  3. Restart API server")

    print("\n" + "=" * 60)

if __name__ == "__main__":
    main()
