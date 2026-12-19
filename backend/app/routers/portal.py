from fastapi import APIRouter

from ..deps import CurrentCustomer, DbSession
from ..serializers import serialize_customer, serialize_settings
from ..services.accounts import build_account_payload
from ..services.store import get_settings_row

router = APIRouter(prefix="/portal", tags=["portal"])


@router.get("/account")
def portal_account(customer: CurrentCustomer, db: DbSession) -> dict:
    store = get_settings_row(db)
    return {
        "customer": serialize_customer(customer),
        "account": build_account_payload(db, customer),
        "store": serialize_settings(store),
        "online_payments_enabled": False,
    }
