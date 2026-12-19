from fastapi import APIRouter

from ..deps import CurrentStaff, DbSession, OwnerUser
from ..schemas import PaymentCreate, ReversePaymentCreate
from ..services.operations import create_payment, reverse_payment

router = APIRouter(prefix="/payments", tags=["payments"])


@router.post("", status_code=201)
def register_payment(payload: PaymentCreate, db: DbSession, staff: CurrentStaff) -> dict:
    return create_payment(db, payload, staff)


@router.post("/{payment_id}/reverse")
def register_reversal(
    payment_id: int, payload: ReversePaymentCreate, db: DbSession, owner: OwnerUser
) -> dict:
    return reverse_payment(db, payment_id, payload, owner)
