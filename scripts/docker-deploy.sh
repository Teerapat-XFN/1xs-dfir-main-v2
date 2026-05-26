#!/bin/bash

# Velociraptor Forensic Triage Web Application - Docker Deployment Script
# This script automates the deployment process for Docker containers

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored messages
print_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to check prerequisites
check_prerequisites() {
    print_info "Checking prerequisites..."

    if ! command_exists docker; then
        print_error "Docker is not installed. Please install Docker first."
        exit 1
    fi

    if ! command_exists docker-compose; then
        print_error "Docker Compose is not installed. Please install Docker Compose first."
        exit 1
    fi

    print_success "Prerequisites check passed"
}

# Function to check environment files
check_env_files() {
    print_info "Checking environment configuration..."

    if [ ! -f ".env" ]; then
        print_warning ".env file not found in project root"
        print_info "Creating .env from .env.docker.example..."

        if [ -f ".env.docker.example" ]; then
            cp .env.docker.example .env
            print_warning "Please edit .env file with your configuration before continuing"
            print_info "Required configuration:"
            echo "  - VELOCIRAPTOR_CONFIG_PATH"
            echo "  - VELOCIRAPTOR_API_URL"
            echo "  - API Keys (optional)"
            exit 1
        else
            print_error ".env.docker.example not found"
            exit 1
        fi
    fi

    if [ ! -f "velociraptor_agent/.env" ]; then
        print_warning "velociraptor_agent/.env not found"
        if [ -f "velociraptor_agent/.env.example" ]; then
            print_info "Creating from .env.example..."
            cp velociraptor_agent/.env.example velociraptor_agent/.env
        fi
    fi

    print_success "Environment files check passed"
}

# Function to validate Velociraptor config
validate_velociraptor_config() {
    print_info "Validating Velociraptor configuration..."

    # Source the .env file to get VELOCIRAPTOR_CONFIG_PATH
    if [ -f ".env" ]; then
        export $(grep -v '^#' .env | xargs)
    fi

    if [ -z "$VELOCIRAPTOR_CONFIG_PATH" ]; then
        print_error "VELOCIRAPTOR_CONFIG_PATH not set in .env file"
        exit 1
    fi

    if [ ! -f "$VELOCIRAPTOR_CONFIG_PATH" ]; then
        print_error "Velociraptor config file not found at: $VELOCIRAPTOR_CONFIG_PATH"
        exit 1
    fi

    print_success "Velociraptor configuration validated"
}

# Function to build images
build_images() {
    print_info "Building Docker images..."

    if [ "$1" == "--no-cache" ]; then
        print_info "Building with --no-cache flag..."
        docker-compose build --no-cache
    else
        docker-compose build
    fi

    print_success "Docker images built successfully"
}

# Function to start services
start_services() {
    print_info "Starting services..."

    docker-compose up -d

    print_success "Services started successfully"
}

# Function to show service status
show_status() {
    print_info "Service status:"
    docker-compose ps

    echo ""
    print_info "Service logs (last 20 lines):"
    docker-compose logs --tail=20
}

# Function to wait for services to be healthy
wait_for_healthy() {
    print_info "Waiting for services to be healthy..."

    local max_wait=60
    local elapsed=0

    while [ $elapsed -lt $max_wait ]; do
        if docker inspect --format='{{.State.Health.Status}}' velociraptor-web 2>/dev/null | grep -q "healthy"; then
            print_success "Services are healthy!"
            return 0
        fi

        sleep 2
        elapsed=$((elapsed + 2))
        echo -n "."
    done

    echo ""
    print_warning "Services did not become healthy within $max_wait seconds"
    print_info "Check logs with: docker-compose logs"
}

# Function to show access information
show_access_info() {
    # Source the .env file to get ports
    if [ -f ".env" ]; then
        export $(grep -v '^#' .env | xargs)
    fi

    local web_port=${WEB_PORT:-8000}
    local mcp_port=${MCP_PORT:-8001}

    echo ""
    print_success "Deployment completed successfully!"
    echo ""
    echo "Access the application at:"
    echo "  Web UI:              http://localhost:$web_port"
    echo "  API Documentation:   http://localhost:$web_port/docs"
    echo "  MCP Bridge:          http://localhost:$mcp_port"
    echo ""
    echo "Useful commands:"
    echo "  View logs:           docker-compose logs -f"
    echo "  Stop services:       docker-compose stop"
    echo "  Restart services:    docker-compose restart"
    echo "  Remove services:     docker-compose down"
    echo ""
}

# Function to deploy
deploy() {
    local no_cache=""

    # Parse arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --no-cache)
                no_cache="--no-cache"
                shift
                ;;
            *)
                print_error "Unknown option: $1"
                exit 1
                ;;
        esac
    done

    echo "=========================================="
    echo "Velociraptor Forensic Triage Deployment"
    echo "=========================================="
    echo ""

    check_prerequisites
    check_env_files
    validate_velociraptor_config
    build_images $no_cache
    start_services
    show_status
    wait_for_healthy
    show_access_info
}

# Main execution
main() {
    if [ "$1" == "stop" ]; then
        print_info "Stopping services..."
        docker-compose stop
        print_success "Services stopped"
    elif [ "$1" == "down" ]; then
        print_info "Stopping and removing services..."
        docker-compose down
        print_success "Services removed"
    elif [ "$1" == "logs" ]; then
        docker-compose logs -f
    elif [ "$1" == "status" ]; then
        show_status
    elif [ "$1" == "restart" ]; then
        print_info "Restarting services..."
        docker-compose restart
        print_success "Services restarted"
    elif [ "$1" == "rebuild" ]; then
        print_info "Rebuilding and restarting services..."
        docker-compose down
        deploy --no-cache
    else
        # Default: deploy
        deploy "$@"
    fi
}

# Run main function
main "$@"
