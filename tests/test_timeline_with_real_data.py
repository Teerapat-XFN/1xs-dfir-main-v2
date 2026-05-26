#!/usr/bin/env python3
"""
Test Timeline Builder with real triage data
"""

import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'velociraptor_agent'))

import json
from pathlib import Path
from timeline_builder import TimelineBuilder

def test_with_real_data():
    """Test Timeline Builder with real triage data"""
    print("=" * 60)
    print("Testing Timeline Builder with Real Data")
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
    print(f"\n📂 Loading: {latest_file.name}")

    # Load data
    with open(latest_file, 'r', encoding='utf-8') as f:
        data = json.load(f)

    print(f"✅ Loaded {len(data)} keys")

    # Extract client_id
    client_id = data.get('analysis_info', {}).get('client_id', 'unknown')

    # Create timeline builder
    builder = TimelineBuilder(
        client_id=client_id,
        output_dir="test_timeline_output"
    )

    print(f"\n🔨 Building timeline for client: {client_id}")

    # Build timeline
    timeline_events = builder.build_timeline(data)

    print(f"\n✅ Timeline created with {len(timeline_events)} events")

    if timeline_events:
        # Display sample events
        print("\n📋 Sample Timeline Events (first 10):")
        print("-" * 60)
        for i, event in enumerate(timeline_events[:10], 1):
            print(f"\n{i}. {event['icon']} {event['title']}")
            print(f"   🕐 {event['timestamp']}")
            print(f"   📊 Type: {event['event_type']}")
            print(f"   ⚠️  Priority: {event['priority']}")
            print(f"   🔧 Tool: {event['tool_name']}")

        # Save timeline
        print("\n💾 Saving timeline...")
        timeline_file = builder.save_timeline(timeline_events)
        print(f"✅ Saved to: {timeline_file}")

        # Statistics
        print("\n📊 Timeline Statistics:")
        print("-" * 60)

        # By priority
        priority_counts = {}
        for event in timeline_events:
            priority = event['priority']
            priority_counts[priority] = priority_counts.get(priority, 0) + 1

        print("\nBy Priority:")
        for priority in ['critical', 'high', 'medium', 'low']:
            count = priority_counts.get(priority, 0)
            if count > 0:
                print(f"  {priority.upper()}: {count}")

        # By event type
        type_counts = {}
        for event in timeline_events:
            event_type = event['event_type']
            type_counts[event_type] = type_counts.get(event_type, 0) + 1

        print("\nTop Event Types:")
        sorted_types = sorted(type_counts.items(), key=lambda x: x[1], reverse=True)
        for event_type, count in sorted_types[:10]:
            print(f"  {event_type}: {count}")

        # By tool
        tool_counts = {}
        for event in timeline_events:
            tool_name = event['tool_name']
            tool_counts[tool_name] = tool_counts.get(tool_name, 0) + 1

        print("\nBy Tool:")
        for tool_name, count in sorted(tool_counts.items(), key=lambda x: x[1], reverse=True):
            print(f"  {tool_name}: {count}")

    else:
        print("\n⚠️  No timeline events were generated")
        print("\nDebugging information:")

        # Check what data we have
        for key, value in data.items():
            if key in ['analysis_info', 'ai_analysis', 'timeline']:
                continue

            print(f"\n🔧 {key}:")
            print(f"   Type: {type(value).__name__}")

            if isinstance(value, dict):
                print(f"   Keys: {list(value.keys())[:5]}")
                if 'content' in value:
                    content = value['content']
                    print(f"   Content type: {type(content).__name__}")
                    if isinstance(content, list):
                        print(f"   Content items: {len(content)}")
                        if content and isinstance(content[0], dict):
                            print(f"   First item keys: {list(content[0].keys())}")
                            if 'text' in content[0]:
                                try:
                                    text = content[0]['text']
                                    if isinstance(text, str):
                                        parsed = json.loads(text)
                                        print(f"   Parsed data type: {type(parsed).__name__}")
                                        if isinstance(parsed, dict):
                                            print(f"   Parsed keys: {list(parsed.keys())[:10]}")
                                except:
                                    pass

    print("\n" + "=" * 60)
    print("Test Completed")
    print("=" * 60)

if __name__ == "__main__":
    test_with_real_data()
