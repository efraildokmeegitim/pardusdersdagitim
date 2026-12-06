import hashlib
import hmac
import secrets
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.core import AuditLog, User


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return f"{salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    if "$" not in stored:
        return False
    salt, expected = stored.split("$", 1)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return hmac.compare_digest(digest.hex(), expected)


def ensure_default_users(db: Session) -> None:
    """Kullanıcı tablosu boşsa varsayılan yerel idareci hesaplarını oluşturur."""
    existing = db.execute(select(User)).scalars().first()
    if existing:
        return
    db.add_all(
        [
            User(
                username="mudur",
                full_name="Okul Müdürü",
                role="Müdür",
                password_hash=hash_password("poys1234"),
                is_active=True,
            ),
            User(
                username="muduryrd",
                full_name="Müdür Yardımcısı",
                role="Müdür Yardımcısı",
                password_hash=hash_password("poys1234"),
                is_active=True,
            ),
        ]
    )
    db.commit()


def record_audit(
    db: Session,
    action: str,
    entity_type: str,
    entity_id: int | None = None,
    old_value: str | None = None,
    new_value: str | None = None,
    username: str = "Sistem",
    user_role: str = "İdare",
) -> None:
    db.add(
        AuditLog(
            username=username,
            user_role=user_role,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            old_value=old_value,
            new_value=new_value,
        )
    )
