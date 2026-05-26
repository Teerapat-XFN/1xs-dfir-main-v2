#!/bin/bash
# Start Forensic Triage Progress API Server

cd "$(dirname "$0")"

echo "======================================"
echo "Forensic Triage Progress API Server"
echo "======================================"
echo ""

# Use virtual environment python
PYTHON="/Users/arsene/code/velociraptor/env312/bin/python"

if [ ! -f "$PYTHON" ]; then
    echo "Error: Python not found at $PYTHON"
    echo "Please update the PYTHON variable in this script"
    exit 1
fi

echo "Starting server..."
echo "API Documentation: http://localhost:8000/docs"
echo "API Base URL: http://localhost:8000"
echo ""
echo "Press Ctrl+C to stop"
echo ""

# Start the server
$PYTHON forensic_triage_progress_api.py
