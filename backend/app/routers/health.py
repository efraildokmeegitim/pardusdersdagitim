from datetime import datetime, timezone
from fastapi import APIRouter

from app.config import settings
from app.database import check_db_status
from app.schemas.health import DatabaseStatus, HealthResponse

router = APIRouter(prefix="/api", tags=["Sistem"])


@router.get("/health", response_model=HealthResponse, summary="Sistem Sağlık Kontrolü")
def get_health() -> HealthResponse:
    """Backend ve SQLite (WAL) bağlantısının sağlık durumunu döndürür."""
    db_info = check_db_status()
    db_status = DatabaseStatus(**db_info)
    overall_status = "ok" if db_status.connected else "degraded"

    return HealthResponse(
        status=overall_status,
        app=settings.app_name,
        version=settings.version,
        database=db_status,
        server_time=datetime.now(timezone.utc).astimezone().isoformat(),
        active_term="2026-2027 1. Dönem",
    )
