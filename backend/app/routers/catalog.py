from fastapi import APIRouter, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from .. import clock
from ..deps import CurrentStaff, DbSession, OwnerUser
from ..models import Product, StoreSettings
from ..normalization import normalize_barcode, normalize_name, normalize_phone
from ..schemas import ProductCreate, ProductUpdate, SettingsUpdate
from ..serializers import serialize_product, serialize_settings
from ..services.store import get_settings_row

products_router = APIRouter(prefix="/products", tags=["products"])
settings_router = APIRouter(prefix="/settings", tags=["settings"])


@products_router.get("")
def list_products(db: DbSession, _: CurrentStaff, q: str | None = None) -> list[dict]:
    stmt = select(Product).order_by(Product.active.desc(), Product.name, Product.id).limit(500)
    raw = (q or "").strip()
    if raw:
        pattern = f"%{raw}%"
        stmt = stmt.where(or_(Product.name.ilike(pattern), Product.barcode.ilike(pattern)))
    products = db.scalars(stmt).all()
    return [serialize_product(product) for product in products]


@products_router.post("", status_code=201)
def create_product(payload: ProductCreate, db: DbSession, owner: OwnerUser) -> dict:
    barcode = normalize_barcode(payload.barcode)
    name = normalize_name(payload.name, "El nombre del producto", max_len=160)
    if barcode is not None and db.scalar(select(Product.id).where(Product.barcode == barcode)) is not None:
        raise HTTPException(status_code=409, detail="Ya existe un producto con ese código de barras.")

    now = clock.now_utc()
    product = Product(
        barcode=barcode,
        name=name,
        price_cents=payload.price_cents,
        active=payload.active,
        created_at=now,
        updated_at=now,
    )
    db.add(product)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Ya existe un producto con ese código de barras.") from None
    db.refresh(product)
    return {"product": serialize_product(product)}


@products_router.patch("/{product_id}")
def update_product(product_id: int, payload: ProductUpdate, db: DbSession, owner: OwnerUser) -> dict:
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Producto no encontrado.")

    fields = payload.model_dump(exclude_unset=True)
    if "name" in fields:
        if fields["name"] is None:
            raise HTTPException(status_code=400, detail="El nombre del producto no puede quedar vacío.")
        product.name = normalize_name(fields["name"], "El nombre del producto", max_len=160)
    if "price_cents" in fields:
        if fields["price_cents"] is None:
            raise HTTPException(status_code=400, detail="El precio es obligatorio.")
        product.price_cents = fields["price_cents"]
    if "barcode" in fields:
        barcode = normalize_barcode(fields["barcode"])
        if barcode is not None:
            other = db.scalar(select(Product.id).where(Product.barcode == barcode, Product.id != product.id))
            if other is not None:
                raise HTTPException(status_code=409, detail="Ya existe otro producto con ese código de barras.")
        product.barcode = barcode
    if "active" in fields:
        if fields["active"] is None:
            raise HTTPException(status_code=400, detail="El estado es obligatorio.")
        product.active = fields["active"]

    product.updated_at = clock.now_utc()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Ya existe otro producto con ese código de barras.") from None
    db.refresh(product)
    return {"product": serialize_product(product)}


@settings_router.get("")
def read_settings(db: DbSession, _: CurrentStaff) -> dict:
    return {"settings": serialize_settings(get_settings_row(db))}


@settings_router.put("")
def update_settings(payload: SettingsUpdate, db: DbSession, owner: OwnerUser) -> dict:
    row = get_settings_row(db)
    row.store_name = normalize_name(payload.store_name, "El nombre de la tienda", max_len=100)
    row.address = normalize_name(payload.address, "La dirección", max_len=200)
    row.hours = normalize_name(payload.hours, "El horario", max_len=200)
    row.whatsapp_phone = normalize_phone(payload.whatsapp_phone)
    instructions = payload.payment_instructions.strip()
    if len(instructions) < 2:
        raise HTTPException(status_code=400, detail="Las instrucciones de pago son obligatorias.")
    if len(instructions) > 1000:
        raise HTTPException(status_code=400, detail="Las instrucciones de pago no pueden superar 1000 caracteres.")
    row.payment_instructions = instructions
    row.default_due_days = payload.default_due_days
    row.updated_at = clock.now_utc()
    db.commit()
    db.refresh(row)
    return {"settings": serialize_settings(row)}
