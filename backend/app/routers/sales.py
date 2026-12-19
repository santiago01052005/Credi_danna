from fastapi import APIRouter, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from ..deps import CurrentStaff, DbSession, OwnerUser
from ..models import CreditSale
from ..schemas import AdjustmentCreate, SaleCreate, VoidCreate
from ..services.accounts import serialize_sale_with_names
from ..services.operations import adjust_sale, create_sale, void_sale

router = APIRouter(prefix="/sales", tags=["sales"])


@router.post("", status_code=201)
def register_sale(payload: SaleCreate, db: DbSession, staff: CurrentStaff) -> dict:
    return create_sale(db, payload, staff)


@router.get("/{sale_id}")
def get_sale(sale_id: int, db: DbSession, _: CurrentStaff) -> dict:
    sale = db.scalar(
        select(CreditSale).where(CreditSale.id == sale_id).options(selectinload(CreditSale.items))
    )
    if sale is None:
        raise HTTPException(status_code=404, detail="Crédito no encontrado.")
    return {"sale": serialize_sale_with_names(db, sale)}


@router.post("/{sale_id}/adjustments")
def register_adjustment(sale_id: int, payload: AdjustmentCreate, db: DbSession, owner: OwnerUser) -> dict:
    return adjust_sale(db, sale_id, payload, owner)


@router.post("/{sale_id}/void")
def register_void(sale_id: int, payload: VoidCreate, db: DbSession, owner: OwnerUser) -> dict:
    return void_sale(db, sale_id, payload, owner)
