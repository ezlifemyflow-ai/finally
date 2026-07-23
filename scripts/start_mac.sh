#!/usr/bin/env bash
# Build (if needed) and run the FinAlly Docker container.
#
# Idempotent: safe to run multiple times.
#   - Builds the `finally` image if it doesn't exist yet, or if --build is passed.
#   - If a `finally` container is already running, leaves it alone.
#   - If a `finally` container exists but is stopped, starts it.
#   - Otherwise creates and runs a new container.
# Data persists in the `finally-data` named Docker volume, mounted at
# /app/db inside the container (see planning/PLAN.md section 11).
#
# Usage:
#   ./scripts/start_mac.sh
#   ./scripts/start_mac.sh --build

set -euo pipefail

IMAGE_NAME="finally"
CONTAINER_NAME="finally"
VOLUME_NAME="finally-data"
PORT=8000

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$REPO_ROOT/.env"

FORCE_BUILD=false
if [[ "${1:-}" == "--build" ]]; then
    FORCE_BUILD=true
fi

if [[ ! -f "$ENV_FILE" ]]; then
    echo "Warning: no .env file found at $ENV_FILE" >&2
    echo "Copy .env.example to .env and add your OPENROUTER_API_KEY before starting." >&2
    exit 1
fi

# --- Build image if missing or --build was passed ---
if [[ "$FORCE_BUILD" == true ]] || [[ -z "$(docker images -q "$IMAGE_NAME" 2>/dev/null)" ]]; then
    echo "Building Docker image '$IMAGE_NAME'..."
    docker build -t "$IMAGE_NAME" "$REPO_ROOT"
else
    echo "Image '$IMAGE_NAME' already exists (pass --build to force a rebuild)."
fi

# --- Ensure the data volume exists (no-op if it already does) ---
docker volume create "$VOLUME_NAME" >/dev/null

# --- Idempotent container start ---
if [[ -n "$(docker ps --filter "name=^${CONTAINER_NAME}$" --format '{{.Names}}')" ]]; then
    echo "Container '$CONTAINER_NAME' is already running."
elif [[ -n "$(docker ps -a --filter "name=^${CONTAINER_NAME}$" --format '{{.Names}}')" ]]; then
    echo "Starting existing container '$CONTAINER_NAME'..."
    docker start "$CONTAINER_NAME" >/dev/null
else
    echo "Creating and starting container '$CONTAINER_NAME'..."
    docker run -d \
        --name "$CONTAINER_NAME" \
        -p "${PORT}:8000" \
        --env-file "$ENV_FILE" \
        -v "${VOLUME_NAME}:/app/db" \
        "$IMAGE_NAME" >/dev/null
fi

echo
echo "FinAlly is running at http://localhost:${PORT}"
