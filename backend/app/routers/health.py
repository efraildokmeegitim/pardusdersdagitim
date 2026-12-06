from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import check_db_status, get_db
from app.models.core import AcademicTerm
from app.schemas.health import DatabaseStatus, HealthResponse

router = APIRouter(prefix="/api", tags=["Sistem"])


@router.get("/health", response_model=HealthResponse, summary="Sistem Sağlık Kontrolü")
def get_health(db: Session = Depends(get_db)) -> HealthResponse:
    """Backend ve SQLite (WAL) bağlantısının sağlık durumunu döndürür."""
    db_info = check_db_status()
    db_status = DatabaseStatus(**db_info)
    overall_status = "ok" if db_status.connected else "degraded"

    active_term_name = "2026-2027 1. Dönem"
    try:
        term = db.execute(
            select(AcademicTerm)
            .where(AcademicTerm.is_active.is_(True))
            .order_by(AcademicTerm.id.desc())
        ).scalar_one_or_none()
        if term:
            active_term_name = term.name
    except Exception:
        pass

    return HealthResponse(
        status=overall_status,
        app=settings.app_name,
        version=settings.version,
        database=db_status,
        server_time=datetime.now(timezone.utc).astimezone().isoformat(),
        active_term=active_term_name,
    )
