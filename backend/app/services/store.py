from sqlalchemy.orm import Session

from .. import clock
from ..models import StoreSettings


DEFAULT_STORE = {
    "store_name": "Tienda Danna",
    "address": "Configura la dirección en Ajustes.",
    "hours": "Configura el horario de atención en Ajustes.",
    "whatsapp_phone": "",
    "payment_instructions": "Paga en efectivo o por transferencia en la tienda. Solicita los datos al cajero.",
    "default_due_days": 30,
}


def get_settings_row(db: Session) -> StoreSettings:
    """Devuelve la fila única de configuración.

    Si no existe la crea con `flush` (sin `commit`) para no romper la transacción
    ni liberar bloqueos del caller. `init_db()` la siembra al iniciar la app.
    """
    row = db.get(StoreSettings, 1)
    if row is None:
        row = StoreSettings(id=1, **DEFAULT_STORE, updated_at=clock.now_utc())
        db.add(row)
        db.flush()
    return row
