#!/Users/arsene/code/velociraptor/env312/bin/python
# -*- coding: utf-8 -*-
"""
Test script for Memory Collection API
"""
import asyncio
from memory_collection_api import get_recent_collections

async def test_recent_collections():
    """Test fetching recent memory collections"""
    print("Testing Memory Collection API...")
    print("-" * 60)

    try:
        # Test with 24 hours
        response = await get_recent_collections(hours=24)

        print(f"✓ Success: {response.success}")
        print(f"✓ Count: {response.count}")
        print(f"✓ Collections: {len(response.collections)}")
        print()

        if response.collections:
            print("Recent Collections:")
            print("-" * 60)
            for i, collection in enumerate(response.collections, 1):
                print(f"\n{i}. {collection.hostname or collection.client_id}")
                print(f"   Artifact: {collection.artifact_name}")
                print(f"   Flow ID: {collection.flow_id}")
                print(f"   Status: {collection.status}")
                print(f"   Created: {collection.create_time}")
                print(f"   Duration: {collection.duration}s")
                print(f"   Size: {collection.total_bytes} bytes")
                if collection.download_url:
                    print(f"   Download: {collection.download_url}")
                if collection.vfs_url:
                    print(f"   VFS: {collection.vfs_url}")
        else:
            print("No memory collections found in the last 24 hours")

    except Exception as e:
        print(f"✗ Error: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(test_recent_collections())
