"""Health check endpoint."""

from __future__ import annotations

from fastapi import APIRouter

from app.schemas import HealthOut

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthOut)
def health() -> HealthOut:
    return HealthOut(status="ok")
