#!/bin/bash
# Production Deployment Script for Velociraptor Forensic Triage Web Application
# This script automates the Docker deployment process

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Print with color
print_info() {
    echo -e "${BLUE}ℹ ${NC}$1"
}

print_success() {
    echo -e "${GREEN}✓${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}⚠${NC} $1"
}

print_error() {
    echo -e "${RED}✗${NC} $1"
}

print_section() {
    echo ""
    echo -e "${BLUE}═══════════════════════════════════════════════════════${NC}"
    echo -e "${BLUE}  $1${NC}"
    echo -e "${BLUE}═══════════════════════════════════════════════════════${NC}"
    echo ""
}

# Script start
clear
echo -e "${GREEN}"
echo "╔═══════════════════════════════════════════════════════════╗"
echo "║   Velociraptor Forensic Triage - Production Deployment   ║"
echo "║                     Docker Edition                        ║"
echo "╚═══════════════════════════════════════════════════════════╝"
echo -e "${NC}"

# Detect Docker Compose command
DOCKER_COMPOSE_CMD=""
if command -v docker &> /dev/null && docker compose version &> /dev/null; then
    DOCKER_COMPOSE_CMD="docker compose"
elif command -v docker-compose &> /dev/null; then
    DOCKER_COMPOSE_CMD="docker-compose"
fi

# Check if Docker is installed
print_section "1. Checking Prerequisites"

if ! command -v docker &> /dev/null; then
    print_error "Docker is not installed. Please install Docker first."
    exit 1
fi
print_success "Docker is installed: $(docker --version)"

if [ -z "$DOCKER_COMPOSE_CMD" ]; then
    print_error "Docker Compose is not installed."
    print_info "Please install Docker Compose V2 or docker-compose first."
    exit 1
fi
print_success "Docker Compose is installed: $($DOCKER_COMPOSE_CMD version)"

# Check if .env file exists
print_section "2. Checking Environment Configuration"

if [ ! -f .env ]; then
    print_warning ".env file not found!"
    print_info "Creating .env from .env.docker.example..."
    cp .env.docker.example .env
    print_warning "Please edit .env file and set your configuration:"
    print_info "  - VELOCIRAPTOR_CONFIG_PATH: Path to your api.config.yaml"
    print_info "  - MALWAREBAZAAR_API_KEY: (Optional) Your MalwareBazaar API key"
    print_info "  - VIRUSTOTAL_API_KEY: (Optional) Your VirusTotal API key"
    echo ""
    read -p "Press Enter after you've configured .env file..."
fi

# Validate VELOCIRAPTOR_CONFIG_PATH
source .env
if [ -z "$VELOCIRAPTOR_CONFIG_PATH" ] || [ "$VELOCIRAPTOR_CONFIG_PATH" == "/path/to/your/api.config.yaml" ]; then
    print_error "VELOCIRAPTOR_CONFIG_PATH is not set in .env file!"
    print_info "Please edit .env and set the correct path to your Velociraptor api.config.yaml"
    exit 1
fi

if [ ! -f "$VELOCIRAPTOR_CONFIG_PATH" ]; then
    print_error "Velociraptor config file not found: $VELOCIRAPTOR_CONFIG_PATH"
    print_info "Please ensure the path in .env is correct."
    exit 1
fi

print_success "Environment configuration validated"
print_info "Using Velociraptor config: $VELOCIRAPTOR_CONFIG_PATH"

# Check if velociraptor_agent/.env exists
print_section "3. Checking Velociraptor Agent Configuration"

if [ ! -f velociraptor_agent/.env ]; then
    print_warning "velociraptor_agent/.env not found"
    if [ -f velociraptor_agent/env.example ]; then
        print_info "Creating from env.example..."
        cp velociraptor_agent/env.example velociraptor_agent/.env
        print_success "Created velociraptor_agent/.env"
    else
        print_warning "No example file found. Creating minimal .env..."
        echo "# Velociraptor Agent Configuration" > velociraptor_agent/.env
        echo "MALWAREBAZAAR_API_KEY=${MALWAREBAZAAR_API_KEY:-}" >> velociraptor_agent/.env
        echo "VIRUSTOTAL_API_KEY=${VIRUSTOTAL_API_KEY:-}" >> velociraptor_agent/.env
        print_success "Created minimal velociraptor_agent/.env"
    fi
