from collections.abc import Generator
from pathlib import Path
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


def _ensure_data_dir(db_path: Path) -> None:
    db_path.parent.mkdir(parents=True, exist_ok=True)


_ensure_data_dir(settings.database_path)

SQLALCHEMY_DATABASE_URL = f"sqlite:///{settings.database_path}"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    pool_pre_ping=True,
)


@event.listens_for(engine, "connect")
def _set_sqlite_pragmas(dbapi_connection, _connection_record) -> None:
    """SQLite bağlantılarını çoklu idareci erişimi için WAL modunda yapılandırır."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL;")
    cursor.execute("PRAGMA foreign_keys=ON;")
    cursor.execute("PRAGMA busy_timeout=5000;")
    cursor.execute("PRAGMA synchronous=NORMAL;")
    cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Tüm SQLAlchemy modelleri için temel sınıf."""


def get_db() -> Generator[Session, None, None]:
    """İstek başına veritabanı oturumu sağlar."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Tüm veritabanı tablolarını oluşturur ve hafif şema güncellemelerini uygular."""
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        cols = [
            row[1]
            for row in conn.execute(text("PRAGMA table_info(exam_commissions)")).fetchall()
        ]
        if cols and "role" not in cols:
            conn.execute(
                text(
                    "ALTER TABLE exam_commissions ADD COLUMN role VARCHAR(40) NOT NULL DEFAULT 'Komisyon Üyesi'"
                )
            )
        for tbl in ("rooms", "classes", "duty_locations"):
            t_cols = [
                row[1]
                for row in conn.execute(text(f"PRAGMA table_info({tbl})")).fetchall()
            ]
            if t_cols and "building" not in t_cols:
                conn.execute(
                    text(
                        f"ALTER TABLE {tbl} ADD COLUMN building VARCHAR(80) NOT NULL DEFAULT 'Ana Bina'"
                    )
                )
        ss_cols = [
            row[1]
            for row in conn.execute(text("PRAGMA table_info(school_settings)")).fetchall()
        ]
        if ss_cols and "bell_schedule_by_day" not in ss_cols:
            conn.execute(
                text(
                    "ALTER TABLE school_settings ADD COLUMN bell_schedule_by_day JSON NOT NULL DEFAULT '{}'"
                )
            )


def check_db_status() -> dict[str, object]:
    """Veritabanı bağlantısını ve SQLite WAL modunu canlı doğrular."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            journal_mode = conn.execute(text("PRAGMA journal_mode")).scalar_one()
        return {
            "connected": True,
            "journal_mode": str(journal_mode),
            "path": str(settings.database_path),
        }
    except Exception:
        return {
            "connected": False,
            "journal_mode": "unknown",
            "path": str(settings.database_path),
        }
