#!/bin/bash

# Script สำหรับ package ไฟล์เพื่อไป deploy บนเครื่องอื่น

set -e

echo "=========================================="
echo "Package Files for Deployment"
echo "=========================================="

# สร้าง temp directory
TEMP_DIR="deployment_package_$(date +%Y%m%d_%H%M%S)"
mkdir -p "$TEMP_DIR"

echo "Creating deployment package in: $TEMP_DIR"

# Copy main application
echo "📦 Copying main application files..."
rsync -av --progress \
  --exclude='node_modules' \
  --exclude='velociraptor_agent/env' \
  --exclude='volatility_agent/env' \
  --exclude='dist' \
  --exclude='.env' \
  --exclude='logs' \
  --exclude='triage_results' \
  --exclude='__pycache__' \
  --exclude='**/__pycache__' \
  --exclude='.git' \
  --exclude='.DS_Store' \
  --exclude='*.pyc' \
  --exclude='*.log' \
  ./ "$TEMP_DIR/consolidate_web_sse_v2/"

# Copy MCP bridge
echo "📦 Copying MCP bridge files..."
rsync -av --progress \
  --exclude='.env' \
  --exclude='__pycache__' \
  --exclude='**/__pycache__' \
  --exclude='.git' \
  --exclude='.DS_Store' \
  --exclude='*.pyc' \
  ../velociraptor/mcp-velociraptor-sse-v2/ "$TEMP_DIR/mcp-velociraptor-sse-v2/"

# สร้าง tar file
echo "📦 Creating tar archive..."
tar czf "${TEMP_DIR}.tar.gz" "$TEMP_DIR"

# ลบ temp directory
rm -rf "$TEMP_DIR"

# แสดงผลลัพธ์
echo ""
echo "✅ Package created successfully!"
echo ""
echo "File: ${TEMP_DIR}.tar.gz"
echo "Size: $(du -h ${TEMP_DIR}.tar.gz | cut -f1)"
echo ""
echo "To deploy on another machine:"
echo "1. Upload file: scp ${TEMP_DIR}.tar.gz user@server:/opt/"
echo "2. SSH to server: ssh user@server"
echo "3. Extract: cd /opt && tar xzf ${TEMP_DIR}.tar.gz"
echo "4. Configure .env files"
echo "5. Deploy: cd ${TEMP_DIR}/consolidate_web_sse_v2 && docker-compose up -d"
echo ""
