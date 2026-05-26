#!/bin/bash

echo "============================================================"
echo "Triggering Installed Programs Statistics Display"
echo "============================================================"
echo ""
echo "This will trigger the statistics to be displayed on the"
echo "API server terminal (where velociraptor_api.py is running)"
echo ""

# Get list of clients
echo "1. Getting list of analyzed clients..."
CLIENTS=$(curl -s http://localhost:9001/api/triage/clients | python3 -c "import sys, json; data = json.load(sys.stdin); print(' '.join(data.get('clients', [])))" 2>/dev/null)

if [ -z "$CLIENTS" ]; then
    echo "   ❌ No analyzed clients found"
    echo "   Please run an analysis with 'windows_sys_programs' tool first"
    exit 1
fi

echo "   ✅ Found clients: $CLIENTS"
echo ""

# Get first client
FIRST_CLIENT=$(echo $CLIENTS | awk '{print $1}')

echo "2. Loading results for client: $FIRST_CLIENT"
echo "   This will display statistics on the API server terminal..."
echo ""

# Make the request
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:9001/api/triage/results/$FIRST_CLIENT)

if [ "$HTTP_CODE" = "200" ]; then
    echo "   ✅ Request successful (HTTP $HTTP_CODE)"
    echo ""
    echo "============================================================"
    echo "📺 NOW CHECK THE API SERVER TERMINAL"
    echo "============================================================"
    echo ""
    echo "You should see output like this:"
    echo ""
    echo "============================================================"
    echo "📦 INSTALLED PROGRAMS STATISTICS (Loaded Results)"
    echo "============================================================"
    echo "   Client ID: $FIRST_CLIENT"
    echo "   Total items collected: XX"
    echo "   ✅ Items with DisplayName: XX"
    echo "   ❌ Items without DisplayName (filtered): XX"
    echo "============================================================"
    echo ""
else
    echo "   ❌ Request failed (HTTP $HTTP_CODE)"
fi
