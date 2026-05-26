#!/bin/sh
# Ensure config file is readable by mcpuser
if [ -f /config/api.config.yaml ]; then
    cp /config/api.config.yaml /tmp/api.config.yaml
    chown 1001:1001 /tmp/api.config.yaml 2>/dev/null || true
    chmod 644 /tmp/api.config.yaml
    export VELOCIRAPTOR_API_CONFIG_PATH=/tmp/api.config.yaml
fi

# Drop to mcpuser and run the actual command
exec gosu mcpuser "$@"
