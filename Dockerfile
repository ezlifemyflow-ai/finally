# syntax=docker/dockerfile:1
#
# FinAlly — single-container build.
#
# Stage 1 builds the Next.js frontend to a static export (frontend/out/).
# Stage 2 installs the FastAPI backend with uv and serves both the API
# and the static export on a single port (8000). See planning/PLAN.md
# section 11 for the rationale (single container, single port).

# ---------------------------------------------------------------------------
# Stage 1: Frontend (Next.js static export)
# ---------------------------------------------------------------------------
FROM node:20-slim AS frontend-build

WORKDIR /frontend

# Install deps first so this layer is cached unless package*.json changes.
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install

COPY frontend/ ./
RUN npm run build
# Expected output: /frontend/out (Next.js `output: 'export'`).

# ---------------------------------------------------------------------------
# Stage 2: Backend (FastAPI, served with uv) + static frontend
# ---------------------------------------------------------------------------
FROM python:3.12-slim AS backend

# uv is installed via pip so we don't depend on an extra base image/registry.
RUN pip install --no-cache-dir uv

# Everything lives under /app. The backend package (pyproject.toml, uv.lock,
# app/, db/) is copied to /app/backend, and the frontend static export is
# copied to /app/frontend/out — a sibling directory, mirroring the
# repo-root layout (backend/ and frontend/ as siblings) so that path
# resolution logic that walks up from `backend/**/*.py` (e.g.
# `backend/db/connection.py`'s DEFAULT_DB_PATH, and the frontend static
# mount in `backend/app/main.py`) resolves identically in the container
# as it does in local dev.
WORKDIR /app/backend

COPY backend/ ./
# Production dependencies only — the `dev` extra (pytest, ruff, etc.) is
# never installed in the runtime image.
RUN uv sync --frozen --no-editable

COPY --from=frontend-build /frontend/out /app/frontend/out

# Runtime data directory for the SQLite file (volume-mounted in practice;
# created here too so the image is runnable standalone without a mount).
RUN mkdir -p /app/db

# Run as a non-root user.
RUN groupadd --system finally && useradd --system --gid finally --create-home finally \
    && chown -R finally:finally /app
USER finally

EXPOSE 8000

CMD ["uv", "run", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
