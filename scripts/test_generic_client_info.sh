#!/bin/bash

echo "============================================================"
echo "Testing Generic.Client.Info API"
echo "============================================================"
echo ""
echo "This will call the API and display detailed debug output"
echo "on the API server terminal."
echo ""

CLIENT_ID="C.1dacb68f8d6a6c22"

echo "Client ID: $CLIENT_ID"
echo ""
echo "Making API request..."
echo ""

curl -X POST http://localhost:9001/api/triage/generic-client-info \
  -H 'Content-Type: application/json' \
  -d "{\"client_id\": \"$CLIENT_ID\"}" \
  2>&1 | python3 -m json.tool

echo ""
echo "============================================================"
echo "Check the API server terminal for detailed debug output"
echo "============================================================"
echo ""
echo "Expected output on API server terminal:"
echo "  - MCP Response details"
echo "  - Content items processing"
echo "  - File save confirmation"
echo ""
echo "If successful, check for JSON file at:"
echo "  triage_results/client_info_${CLIENT_ID}_*.json"
echo ""
