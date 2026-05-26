#!/usr/bin/env python3
"""
Query Velociraptor to find all sources in Generic.Client.Info artifact
"""
import sys
sys.path.insert(0, '/Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2')

from velociraptor_api import init_stub, run_vql_query

# Initialize the stub
init_stub('/Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2/api_client.yaml')

# Query to get artifact definition
vql = """
SELECT * FROM artifact_definitions(name='Generic.Client.Info')
"""

print("Querying artifact definition...")
try:
    result = run_vql_query(vql)
    print(f"\nResult type: {type(result)}")
    print(f"Result length: {len(result) if isinstance(result, list) else 'N/A'}")

    if isinstance(result, list) and len(result) > 0:
        import json
        print("\nFull artifact definition:")
        print(json.dumps(result[0], indent=2, default=str))

        # Try to extract sources
        if 'sources' in result[0]:
            print("\n\nAvailable sources:")
            for source in result[0]['sources']:
                if isinstance(source, dict) and 'name' in source:
                    print(f"  - {source['name']}")
    else:
        print(f"Result: {result}")
except Exception as e:
    print(f"Error: {e}")
    import traceback
    traceback.print_exc()
