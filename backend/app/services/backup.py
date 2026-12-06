from datetime import datetime
from pathlib import Path
import sqlite3


def _safe_reason(reason: str) -> str:
    cleaned = "".join(ch for ch in reason if ch.isalnum() or ch in ("_", "-"))
    return cleaned or "manual"


def create_backup(db_path: Path, backup_dir: Path, reason: str = "manual") -> dict:
    """SQLite veritabanının WAL-uyumlu atomik yedeğini alır."""
    if not db_path.exists():
        raise FileNotFoundError(f"Veritabanı dosyası bulunamadı: {db_path}")

    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    filename = f"poys_{stamp}_{_safe_reason(reason)}.db"
    target = backup_dir / filename

    src_conn = sqlite3.connect(str(db_path))
    dst_conn = sqlite3.connect(str(target))
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()

    stat = target.stat()
    return {
        "filename": filename,
        "path": str(target),
        "size_bytes": stat.st_size,
        "created_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
    }


def list_backups(backup_dir: Path) -> list[dict]:
    """Yedek klasöründeki .db yedeklerini en yeniden eskiye listeler."""
    if not backup_dir.exists():
        return []
    files = sorted(
        backup_dir.glob("poys_*.db"),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    items: list[dict] = []
    for p in files:
        stat = p.stat()
        items.append(
            {
                "filename": p.name,
                "path": str(p),
                "size_bytes": stat.st_size,
                "created_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            }
        )
    return items


def restore_backup(db_path: Path, backup_dir: Path, filename: str) -> dict:
    """Seçilen yedeği geri yüklemeden önce güvenlik yedeği alır ve atomik geri yükler."""
    if "/" in filename or "\\" in filename or ".." in filename:
        raise ValueError("Geçersiz yedek dosya adı.")

    source = backup_dir / filename
    if not source.exists():
        raise FileNotFoundError(f"Yedek dosyası bulunamadı: {filename}")

    if db_path.exists():
        create_backup(db_path, backup_dir, reason="pre_restore")

    src_conn = sqlite3.connect(str(source))
    dst_conn = sqlite3.connect(str(db_path))
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()

    return {"restored_from": filename, "database_path": str(db_path)}
