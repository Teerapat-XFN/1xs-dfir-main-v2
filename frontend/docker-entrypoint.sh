#!/bin/sh
set -e

# Inject runtime environment variables into config.js
# This allows changing the API URL without rebuilding the image
CONFIG_FILE="/usr/share/nginx/html/config.js"

VELOCIRAPTOR_API_URL="${VELOCIRAPTOR_API_URL:-}"
VELOCIRAPTOR_GUI_URL="${VELOCIRAPTOR_GUI_URL:-}"

cat > "$CONFIG_FILE" <<EOF
// Runtime Configuration — injected at container start
window.APP_CONFIG = {
  VELOCIRAPTOR_API_URL: '${VELOCIRAPTOR_API_URL}',
  VELOCIRAPTOR_GUI_URL: '${VELOCIRAPTOR_GUI_URL}',
  API_TIMEOUT: ${API_TIMEOUT:-30000},
  DEBUG_MODE: ${DEBUG_MODE:-false}
};
EOF

echo "Config injected: VELOCIRAPTOR_API_URL=${VELOCIRAPTOR_API_URL}, VELOCIRAPTOR_GUI_URL=${VELOCIRAPTOR_GUI_URL}"

exec "$@"
