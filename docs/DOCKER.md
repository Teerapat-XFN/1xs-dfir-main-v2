# Docker Deployment Guide

## Velociraptor Forensic Triage Web Application

This guide provides complete instructions for deploying the Velociraptor Forensic Triage Web Application using Docker in production environments.

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [Building Images](#building-images)
- [Running with Docker Compose](#running-with-docker-compose)
- [Environment Variables](#environment-variables)
- [Production Deployment](#production-deployment)
- [Troubleshooting](#troubleshooting)
- [Security Considerations](#security-considerations)

## Architecture Overview

The application consists of two main services:

1. **consolidate-web**: FastAPI backend + React frontend
   - Port: 8000 (configurable)
   - Serves the web UI and API endpoints

2. **mcp-velociraptor**: MCP (Model Context Protocol) bridge server
   - Port: 8001 (configurable)
   - Provides integration with Velociraptor API

## Prerequisites

- Docker Engine 20.10+ or Docker Desktop
- Docker Compose 2.0+
- Velociraptor server running and accessible
- Velociraptor API config file (`api.config.yaml`)
- 2GB+ available RAM
- 5GB+ available disk space

## Quick Start

### 1. Clone and Navigate to Project

```bash
cd /path/to/consolidate_web_sse_v2
```

### 2. Create Environment File

Copy the example environment file and configure it:

```bash
# Main application environment
cp velociraptor_agent/.env.example velociraptor_agent/.env

# MCP bridge environment
cp ../velociraptor/mcp-velociraptor-sse-v2/.env.example ../velociraptor/mcp-velociraptor-sse-v2/.env
```

### 3. Configure Environment Variables

Edit `velociraptor_agent/.env`:

```bash
# API Keys (optional)
MALWAREBAZAAR_API_KEY=your_malware_bazaar_key
VIRUSTOTAL_API_KEY=your_virustotal_key
```

Edit `../velociraptor/mcp-velociraptor-sse-v2/.env`:

```bash
VELOCIRAPTOR_API_CONFIG_PATH=/path/to/your/api.config.yaml
VELOCIRAPTOR_API_URL=http://localhost:9001
VOLATILITY_MCP_URL=http://localhost:8080
VELOCIRAPTOR_MCP_URL=http://localhost:8001
```

### 4. Set Docker Compose Environment Variables

Create a `.env` file in the project root:

```bash
# Port configuration
WEB_PORT=8000
MCP_PORT=8001

# Velociraptor configuration
VELOCIRAPTOR_CONFIG_PATH=/path/to/your/api.config.yaml
VELOCIRAPTOR_API_URL=http://your-velociraptor-server:9001

# Optional: Volatility MCP (if using)
VOLATILITY_MCP_URL=http://localhost:8080

# API Keys
MALWAREBAZAAR_API_KEY=your_key_here
VIRUSTOTAL_API_KEY=your_key_here
```

### 5. Build and Run

```bash
docker-compose up -d
```

### 6. Access the Application

Open your browser and navigate to:
- Web UI: `http://localhost:8000`
- API Documentation: `http://localhost:8000/docs`

## Configuration

### Velociraptor API Configuration

You must provide a valid Velociraptor API configuration file. This file should contain:

- API connection string
- SSL certificates
- Client credentials

**Example api.config.yaml structure:**

```yaml
api_connection_string: "localhost:8001"
ca_certificate: |
  -----BEGIN CERTIFICATE-----
  ...
  -----END CERTIFICATE-----
client_cert: |
  -----BEGIN CERTIFICATE-----
  ...
  -----END CERTIFICATE-----
client_private_key: |
  -----BEGIN PRIVATE KEY-----
  ...
  -----END PRIVATE KEY-----
```

### Port Configuration

Default ports:
- **8000**: Main web application
- **8001**: MCP Velociraptor bridge

To change ports, edit the `.env` file:

```bash
WEB_PORT=9000
MCP_PORT=9001
```

## Building Images

### Build All Services

```bash
docker-compose build
```

### Build Individual Services

```bash
# Build main web application
docker-compose build consolidate-web

# Build MCP bridge
docker-compose build mcp-velociraptor
```

### Build Options

For production builds with specific optimization:

```bash
# Build without cache (clean build)
docker-compose build --no-cache

# Build with progress output
docker-compose build --progress=plain
```

## Running with Docker Compose

### Start Services

```bash
# Start in background (detached mode)
docker-compose up -d

# Start with live logs
docker-compose up

# Start specific service
docker-compose up -d consolidate-web
```

### Stop Services

```bash
# Stop all services
docker-compose stop

# Stop and remove containers
docker-compose down

# Stop and remove containers, volumes, and images
docker-compose down -v --rmi all
```

### View Logs

```bash
# View logs from all services
docker-compose logs -f

# View logs from specific service
docker-compose logs -f consolidate-web

# View last 100 lines
docker-compose logs --tail=100
```

### Check Status

```bash
# View running containers
docker-compose ps

# View resource usage
docker stats
```

## Environment Variables

### Main Application (consolidate-web)

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| `WEB_PORT` | Web application port | No | 8000 |
| `MALWAREBAZAAR_API_KEY` | MalwareBazaar API key | No | - |
| `VIRUSTOTAL_API_KEY` | VirusTotal API key | No | - |
| `MCP_VELOCIRAPTOR_URL` | MCP bridge URL | Yes | http://mcp-velociraptor:8001 |
| `VELOCIRAPTOR_API_CONFIG_PATH` | Path to Velociraptor API config | Yes | - |
| `NODE_ENV` | Node environment | No | production |
| `PYTHONUNBUFFERED` | Python output buffering | No | 1 |

### MCP Bridge (mcp-velociraptor)

| Variable | Description | Required | Default |
|----------|-------------|----------|---------|
| `MCP_PORT` | MCP bridge port | No | 8001 |
| `VELOCIRAPTOR_API_CONFIG_PATH` | Path to Velociraptor API config | Yes | - |
| `VELOCIRAPTOR_API_URL` | Velociraptor API URL | Yes | - |
| `VOLATILITY_MCP_URL` | Volatility MCP URL | No | http://localhost:8080 |
| `VELOCIRAPTOR_MCP_URL` | Self URL | No | http://localhost:8001 |

## Production Deployment

### 1. Security Hardening

**Use secrets management:**

```bash
# Use Docker secrets instead of environment variables
docker secret create velociraptor_api_key /path/to/api_key.txt
```

**Enable HTTPS with reverse proxy:**

Use Nginx or Traefik as a reverse proxy with SSL/TLS:

```yaml
# docker-compose.prod.yml
services:
  nginx:
    image: nginx:alpine
    ports:
      - "443:443"
      - "80:80"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./nginx/ssl:/etc/nginx/ssl:ro
    depends_on:
      - consolidate-web
```

### 2. Resource Limits

Add resource constraints to `docker-compose.yml`:

```yaml
services:
  consolidate-web:
    deploy:
      resources:
        limits:
          cpus: '2.0'
          memory: 4G
        reservations:
          cpus: '1.0'
          memory: 2G
```

### 3. Persistent Data

Ensure data persistence with named volumes:

```yaml
volumes:
  logs:
    driver: local
  triage_results:
    driver: local
```

### 4. Health Checks

Health checks are already configured. Monitor with:

```bash
docker inspect --format='{{json .State.Health}}' velociraptor-web | jq
```

### 5. Logging

Configure centralized logging:

```yaml
services:
  consolidate-web:
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"
```

### 6. Backup Strategy

**Backup volumes:**

```bash
# Backup triage results
docker run --rm -v consolidate_web_sse_v2_triage_results:/data -v $(pwd):/backup alpine tar czf /backup/triage_results_backup.tar.gz /data

# Restore
docker run --rm -v consolidate_web_sse_v2_triage_results:/data -v $(pwd):/backup alpine tar xzf /backup/triage_results_backup.tar.gz -C /
```

### 7. Production Deployment Checklist

- [ ] Configure HTTPS/TLS with valid certificates
- [ ] Set strong API keys and credentials
- [ ] Configure firewall rules
- [ ] Set up monitoring and alerting
- [ ] Configure log rotation
- [ ] Set resource limits
- [ ] Enable automatic backups
- [ ] Test disaster recovery procedures
- [ ] Document runbook procedures
- [ ] Set up container orchestration (Kubernetes, if needed)

## Troubleshooting

### Container Won't Start

**Check logs:**

```bash
docker-compose logs consolidate-web
docker-compose logs mcp-velociraptor
```

**Common issues:**
1. Missing environment variables
2. Invalid Velociraptor config path
3. Port already in use

**Solution:**

```bash
# Check if port is in use
lsof -i :8000

# Verify environment variables
docker-compose config

# Rebuild with no cache
docker-compose build --no-cache
```

### Connection Refused Errors

**Issue**: Cannot connect to MCP bridge or Velociraptor

**Solution:**

```bash
# Check network connectivity
docker-compose exec consolidate-web ping mcp-velociraptor

# Verify Velociraptor is accessible
docker-compose exec consolidate-web curl -k https://your-velociraptor:8001
```

### High Memory Usage

**Monitor resource usage:**

```bash
docker stats
```

**Solution:**
- Add memory limits in docker-compose.yml
- Reduce worker count in uvicorn
- Check for memory leaks in logs

### Permission Denied Errors

**Issue**: Cannot write to mounted volumes

**Solution:**

```bash
# Fix volume permissions
sudo chown -R 1000:1000 ./logs ./triage_results

# Or run with user override
docker-compose run --user root consolidate-web chown -R appuser:appuser /app/logs
```

### Health Check Failing

**Check health status:**

```bash
docker inspect velociraptor-web | grep -A 10 Health
```

**Solution:**
- Verify application is listening on correct port
- Check if /docs endpoint is accessible
- Review application logs for startup errors

## Security Considerations

### 1. Container Security

- **Run as non-root user**: Containers run as user `appuser` (UID 1000)
- **Read-only root filesystem**: Consider adding `read_only: true`
- **Drop capabilities**: Minimize container privileges

### 2. Network Security

- Use Docker networks for internal communication
- Expose only necessary ports
- Use firewall rules to restrict access
- Enable HTTPS with valid certificates

### 3. Secrets Management

- Never commit `.env` files with secrets
- Use Docker secrets or external secret management
- Rotate API keys regularly
- Use strong credentials

### 4. Image Security

- Scan images for vulnerabilities: `docker scan velociraptor-web`
- Use official base images
- Keep images updated
- Minimize image layers

### 5. Access Control

- Implement authentication and authorization
- Use role-based access control (RBAC)
- Enable audit logging
- Monitor access patterns

## Monitoring and Maintenance

### Monitoring

```bash
# Check container health
docker-compose ps

# View resource usage
docker stats

# Check logs
docker-compose logs -f --tail=100
```

### Maintenance

```bash
# Update images
docker-compose pull
docker-compose up -d

# Clean up unused resources
docker system prune -a

# Backup volumes
docker run --rm -v consolidate_web_sse_v2_triage_results:/data -v $(pwd):/backup alpine tar czf /backup/backup.tar.gz /data
```

## Support

For issues or questions:
- Check logs: `docker-compose logs`
- Review configuration: `docker-compose config`
- Verify connectivity: `docker-compose exec consolidate-web ping mcp-velociraptor`

## License

[Add your license information here]

## Contributors

[Add contributors information here]
