from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Uygulama genel yapılandırması."""

    app_name: str = "PARS — Pardus Akıllı Okul Yönetim Sistemi"
    version: str = "0.1.0"
    database_path: Path = BASE_DIR / "data" / "poys.db"
    bell_sounds_dir: Path = BASE_DIR / "data" / "bell_sounds"
    frontend_dist_dir: Path = BASE_DIR.parent / "frontend" / "dist"
    cors_origins: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    cors_origin_regex: str = (
        r"^http://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$"
    )

    model_config = SettingsConfigDict(
        env_prefix="POYS_",
        extra="ignore",
    )


settings = Settings()
