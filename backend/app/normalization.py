import re

from fastapi import HTTPException


def _bad_request(message: str) -> HTTPException:
    return HTTPException(status_code=400, detail=message)


def normalize_cedula(raw: str) -> str:
    value = "".join(ch for ch in raw.strip().upper() if ch.isalnum())
    if not value:
        raise _bad_request("La cédula es obligatoria.")
    if len(value) > 30:
        raise _bad_request("La cédula es demasiado larga.")
    return value


def normalize_phone(raw: str) -> str:
    digits = "".join(ch for ch in raw if ch.isdigit())
    if not 7 <= len(digits) <= 15:
        raise _bad_request("El teléfono debe tener entre 7 y 15 dígitos.")
    return digits


def normalize_name(raw: str, label: str = "El nombre", *, min_len: int = 2, max_len: int = 120) -> str:
    value = " ".join(raw.split())
    if len(value) < min_len:
        raise _bad_request(f"{label} debe tener al menos {min_len} caracteres.")
    if len(value) > max_len:
        raise _bad_request(f"{label} no puede superar {max_len} caracteres.")
    return value


def normalize_barcode(raw: str | None) -> str | None:
    if raw is None:
        return None
    value = raw.strip()
    if not value:
        return None
    if len(value) > 64:
        raise _bad_request("El código de barras no puede superar 64 caracteres.")
    return value


def normalize_username(raw: str) -> str:
    value = raw.strip().lower()
    if not re.fullmatch(r"[a-z0-9._-]{3,30}", value):
        raise _bad_request("El usuario debe tener entre 3 y 30 caracteres: letras minúsculas, números, punto, guion o guion bajo.")
    return value


def normalize_optional(raw: str | None, label: str, *, max_len: int) -> str | None:
    if raw is None:
        return None
    value = raw.strip()
    if not value:
        return None
    if len(value) > max_len:
        raise _bad_request(f"{label} no puede superar {max_len} caracteres.")
    return value


def validate_password(raw: str) -> str:
    if len(raw) < 8:
        raise _bad_request("La contraseña debe tener al menos 8 caracteres.")
    if len(raw) > 72:
        raise _bad_request("La contraseña no puede superar 72 caracteres.")
    return raw
