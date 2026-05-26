#!/bin/sh
# Ensure mounted directories are writable by appuser (UID 1000)
for dir in /code/logs /code/triage_results /code/database; do
    mkdir -p "$dir" 2>/dev/null
    chown -R 1000:1000 "$dir" 2>/dev/null || true
done

# Drop to appuser and run the actual command
exec gosu appuser "$@"
