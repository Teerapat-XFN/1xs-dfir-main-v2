#!/usr/bin/env python3
"""
Test Generic.Client.Info artifact directly
"""
from velociraptor_api import *

# Initialize
api_client_config = "/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml"
init_stub(api_client_config)

client_id = "C.1dacb68f8d6a6c22"
artifact = "Generic.Client.Info"

print(f"Testing {artifact} artifact...")
print(f"Client ID: {client_id}")
print("="*60)

# Test 1: Check if client is online
print("\n1. Checking client status...")
vql_status = f"SELECT client_id, last_seen_at FROM clients(client_id='{client_id}')"
try:
    status = run_vql_query(vql_status)
    print(f"   Status: {status}")
except Exception as e:
    print(f"   Error: {e}")

# Test 2: Try direct artifact collection (without realtime monitoring)
print("\n2. Testing direct artifact collection...")
vql_direct = f"""
LET collection <= collect_client(urgent='TRUE', client_id='{client_id}', artifacts='{artifact}')
SELECT * FROM collection
"""
try:
    result = run_vql_query(vql_direct)
    print(f"   Collection started: {result}")
except Exception as e:
    print(f"   Error: {e}")

# Test 3: Try with realtime_collection function
print("\n3. Testing realtime_collection function...")
try:
    result = realtime_collection(client_id, artifact, "", "*", "")
    print(f"   Result type: {type(result)}")
    print(f"   Result length: {len(result) if isinstance(result, list) else 'N/A'}")
    print(f"   Result: {result}")
except Exception as e:
    print(f"   Error: {e}")

# Test 4: Try a simpler artifact that we know works (like Windows.KapeFiles.Targets)
print("\n4. Testing with a known working artifact (Generic.Client.Info/BasicInformation)...")
try:
    result = realtime_collection(client_id, "Generic.Client.Info/BasicInformation", "", "*", "")
    print(f"   Result type: {type(result)}")
    print(f"   Result length: {len(result) if isinstance(result, list) else 'N/A'}")
    if isinstance(result, list) and len(result) > 0:
        print(f"   First item keys: {list(result[0].keys()) if isinstance(result[0], dict) else 'N/A'}")
except Exception as e:
    print(f"   Error: {e}")

print("\n" + "="*60)
