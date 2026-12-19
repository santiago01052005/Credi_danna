from fastapi import APIRouter, HTTPException
from sqlalchemy import or_, select

from .. import clock
from ..deps import CurrentStaff, DbSession, OwnerUser
from ..models import Customer
from ..normalization import normalize_name, normalize_phone
from ..schemas import ActivationCreate, CustomerCreate, CustomerUpdate, OpeningBalanceCreate
from ..serializers import serialize_customer
from ..services.accounts import (
    build_account_payload,
    compute_summary,
    customer_overview,
    entries_by_customer,
)
from ..services.operations import (
    create_customer,
    create_opening_balance,
    regenerate_activation,
)

router = APIRouter(prefix="/customers", tags=["customers"])


@router.get("")
def list_customers(db: DbSession, _: CurrentStaff, q: str | None = None) -> list[dict]:
    stmt = select(Customer).order_by(Customer.full_name, Customer.id).limit(200)
    raw = (q or "").strip()
    if raw:
        terms = {raw, raw.lower()}
        digits = "".join(ch for ch in raw if ch.isdigit())
        if digits:
            terms.add(digits)
        compact = "".join(ch for ch in raw.upper() if ch.isalnum())
        if compact:
            terms.add(compact)
        conditions = []
        for term in terms:
            pattern = f"%{term}%"
            conditions.extend(
                [
                    Customer.cedula.ilike(pattern),
                    Customer.full_name.ilike(pattern),
                    Customer.phone.ilike(pattern),
                ]
            )
        stmt = stmt.where(or_(*conditions))

    customers = list(db.scalars(stmt).all())
    grouped = entries_by_customer(db, [customer.id for customer in customers])
    today = clock.today_bogota()
    return [
        customer_overview(customer, compute_summary(grouped.get(customer.id, []), today))
        for customer in customers
    ]


@router.post("", status_code=201)
def register_customer(payload: CustomerCreate, db: DbSession, staff: CurrentStaff) -> dict:
    customer, activation = create_customer(db, payload, staff)
    return {"customer": serialize_customer(customer), "activation": activation}


@router.get("/{customer_id}")
def get_customer(customer_id: int, db: DbSession, _: CurrentStaff) -> dict:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=404, detail="Cliente no encontrado.")
    return {"customer": serialize_customer(customer), "account": build_account_payload(db, customer)}


@router.patch("/{customer_id}")
def update_customer(customer_id: int, payload: CustomerUpdate, db: DbSession, _: CurrentStaff) -> dict:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=404, detail="Cliente no encontrado.")

    fields = payload.model_dump(exclude_unset=True)
    if "full_name" in fields:
        if fields["full_name"] is None:
            raise HTTPException(status_code=400, detail="El nombre no puede quedar vacío.")
        customer.full_name = normalize_name(fields["full_name"], "El nombre")
    if "phone" in fields:
        if fields["phone"] is None:
            raise HTTPException(status_code=400, detail="El teléfono no puede quedar vacío.")
        customer.phone = normalize_phone(fields["phone"])

    db.commit()
    db.refresh(customer)
    return {"customer": serialize_customer(customer)}


@router.post("/{customer_id}/activation")
def issue_activation(customer_id: int, db: DbSession, staff: CurrentStaff, _payload: ActivationCreate | None = None) -> dict:
    customer = db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=404, detail="Cliente no encontrado.")
    return {"activation": regenerate_activation(db, customer, staff)}


@router.post("/{customer_id}/opening-balance", status_code=201)
def load_opening_balance(
    customer_id: int, payload: OpeningBalanceCreate, db: DbSession, owner: OwnerUser
) -> dict:
    return create_opening_balance(db, customer_id, payload, owner)
