#!/usr/bin/env python3
"""
Test script for timezone functionality in Velociraptor MCP SSE
"""

import asyncio
import sys
import os

# Add the velociraptor_agent directory to the path
sys.path.append(os.path.join(os.path.dirname(__file__), 'velociraptor_agent'))

from velociraptor_api import search_client_info

async def test_timezone_functionality():
    """Test the timezone functionality"""
    print("Testing timezone functionality...")

    # Test with a known hostname (replace with actual hostname from your Velociraptor setup)
    test_hostname = "test-client"  # Replace with actual hostname

    try:
        result = await search_client_info(test_hostname)
        print(f"Result: {result}")

        if result and result.get("success") and result.get("client"):
            client_info = result["client"]
            timezone_info = client_info.get("timezone", "Not found")

            print(f"Client ID: {client_info.get('client_id')}")
            print(f"Hostname: {client_info.get('hostname')}")
            print(f"Timezone: {timezone_info}")

            if timezone_info != "Unknown":
                print("✅ Timezone functionality working!")
                return True
            else:
                print("⚠️  Timezone still showing as Unknown")
                return False
        else:
            print("❌ Failed to get client info")
            return False

    except Exception as e:
        print(f"❌ Error testing timezone functionality: {e}")
        return False

def main():
    """Main test function"""
    print("Velociraptor Timezone Functionality Test")
    print("=" * 50)

    # Run the async test
    result = asyncio.run(test_timezone_functionality())

    if result:
        print("\n✅ Test completed successfully!")
        sys.exit(0)
    else:
        print("\n❌ Test failed!")
        sys.exit(1)

if __name__ == "__main__":
    main()