#!/usr/bin/env python3
"""
Test API endpoint to check timeline data in response
"""

import requests
import json

API_BASE_URL = "http://localhost:9001"

def test_api_timeline():
    """Test if timeline data is returned from API"""
    print("=" * 60)
    print("Testing Timeline Data in API Response")
    print("=" * 60)

    # Get list of analyzed clients
    print("\n1. Getting list of analyzed clients...")
    response = requests.get(f"{API_BASE_URL}/api/triage/clients")

    if not response.ok:
        print("❌ Failed to get clients list")
        return

    clients_data = response.json()
    clients = clients_data.get('clients', [])

    if not clients:
        print("❌ No analyzed clients found")
        print("   Please run triage analysis first")
        return

    print(f"✅ Found {len(clients)} analyzed clients")

    # Use first client
    client_id = clients[0]
    print(f"\n2. Loading results for client: {client_id}")

    response = requests.get(f"{API_BASE_URL}/api/triage/results/{client_id}")

    if not response.ok:
        print(f"❌ Failed to get results: {response.status_code}")
        return

    results_data = response.json()

    if 'data' not in results_data:
        print("❌ No data field in response")
        print(f"   Response keys: {list(results_data.keys())}")
        return

    data = results_data['data']

    print(f"✅ Got results")
    print(f"   Data keys: {list(data.keys())}")

    # Check for timeline
    print("\n3. Checking for timeline data...")

    if 'timeline' in data:
        timeline = data['timeline']
        print("✅ Timeline data found!")
        print(f"   Timeline keys: {list(timeline.keys())}")

        if 'events' in timeline:
            events = timeline['events']
            print(f"   Total events: {len(events)}")

            if events:
                print("\n4. Sample timeline events (first 3):")
                print("-" * 60)
                for i, event in enumerate(events[:3], 1):
                    print(f"\n   {i}. {event.get('icon', '📄')} {event.get('title', 'No title')}")
                    print(f"      Timestamp: {event.get('timestamp', 'N/A')}")
                    print(f"      Type: {event.get('event_type', 'N/A')}")
                    print(f"      Priority: {event.get('priority', 'N/A')}")
                    print(f"      Tool: {event.get('tool_name', 'N/A')}")
            else:
                print("⚠️  Timeline has no events")
        else:
            print("⚠️  Timeline has no events field")

        if 'summary' in timeline:
            summary = timeline['summary']
            print("\n5. Timeline Summary:")
            print("-" * 60)
            print(f"   Earliest event: {summary.get('earliest_event', 'N/A')}")
            print(f"   Latest event: {summary.get('latest_event', 'N/A')}")
            print(f"   Event types: {', '.join(summary.get('event_types', []))}")
            print(f"   Tools used: {', '.join(summary.get('tools_used', []))}")
    else:
        print("❌ No timeline data in results")
        print("\nAvailable data fields:")
        for key in data.keys():
            if isinstance(data[key], list):
                print(f"   - {key}: {len(data[key])} items")
            elif isinstance(data[key], dict):
                print(f"   - {key}: {len(data[key])} keys")
            else:
                print(f"   - {key}: {type(data[key]).__name__}")

    print("\n" + "=" * 60)
    print("API Timeline Test Completed")
    print("=" * 60)

if __name__ == "__main__":
    test_api_timeline()
