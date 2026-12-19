from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

BOGOTA = ZoneInfo("America/Bogota")


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def today_bogota() -> date:
    return now_utc().astimezone(BOGOTA).date()


def as_utc(value: datetime) -> datetime:
    """SQLite devuelve fechas sin zona; todo se guarda en UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def iso_utc(value: datetime) -> str:
    return as_utc(value).isoformat().replace("+00:00", "Z")


def local_date(value: datetime) -> date:
    return as_utc(value).astimezone(BOGOTA).date()


def start_of_bogota_day_utc(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=BOGOTA).astimezone(timezone.utc)
