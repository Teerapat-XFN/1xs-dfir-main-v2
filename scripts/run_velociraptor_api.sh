#!/bin/bash

# Script สำหรับรัน Velociraptor Triage Analysis API

echo "=== Velociraptor Triage Analysis API ==="
echo "Starting API server..."

# ตรวจสอบว่า Python virtual environment มีอยู่หรือไม่
if [ ! -d "/Users/arsene/code/velociraptor/mcp-velociraptor/venv" ]; then
    echo "Error: Python virtual environment not found at /Users/arsene/code/velociraptor/mcp-velociraptor/venv"
    echo "Please create the virtual environment first:"
    echo "cd /Users/arsene/code/velociraptor/mcp-velociraptor"
    echo "python -m venv venv"
    echo "source venv/bin/activate"
    echo "pip install -r requirements.txt"
    exit 1
fi

# เปลี่ยนไปยังโฟลเดอร์ velociraptor_agent
cd /Users/arsene/code/consolidate_web/velociraptor_agent

# ตรวจสอบว่าไฟล์ .env มีอยู่หรือไม่
if [ ! -f ".env" ]; then
    echo "Warning: .env file not found. Creating one..."
    echo "OPENROUTER_API_KEY=your_openrouter_api_key_here" > .env
    echo "Please edit .env file and add your OpenRouter API key"
fi

# รัน API server
echo "API will be available at: http://localhost:8001"
echo "Press Ctrl+C to stop the server"
echo ""

python velociraptor_api.py 