else
    print_success "velociraptor_agent/.env exists"
fi

# Ask user about rebuild
print_section "4. Build Options"

echo "Choose deployment option:"
echo "  1) Quick start (use existing images if available)"
echo "  2) Clean rebuild (recommended for first deployment or after code changes)"
echo "  3) Cancel"
echo ""
read -p "Enter choice [1-3]: " choice

case $choice in
    1)
        print_info "Starting with existing images..."
        DO_BUILD=false
        BUILD_NO_CACHE=""
        ;;
    2)
        print_info "Clean rebuild selected..."
        DO_BUILD=true
        BUILD_NO_CACHE="--no-cache"
        # Clean up old images
        print_info "Cleaning up old Docker resources..."
        $DOCKER_COMPOSE_CMD down --volumes 2>/dev/null || true
        docker system prune -f
        print_success "Cleanup completed"
        ;;
    3)
        print_info "Deployment cancelled."
        exit 0
        ;;
    *)
        print_error "Invalid choice. Exiting."
        exit 1
        ;;
esac

# Build and start services
print_section "5. Building and Starting Services"

if [ "$DO_BUILD" = true ]; then
    print_info "Building Docker image (this may take several minutes)..."
    $DOCKER_COMPOSE_CMD build $BUILD_NO_CACHE

    if [ $? -ne 0 ]; then
        print_error "Docker build failed"
        exit 1
    fi
    print_success "Docker image built successfully"
fi

print_info "Starting services..."
$DOCKER_COMPOSE_CMD up -d

if [ $? -eq 0 ]; then
    print_success "Services started successfully"
else
    print_error "Failed to start services"
    exit 1
fi

# Wait for service to be healthy
print_section "6. Health Check"

print_info "Waiting for service to be ready (max 60 seconds)..."
COUNTER=0
MAX_WAIT=60

while [ $COUNTER -lt $MAX_WAIT ]; do
    if $DOCKER_COMPOSE_CMD ps | grep -q "healthy"; then
        print_success "Service is healthy!"
        break
    fi

    if $DOCKER_COMPOSE_CMD ps | grep -q "unhealthy"; then
        print_error "Service became unhealthy"
        print_info "Showing logs:"
        $DOCKER_COMPOSE_CMD logs --tail=50
        exit 1
    fi

    echo -n "."
    sleep 2
    COUNTER=$((COUNTER + 2))
done

echo ""

if [ $COUNTER -ge $MAX_WAIT ]; then
    print_warning "Health check timeout (service may still be starting)"
    print_info "Check logs with: $DOCKER_COMPOSE_CMD logs -f"
fi

# Show status
print_section "7. Deployment Status"

$DOCKER_COMPOSE_CMD ps

# Show access information
print_section "8. Access Information"

WEB_PORT=${WEB_PORT:-8000}

print_success "Deployment completed successfully!"
echo ""
print_info "Access the application:"
echo "  🌐 Web UI:     http://localhost:${WEB_PORT}"
echo "  📚 API Docs:   http://localhost:${WEB_PORT}/docs"
echo ""
print_info "Useful commands:"
echo "  View logs:     $DOCKER_COMPOSE_CMD logs -f"
echo "  Check status:  $DOCKER_COMPOSE_CMD ps"
echo "  Stop services: $DOCKER_COMPOSE_CMD stop"
echo "  Restart:       $DOCKER_COMPOSE_CMD restart"
echo "  Remove all:    $DOCKER_COMPOSE_CMD down"
echo ""

# Show logs
read -p "Do you want to view live logs? [y/N]: " view_logs

if [[ $view_logs =~ ^[Yy]$ ]]; then
    print_info "Showing live logs (Ctrl+C to exit)..."
    $DOCKER_COMPOSE_CMD logs -f
fi
