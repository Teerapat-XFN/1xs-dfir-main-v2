#!/usr/bin/env python3
"""
Debug script to find why timeline_events is empty
"""
import json
import sys
from datetime import datetime
from velociraptor_agent.timeline_builder import TimelineBuilder

def debug_add_events(tool_name: str, tool_data):
    """Debug version of add_events_from_tool with detailed logging"""

    print(f"\n{'='*60}")
    print(f"DEBUG: Processing {tool_name}")
    print(f"{'='*60}")

    # Step 1: Check if tool_data is empty
    if not tool_data:
        print("❌ STOPPED: tool_data is empty or None")
        return
    print(f"✅ Step 1: tool_data exists (type: {type(tool_data).__name__})")

    # Step 2: Handle MCP response format
    actual_data = tool_data
    if isinstance(tool_data, dict) and 'content' in tool_data:
        print(f"✅ Step 2: Found MCP 'content' wrapper, unwrapping...")
        content = tool_data['content']
        print(f"   Content type: {type(content).__name__}")

        parsed_items = []
        if isinstance(content, list):
            print(f"   Content is list with {len(content)} items")
            for i, content_item in enumerate(content):
                if isinstance(content_item, dict) and 'text' in content_item:
                    try:
                        text_data = content_item['text']
                        if isinstance(text_data, str):
                            parsed_data = json.loads(text_data)
                            if isinstance(parsed_data, list):
                                parsed_items.extend(parsed_data)
                                print(f"   ✅ Item {i}: Parsed {len(parsed_data)} items from JSON")
                            else:
                                parsed_items.append(parsed_data)
                                print(f"   ✅ Item {i}: Parsed 1 item from JSON")
                        else:
                            parsed_items.append(text_data)
                            print(f"   ✅ Item {i}: Added text_data directly")
                    except json.JSONDecodeError as e:
                        print(f"   ❌ Item {i}: JSON decode failed: {e}")
                    except Exception as e:
                        print(f"   ❌ Item {i}: Error: {e}")

        actual_data = parsed_items if parsed_items else content
        print(f"   Result: {len(parsed_items) if parsed_items else 'using content directly'} items")
    else:
        print(f"✅ Step 2: No MCP wrapper detected")

    # Step 3: Convert to list
    items = actual_data if isinstance(actual_data, list) else [actual_data]
    print(f"✅ Step 3: Converted to list with {len(items)} items")

    if not items:
        print("❌ STOPPED: No items to process")
        return

    # Step 4: Check first few items
    print(f"\n📋 Inspecting first 3 items:")
    for i, item in enumerate(items[:3]):
        print(f"\n  Item {i}:")
        print(f"    Type: {type(item).__name__}")

        if not isinstance(item, dict):
            print(f"    ❌ Not a dict! Skipping...")
            continue

        print(f"    ✅ Is dict with {len(item)} keys")
        print(f"    Keys: {list(item.keys())[:10]}...")  # First 10 keys

        # Step 5: Try to extract datetime
        builder = TimelineBuilder("debug_client")
        dt = builder.extract_datetime_from_item(item, tool_name)

        if not dt:
            print(f"    ❌ NO DATETIME FOUND!")
            print(f"    Available datetime-like keys:")
            datetime_keywords = ['time', 'date', 'Time', 'Date', 'Timestamp', 'Modified', 'Created', 'Execution']
            found_keys = [k for k in item.keys() if any(kw in k for kw in datetime_keywords)]
            if found_keys:
                print(f"      {found_keys}")
                for key in found_keys[:3]:
                    print(f"        {key}: {item[key]} (type: {type(item[key]).__name__})")
            else:
                print(f"      No datetime-like keys found!")
        else:
            print(f"    ✅ DATETIME FOUND: {dt.isoformat()}")
            print(f"       Unix timestamp: {int(dt.timestamp())}")

    # Step 6: Count how many would be added
    builder = TimelineBuilder("debug_client")
    valid_count = 0
    invalid_count = 0
    not_dict_count = 0

    for item in items:
        if not isinstance(item, dict):
            not_dict_count += 1
            continue

        dt = builder.extract_datetime_from_item(item, tool_name)
        if dt:
            valid_count += 1
        else:
            invalid_count += 1

    print(f"\n📊 SUMMARY:")
    print(f"  Total items: {len(items)}")
    print(f"  Not dict: {not_dict_count}")
    print(f"  Dict without datetime: {invalid_count}")
    print(f"  ✅ Would be added: {valid_count}")

    if valid_count == 0:
        print(f"\n❌ PROBLEM: No events would be added!")
        print(f"   Reason: All items are either not dicts or missing datetime fields")

if __name__ == "__main__":
    # Example: Test with sample data
    if len(sys.argv) > 1:
        # Load from JSON file
        with open(sys.argv[1], 'r') as f:
            data = json.load(f)

        # Get tool name from filename or argument
        tool_name = sys.argv[2] if len(sys.argv) > 2 else "unknown_tool"

        debug_add_events(tool_name, data)
    else:
        print("Usage: python debug_timeline.py <json_file> <tool_name>")
        print("\nOr import and use: debug_add_events(tool_name, tool_data)")
