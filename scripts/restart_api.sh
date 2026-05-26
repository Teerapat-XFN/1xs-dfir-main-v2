#!/bin/bash
# Script to properly restart API server with fresh code

echo "=========================================="
echo "Restarting Velociraptor API Server"
echo "=========================================="

# 1. Kill existing API server
echo ""
echo "1. Stopping existing API server..."
pkill -f "python.*velociraptor_api.py" && echo "✅ Stopped existing server" || echo "⚠️  No running server found"

# 2. Clear Python cache
echo ""
echo "2. Clearing Python cache..."
find velociraptor_agent -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null && echo "✅ Cleared __pycache__" || echo "✅ No cache to clear"
find velociraptor_agent -name "*.pyc" -delete 2>/dev/null && echo "✅ Cleared .pyc files" || echo "✅ No .pyc files"

# 3. Verify timeline_builder.py exists
echo ""
echo "3. Verifying timeline_builder.py..."
if [ -f "velociraptor_agent/timeline_builder.py" ]; then
    echo "✅ timeline_builder.py found"
    lines=$(wc -l < velociraptor_agent/timeline_builder.py)
    echo "   Lines: $lines"
else
    echo "❌ timeline_builder.py NOT FOUND"
    exit 1
fi

# 4. Verify velociraptor_agent.py has timeline import
echo ""
echo "4. Verifying timeline import in velociraptor_agent.py..."
if grep -q "from timeline_builder import" velociraptor_agent/velociraptor_agent.py; then
    echo "✅ Timeline import found"
else
    echo "❌ Timeline import NOT FOUND"
    exit 1
fi

# 5. Start API server
echo ""
echo "5. Starting API server..."
cd velociraptor_agent
python velociraptor_api.py &
API_PID=$!

# Wait a bit for server to start
sleep 3

# 6. Check if server is running
echo ""
echo "6. Checking server status..."
if ps -p $API_PID > /dev/null; then
    echo "✅ API server started (PID: $API_PID)"
    echo ""
    echo "=========================================="
    echo "✅ API Server is now running!"
    echo "=========================================="
    echo ""
    echo "To view logs:"
    echo "  tail -f velociraptor_agent/velociraptor_api_debug.log"
    echo ""
    echo "To stop server:"
    echo "  kill $API_PID"
    echo ""
else
    echo "❌ Failed to start API server"
    exit 1
fi
