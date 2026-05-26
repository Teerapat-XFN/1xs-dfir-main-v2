#!/bin/bash

# Script to test Docker build locally

set -e

echo "=========================================="
echo "Testing Docker Build"
echo "=========================================="
echo ""

# Check if requirements.docker.txt exists
if [ ! -f "requirements.docker.txt" ]; then
    echo "❌ Error: requirements.docker.txt not found"
    echo "This file is required for Docker build"
    exit 1
fi

echo "✓ requirements.docker.txt found"
echo ""

# Test build
echo "Building Docker image (this may take 5-10 minutes)..."
echo ""

docker build -t velociraptor-web-test:latest .

if [ $? -eq 0 ]; then
    echo ""
    echo "=========================================="
    echo "✅ Build successful!"
    echo "=========================================="
    echo ""
    echo "Image: velociraptor-web-test:latest"
    echo ""
    echo "To run the container:"
    echo "  docker run -p 8000:8000 velociraptor-web-test:latest"
    echo ""
    echo "To use with docker-compose:"
    echo "  docker-compose up -d"
else
    echo ""
    echo "=========================================="
    echo "❌ Build failed!"
    echo "=========================================="
    echo ""
    echo "Common issues:"
    echo "1. Check if requirements.docker.txt is properly formatted"
    echo "2. Verify all source files exist"
    echo "3. Check Docker logs above for specific error"
    exit 1
fi
