import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from pwdlib import PasswordHash

from . import clock
from .config import settings

_hasher = PasswordHash.recommended()
_DUMMY_HASH = _hasher.hash("not-a-real-password-for-timing-only")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    """Si no hay hash, verifica contra uno falso para no filtrar por tiempo."""
    if not password_hash:
        try:
            _hasher.verify(password, _DUMMY_HASH)
        except Exception:
            pass
        return False
    try:
        return _hasher.verify(password, password_hash)
    except Exception:
        return False


def create_access_token(subject: str, role: str, minutes: int) -> str:
    # Los tokens usan el reloj real; el reloj de negocio (clock) es el que se
    # puede fijar en pruebas para vencimientos y fechas de cartera.
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "iat": now,
        "exp": now + timedelta(minutes=minutes),
        "jti": secrets.token_hex(8),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def decode_access_token(token: str) -> dict[str, Any] | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.InvalidTokenError:
        return None
    if not all(key in payload for key in ("sub", "role", "exp")):
        return None
    return payload


def generate_activation_token() -> tuple[str, str]:
    raw = secrets.token_urlsafe(32)
    return raw, hash_activation_token(raw)


def hash_activation_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
