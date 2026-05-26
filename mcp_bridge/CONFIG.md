# Configuration Guide

## Environment Configuration

This project uses environment variables for configuration to support different deployment environments (development, staging, production).

### Setup

1. Copy the example environment file:
```bash
cp .env.example .env
```

2. Edit `.env` with your environment-specific settings:
```bash
nano .env
```

### Configuration Variables

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `VELOCIRAPTOR_API_CONFIG_PATH` | Path to Velociraptor API config YAML file | `/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml` | Yes |
| `VELOCIRAPTOR_API_URL` | Velociraptor API server URL | `http://localhost:9001` | Yes |
| `VOLATILITY_MCP_URL` | Volatility MCP server URL | `http://localhost:8080` | Yes |
| `VELOCIRAPTOR_MCP_URL` | Velociraptor MCP server URL | `http://localhost:8001` | Yes |

### Example Configurations

#### Development Environment
```bash
VELOCIRAPTOR_API_CONFIG_PATH=/Users/arsene/code/velociraptor/mcp-velociraptor/api.config.yaml
VELOCIRAPTOR_API_URL=http://localhost:9001
VOLATILITY_MCP_URL=http://localhost:8080
VELOCIRAPTOR_MCP_URL=http://localhost:8001
```

#### Production Environment
```bash
VELOCIRAPTOR_API_CONFIG_PATH=/opt/velociraptor/config/api.config.yaml
VELOCIRAPTOR_API_URL=https://velociraptor-api.production.com
VOLATILITY_MCP_URL=https://volatility-mcp.production.com
VELOCIRAPTOR_MCP_URL=https://velociraptor-mcp.production.com
```

#### Staging Environment
```bash
VELOCIRAPTOR_API_CONFIG_PATH=/opt/velociraptor/config/staging.api.config.yaml
VELOCIRAPTOR_API_URL=https://velociraptor-api.staging.com
VOLATILITY_MCP_URL=https://volatility-mcp.staging.com
VELOCIRAPTOR_MCP_URL=https://velociraptor-mcp.staging.com
```

### Installation

After configuring `.env`, install the required dependencies:

```bash
pip install -r requirements.txt
```

### Security Notes

- **Never commit `.env` files to version control**
- The `.env` file is already in `.gitignore`
- Use `.env.example` as a template for new environments
- Store sensitive configuration in secure secret management systems in production
- Use HTTPS URLs in production environments

### Troubleshooting

If you see errors like "module 'dotenv' not found":
```bash
pip install python-dotenv
```

If configuration is not loading:
1. Verify `.env` file exists in the project root
2. Check file permissions: `chmod 644 .env`
3. Verify no syntax errors in `.env` file
4. Check logs for "Using Velociraptor API config" message
