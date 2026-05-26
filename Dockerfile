# Dockerfile for Velociraptor API (FastAPI)
FROM python:3.12-slim

ENV TZ=Asia/Bangkok \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /code

# Install system dependencies (includes gosu for entrypoint)
RUN apt-get update && \
    apt-get install -y --no-install-recommends curl tzdata git gosu openssh-client \
        gcc g++ libc-dev make automake autoconf libtool pkg-config && \
    cp /usr/share/zoneinfo/$TZ /etc/localtime && \
    echo $TZ > /etc/timezone && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# Accept GitHub token as build argument for private repos
# IMPORTANT: Disable credential helper FIRST, then setup token rewrite
ARG GITHUB_TOKEN
RUN git config --global --unset-all credential.helper || true && \
    git config --global credential.helper /bin/false || true
RUN if [ ! -z "$GITHUB_TOKEN" ]; then \
        git config --global url."https://${GITHUB_TOKEN}@github.com/".insteadOf "https://github.com/"; \
    fi

# Install Python dependencies
COPY requirements.txt .
RUN GIT_TERMINAL_PROMPT=0 pip install --no-cache-dir --upgrade pip && \
    GIT_TERMINAL_PROMPT=0 pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY app/ ./app/

# Create non-root user and directories
RUN useradd -m -u 1000 -s /bin/bash appuser && \
    mkdir -p /code/database /code/triage_results /code/logs /code/uploads/imports \
             /home/appuser/.ssh && \
    chown -R appuser:appuser /code /home/appuser/.ssh && \
    chmod 700 /home/appuser/.ssh

# Entrypoint fixes volume permissions then drops to appuser
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

EXPOSE 9001

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
    CMD curl -f http://localhost:9001/docs || exit 1

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["uvicorn", "app.api.velociraptor.api:app", "--host", "0.0.0.0", "--port", "9001"]
