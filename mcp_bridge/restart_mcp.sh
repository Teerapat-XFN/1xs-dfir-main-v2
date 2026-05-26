#!/bin/bash

echo "Starting Velociraptor MCP Server..."
cd /Users/arsene/code/velociraptor/mcp-velociraptor-sse-v2
npm exec supergateway --stdio /Users/arsene/code/velociraptor/env312/bin/python mcp_velociraptor_bridge.py --port 8800 --baseUrl
