from typing import Literal
from pydantic import BaseModel


class DatabaseStatus(BaseModel):
    """Veritabanı bağlantı durumu."""

    connected: bool
    journal_mode: str
    path: str


class HealthResponse(BaseModel):
    """Sistem sağlık kontrolü yanıtı."""

    status: Literal["ok", "degraded"]
    app: str
    version: str
    database: DatabaseStatus
    server_time: str
    active_term: str
