#!/usr/bin/env python3
"""
Debug script to check actual data structure from triage results
"""

import json
import os
import sys
from pathlib import Path

def debug_timeline_data():
    """Debug timeline data structure"""
    print("=" * 60)
    print("Debugging Timeline Data Structure")
    print("=" * 60)

    # Find latest triage result file
    results_dir = Path("triage_results")
    if not results_dir.exists():
        print("❌ triage_results directory not found")
        return

    triage_files = list(results_dir.glob("triage_*.json"))
    if not triage_files:
        print("❌ No triage result files found")
        return

    # Get latest file
    latest_file = max(triage_files, key=lambda p: p.stat().st_mtime)
    print(f"\n📂 Latest file: {latest_file}")
    print(f"   Modified: {os.path.getmtime(latest_file)}")

    # Load data
    with open(latest_file, 'r', encoding='utf-8') as f:
        data = json.load(f)

    print(f"\n📊 Top-level keys: {list(data.keys())}")

    # Check timeline
    if 'timeline' in data:
        timeline = data['timeline']
        print(f"\n✅ Timeline found!")
        print(f"   Timeline keys: {list(timeline.keys())}")

        if 'events' in timeline:
            events = timeline['events']
            print(f"   Total events: {len(events)}")
        else:
            print("   ❌ No 'events' key in timeline")

        if 'message' in timeline:
            print(f"   ⚠️  Message: {timeline['message']}")

        if 'error' in timeline:
            print(f"   ❌ Error: {timeline['error']}")
    else:
        print("\n❌ No timeline in data")

    # Check each tool's data structure
    print("\n" + "=" * 60)
    print("Checking Tool Data Structures")
    print("=" * 60)

    tools_to_check = [
        'netstat', 'scheduled_tasks', 'amcache', 'userassist',
        'shimcache', 'prefetch', 'bam',
        'windows_eventlogs_rdp_auth', 'windows_eventlogs_powershell_scriptblock',
        'windows_eventlogs_cleared', 'pslist'
    ]

    for tool_name in tools_to_check:
        if tool_name in data:
            tool_data = data[tool_name]
            print(f"\n🔧 {tool_name}:")
            print(f"   Type: {type(tool_data).__name__}")

            if isinstance(tool_data, list):
                print(f"   Items: {len(tool_data)}")
                if tool_data:
                    first_item = tool_data[0]
                    print(f"   First item type: {type(first_item).__name__}")
                    if isinstance(first_item, dict):
                        print(f"   First item keys: {list(first_item.keys())[:10]}")

                        # Check for datetime fields
                        datetime_fields = [
                            'Timestamp', 'TimeStamp', 'timestamp',
                            'Mtime', 'ModTime', 'ModificationTime',
                            'KeyMTime', 'LastExecution', 'LastExecuted',
                            'LastRunTimes', 'ExecutionTime', 'EventTime',
                            'TimeCreated', 'CreateTime', 'StartTime'
                        ]

                        found_datetime_fields = []
                        for field in datetime_fields:
                            if field in first_item:
                                found_datetime_fields.append(field)
                                print(f"   ✅ Found datetime field: {field} = {first_item[field]}")

                        if not found_datetime_fields:
                            print(f"   ⚠️  No datetime fields found")
                            print(f"   Available fields: {list(first_item.keys())}")
                    else:
                        print(f"   ⚠️  First item is not a dict: {first_item}")
            elif isinstance(tool_data, dict):
                print(f"   Keys: {list(tool_data.keys())[:10]}")

                # Check if it's a wrapped response
                if 'content' in tool_data:
                    print(f"   ⚠️  Has 'content' wrapper")
                    content = tool_data['content']
                    print(f"   Content type: {type(content).__name__}")
                    if isinstance(content, list) and content:
                        print(f"   Content items: {len(content)}")
                        first_content = content[0]
                        print(f"   First content type: {type(first_content).__name__}")
                        if isinstance(first_content, dict):
                            print(f"   First content keys: {list(first_content.keys())[:10]}")

    print("\n" + "=" * 60)
    print("Debug Completed")
    print("=" * 60)

if __name__ == "__main__":
    debug_timeline_data()
