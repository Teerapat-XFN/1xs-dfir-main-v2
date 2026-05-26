#!/usr/bin/env python3
import sys
sys.path.insert(0, '/Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2')

from velociraptor_api import init_stub, realtime_collection

# Initialize the stub
init_stub('/Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2/api_client.yaml')

client_id = "C.e3c69b86c60bdc51"

# Test different sources
sources = [
    "",  # No source
    "/BasicInformation",
    "/Users",
    "/WindowsInfo",
    "/Metadata"
]

for source in sources:
    artifact = f"Generic.Client.Info{source}"
    print(f"\n{'='*60}")
    print(f"Testing artifact: {artifact}")
    print('='*60)

    try:
        result = realtime_collection(client_id, artifact, "", "*", "")
        print(f"Result type: {type(result)}")
        print(f"Result length: {len(result) if isinstance(result, list) else 'N/A'}")

        if isinstance(result, list) and len(result) > 0:
            print(f"First item keys: {list(result[0].keys())}")
            print(f"Data preview: {result[0]}")
        else:
            print(f"Empty or non-list result: {result}")
    except Exception as e:
        print(f"Error: {e}")
