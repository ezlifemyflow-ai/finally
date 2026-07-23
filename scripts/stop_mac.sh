#!/usr/bin/env bash
# Stop and remove the FinAlly Docker container.
#
# Idempotent: safe to run multiple times, and safe to run even if the
# container was never started or was already stopped/removed. Does NOT
# remove the `finally-data` named volume -- portfolio/trade/chat data
# persists across stop/start cycles.
#
# Usage:
#   ./scripts/stop_mac.sh

set -euo pipefail

CONTAINER_NAME="finally"

if [[ -z "$(docker ps -a --filter "name=^${CONTAINER_NAME}$" --format '{{.Names}}')" ]]; then
    echo "Container '$CONTAINER_NAME' does not exist. Nothing to do."
    exit 0
fi

echo "Stopping container '$CONTAINER_NAME'..."
docker stop "$CONTAINER_NAME" >/dev/null

echo "Removing container '$CONTAINER_NAME'..."
docker rm "$CONTAINER_NAME" >/dev/null

echo "Stopped. Data volume 'finally-data' was left intact."
