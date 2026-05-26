import sys
from unittest.mock import MagicMock

# Mock dependencies before importing the module under test
sys.modules["yaml"] = MagicMock()
sys.modules["grpc"] = MagicMock()
sys.modules["pyvelociraptor"] = MagicMock()

import os
# Add the path to the module
sys.path.append("/Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2")
import velociraptor_api
from unittest.mock import patch

def test_fix():
    print("Starting verification test with mocked dependencies...")
    # Mock result with None values
    mock_results = [{
        "os_info": {"hostname": "test-host", "system": "Linux"},
        "client_id": "C.12345",
        "last_seen_at": None,
        "ping": None
    }, {
        "os_info": {"hostname": "host-with-data", "system": "Windows"},
        "client_id": "C.67890",
        "last_seen_at": 1705221093000000000,
        "ping": 5000000
    }]
    
    with patch('velociraptor_api.run_vql_query', return_value=mock_results):
        try:
            clients = velociraptor_api.list_available_clients()
            print(f"Result: {clients}")
            
            # Check host with None values
            assert clients[0]["last_seen_at"] == 0
            assert clients[0]["ping"] == 0
            
            # Check host with actual values
            assert clients[1]["last_seen_at"] == 1705221093.0
            assert clients[1]["ping"] == 5.0
            
            print("Verification test passed!")
        except Exception as e:
            print(f"Verification test failed: {e}")
            import traceback
            traceback.print_exc()
            sys.exit(1)

if __name__ == "__main__":
    test_fix()
