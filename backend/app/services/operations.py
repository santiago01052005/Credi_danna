from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from .. import clock
from ..config import settings as app_settings
from ..models import (
    CreditSale,
    Customer,
    EntryKind,
    EntryType,
    LedgerEntry,
    PaymentMethod,
    PortalActivation,
    Product,
    SaleItem,
    User,
)
from ..normalization import (
    normalize_cedula,
    normalize_name,
    normalize_optional,
    normalize_phone,
)
from ..schemas import (
    AdjustmentCreate,
    CustomerCreate,
    OpeningBalanceCreate,
    PaymentCreate,
    ReversePaymentCreate,
    SaleCreate,
    VoidCreate,
)
from ..security import generate_activation_token
from ..serializers import format_cop, payment_number, sale_number, serialize_sale
from .accounts import compute_summary, load_account_entries
from .store import get_settings_row


# ---------------------------------------------------------------------------
# Utilidades internas
# ---------------------------------------------------------------------------

def _clean_note(raw: str, label: str = "La nota") -> str:
    return normalize_name(raw, label, min_len=3, max_len=300)


def _get_customer_for_update(db: Session, customer_id: int) -> Customer:
    customer = db.scalar(select(Customer).where(Customer.id == customer_id).with_for_update())
    if customer is None:
        raise HTTPException(status_code=404, detail="Cliente no encontrado.")
    return customer


def _find_entry_by_idem(db: Session, customer_id: int, key: str) -> LedgerEntry | None:
    return db.scalar(
        select(LedgerEntry).where(
            LedgerEntry.customer_id == customer_id,
            LedgerEntry.idempotency_key == key,
        )
    )


def _find_sale_by_idem(db: Session, customer_id: int, key: str) -> CreditSale | None:
    return db.scalar(
        select(CreditSale)
        .where(CreditSale.customer_id == customer_id, CreditSale.idempotency_key == key)
        .options(selectinload(CreditSale.items))
    )


def _reload_sale(db: Session, sale_id: int) -> CreditSale:
    sale = db.scalar(
        select(CreditSale)
        .where(CreditSale.id == sale_id)
        .options(selectinload(CreditSale.items))
    )
    if sale is None:
        raise HTTPException(status_code=404, detail="Crédito no encontrado.")
    return sale


def _current_balance(db: Session, customer_id: int) -> int:
    summary = compute_summary(load_account_entries(db, customer_id), clock.today_bogota())
    return summary.balance_cents


def _user_name(db: Session, user_id: int | None) -> str | None:
    if user_id is None:
        return None
    user = db.get(User, user_id)
    return user.full_name if user else None


def _sale_payload(db: Session, sale: CreditSale) -> dict:
    customer = db.get(Customer, sale.customer_id)
    return serialize_sale(
        sale,
        customer.full_name if customer else None,
        _user_name(db, sale.cashier_id),
    )


def _payment_receipt(db: Session, entry: LedgerEntry, customer: Customer) -> dict:
    return {
        "payment": {
            "id": entry.id,
            "number": payment_number(entry.id),
            "amount_cents": -entry.amount_cents,
            "method": entry.method,
            "reference": entry.reference,
            "note": entry.note,
            "occurred_at": clock.iso_utc(entry.occurred_at),
            "customer_id": customer.id,
            "customer_name": customer.full_name,
            "created_by_name": _user_name(db, entry.created_by),
        },
        "new_balance_cents": _current_balance(db, customer.id),
    }


def _adjustment_receipt(db: Session, entry: LedgerEntry, customer: Customer) -> dict:
    return {
        "adjustment": {
            "id": entry.id,
            "kind": entry.kind,
            "amount_cents": -entry.amount_cents,
            "sale_id": entry.sale_id,
            "sale_number": sale_number(entry.sale_id) if entry.sale_id is not None else None,
            "note": entry.note,
            "occurred_at": clock.iso_utc(entry.occurred_at),
            "created_by_name": _user_name(db, entry.created_by),
            "customer_name": customer.full_name,
        },
        "new_balance_cents": _current_balance(db, customer.id),
    }


def _void_receipt(db: Session, entry: LedgerEntry, customer: Customer) -> dict:
    payload = _adjustment_receipt(db, entry, customer)
    adjustment = payload["adjustment"]
    return {
        "void": {
            "id": adjustment["id"],
            "amount_cents": adjustment["amount_cents"],
            "sale_id": adjustment["sale_id"],
            "sale_number": adjustment["sale_number"],
            "note": adjustment["note"],
            "occurred_at": adjustment["occurred_at"],
            "created_by_name": adjustment["created_by_name"],
            "customer_name": adjustment["customer_name"],
        },
        "new_balance_cents": payload["new_balance_cents"],
    }


def _reversal_receipt(db: Session, entry: LedgerEntry, customer: Customer) -> dict:
    return {
        "reversal": {
            "id": entry.id,
            "amount_cents": entry.amount_cents,
            "note": entry.note,
            "occurred_at": clock.iso_utc(entry.occurred_at),
            "reverses_entry_id": entry.reverses_entry_id,
            "reverses_number": payment_number(entry.reverses_entry_id)
            if entry.reverses_entry_id is not None
            else None,
            "customer_id": customer.id,
            "customer_name": customer.full_name,
            "created_by_name": _user_name(db, entry.created_by),
        },
        "new_balance_cents": _current_balance(db, customer.id),
    }


def _opening_receipt(db: Session, entry: LedgerEntry, customer: Customer) -> dict:
    return {
        "opening_balance": {
            "entry_id": entry.id,
            "number": f"S-{entry.id:06d}",
            "amount_cents": entry.amount_cents,
            "date": clock.local_date(entry.occurred_at).isoformat(),
            "due_date": entry.due_date.isoformat() if entry.due_date else None,
            "note": entry.note,
            "customer_id": customer.id,
            "customer_name": customer.full_name,
        },
        "new_balance_cents": _current_balance(db, customer.id),
    }


def _activation_payload(raw_token: str, expires_at) -> dict:  # type: ignore[no-untyped-def]
    return {
        "token": raw_token,
        "expires_at": clock.iso_utc(expires_at),
        "path": f"/portal/activar?token={raw_token}",
    }


def _issue_activation(db: Session, customer: Customer, actor: User) -> dict:
    now = clock.now_utc()
    unused = db.scalars(
        select(PortalActivation).where(
            PortalActivation.customer_id == customer.id,
            PortalActivation.used_at.is_(None),
        )
    ).all()
    for old in unused:
        old.used_at = now

    raw_token, token_hash = generate_activation_token()
    expires_at = now + timedelta(hours=app_settings.activation_hours)
    db.add(
        PortalActivation(
            customer_id=customer.id,
            token_hash=token_hash,
            expires_at=expires_at,
            created_by=actor.id,
            created_at=now,
        )
    )
    return _activation_payload(raw_token, expires_at)


# ---------------------------------------------------------------------------
# Clientes y activación
# ---------------------------------------------------------------------------

def create_customer(db: Session, payload: CustomerCreate, actor: User) -> tuple[Customer, dict]:
    cedula = normalize_cedula(payload.cedula)
    full_name = normalize_name(payload.full_name, "El nombre")
    phone = normalize_phone(payload.phone)

    if db.scalar(select(Customer.id).where(Customer.cedula == cedula)) is not None:
        raise HTTPException(status_code=409, detail="Ya existe un cliente con esa cédula.")

    # Garantiza que la configuración por defecto exista antes de escribir al cliente.
    get_settings_row(db)

    customer = Customer(cedula=cedula, full_name=full_name, phone=phone, created_by=actor.id)
    db.add(customer)
    try:
        db.flush()
        activation = _issue_activation(db, customer, actor)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Ya existe un cliente con esa cédula.") from None

    db.refresh(customer)
    return customer, activation


def regenerate_activation(db: Session, customer: Customer, actor: User) -> dict:
    activation = _issue_activation(db, customer, actor)
    db.commit()
    return activation


# ---------------------------------------------------------------------------
# Créditos
# ---------------------------------------------------------------------------

def create_sale(db: Session, payload: SaleCreate, actor: User) -> dict:
    customer = _get_customer_for_update(db, payload.customer_id)

    existing = _find_sale_by_idem(db, customer.id, payload.idempotency_key)
    if existing is not None:
        return {"sale": _sale_payload(db, existing), "new_balance_cents": _current_balance(db, customer.id)}

    store = get_settings_row(db)
    today = clock.today_bogota()
    due_date = payload.due_date or (today + timedelta(days=store.default_due_days))
    if due_date < today:
        raise HTTPException(status_code=400, detail="La fecha de vencimiento no puede ser anterior a hoy.")

    built_items: list[dict] = []
    total_cents = 0
    for item in payload.items:
        if item.product_id is not None:
            product = db.get(Product, item.product_id)
            if product is None or not product.active:
                raise HTTPException(
                    status_code=400,
                    detail="Uno de los productos ya no está disponible. Quítalo del crédito y vuelve a intentar.",
                )
            description = product.name
            barcode = product.barcode
            unit_price = product.price_cents
            product_id: int | None = product.id
            quantity = item.quantity
        else:
            description = normalize_name(item.description or "", "La descripción del producto", min_len=2, max_len=160)
            if item.unit_price_cents is None:
                raise HTTPException(status_code=400, detail="La línea manual necesita un precio.")
            unit_price = item.unit_price_cents
            barcode = None
            product_id = None
            quantity = item.quantity

        line_total = unit_price * quantity
        total_cents += line_total
        built_items.append(
            {
                "product_id": product_id,
                "description": description,
                "barcode": barcode,
                "unit_price_cents": unit_price,
                "quantity": quantity,
                "line_total_cents": line_total,
            }
        )

    if total_cents <= 0:
        raise HTTPException(status_code=400, detail="El crédito debe tener un total mayor a cero.")

    now = clock.now_utc()
    sale = CreditSale(
        customer_id=customer.id,
        cashier_id=actor.id,
        due_date=due_date,
        total_cents=total_cents,
        idempotency_key=payload.idempotency_key,
        created_at=now,
    )
    db.add(sale)
    try:
        db.flush()
        for built in built_items:
            db.add(SaleItem(sale_id=sale.id, **built))
        db.add(
            LedgerEntry(
                customer_id=customer.id,
                entry_type=EntryType.CHARGE.value,
                kind=EntryKind.SALE.value,
                amount_cents=total_cents,
                occurred_at=now,
                due_date=due_date,
                sale_id=sale.id,
                created_by=actor.id,
                idempotency_key=f"sale:{payload.idempotency_key}",
                created_at=now,
            )
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _find_sale_by_idem(db, customer.id, payload.idempotency_key)
        if existing is not None:
            return {"sale": _sale_payload(db, existing), "new_balance_cents": _current_balance(db, customer.id)}
        raise HTTPException(status_code=409, detail="No se pudo registrar el crédito. Intenta de nuevo.") from None

    sale = _reload_sale(db, sale.id)
    return {"sale": _sale_payload(db, sale), "new_balance_cents": _current_balance(db, customer.id)}


def adjust_sale(db: Session, sale_id: int, payload: AdjustmentCreate, actor: User) -> dict:
    sale = db.get(CreditSale, sale_id)
    if sale is None:
        raise HTTPException(status_code=404, detail="Crédito no encontrado.")
    customer = _get_customer_for_update(db, sale.customer_id)

    key = f"adjust:{payload.idempotency_key}"
    existing = _find_entry_by_idem(db, customer.id, key)
    if existing is not None:
        if (
            existing.kind != EntryKind.SALE_ADJUSTMENT.value
            or existing.sale_id != sale.id
            or -existing.amount_cents != payload.amount_cents
        ):
            raise HTTPException(status_code=409, detail="Esa clave de idempotencia ya se usó con otros datos.")
        return _adjustment_receipt(db, existing, customer)

    summary = compute_summary(load_account_entries(db, customer.id), clock.today_bogota())
    charge = next((item for item in summary.charges if item.entry.sale_id == sale.id), None)
    if charge is None:
        raise HTTPException(status_code=409, detail="Este crédito no tiene un cargo asociado en la cartera.")
    if charge.remaining_gross_cents <= 0:
        raise HTTPException(status_code=400, detail="El crédito ya fue anulado por completo.")
    if charge.max_adjustable_cents <= 0:
        raise HTTPException(
            status_code=400,
            detail="El crédito ya está pagado; para devolver dinero se necesita un proceso de reembolso que no está en esta etapa.",
        )
    if payload.amount_cents > charge.max_adjustable_cents:
        raise HTTPException(
            status_code=400,
            detail=f"El ajuste máximo permitido para este crédito es {format_cop(charge.max_adjustable_cents)}.",
        )

    note = _clean_note(payload.note)
    now = clock.now_utc()
    entry = LedgerEntry(
        customer_id=customer.id,
        entry_type=EntryType.ADJUSTMENT.value,
        kind=EntryKind.SALE_ADJUSTMENT.value,
        amount_cents=-payload.amount_cents,
        occurred_at=now,
        sale_id=sale.id,
        note=note,
        created_by=actor.id,
        idempotency_key=key,
        created_at=now,
    )
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _find_entry_by_idem(db, customer.id, key)
        if existing is not None and existing.kind == EntryKind.SALE_ADJUSTMENT.value and existing.sale_id == sale.id:
            return _adjustment_receipt(db, existing, customer)
        raise HTTPException(status_code=409, detail="No se pudo registrar el ajuste. Intenta de nuevo.") from None

    db.refresh(entry)
    return _adjustment_receipt(db, entry, customer)


def void_sale(db: Session, sale_id: int, payload: VoidCreate, actor: User) -> dict:
    sale = db.get(CreditSale, sale_id)
    if sale is None:
        raise HTTPException(status_code=404, detail="Crédito no encontrado.")
    customer = _get_customer_for_update(db, sale.customer_id)

    key = f"void:{payload.idempotency_key}"
    existing = _find_entry_by_idem(db, customer.id, key)
    if existing is not None:
        if existing.kind != EntryKind.SALE_VOID.value or existing.sale_id != sale.id:
            raise HTTPException(status_code=409, detail="Esa clave de idempotencia ya se usó con otros datos.")
        return _void_receipt(db, existing, customer)

    summary = compute_summary(load_account_entries(db, customer.id), clock.today_bogota())
    charge = next((item for item in summary.charges if item.entry.sale_id == sale.id), None)
    if charge is None:
        raise HTTPException(status_code=409, detail="Este crédito no tiene un cargo asociado en la cartera.")

    amount = min(charge.remaining_gross_cents, summary.balance_cents)
    if amount <= 0:
        if charge.remaining_gross_cents <= 0:
            detail = "El crédito ya fue anulado por completo."
        else:
            detail = "El crédito ya está pagado. Para devolver dinero se necesita un proceso de reembolso que no está en esta etapa."
        raise HTTPException(status_code=400, detail=detail)

    note = _clean_note(payload.note)
    now = clock.now_utc()
    entry = LedgerEntry(
        customer_id=customer.id,
        entry_type=EntryType.ADJUSTMENT.value,
        kind=EntryKind.SALE_VOID.value,
        amount_cents=-amount,
        occurred_at=now,
        sale_id=sale.id,
        note=note,
        created_by=actor.id,
        idempotency_key=key,
        created_at=now,
    )
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _find_entry_by_idem(db, customer.id, key)
        if existing is not None and existing.kind == EntryKind.SALE_VOID.value and existing.sale_id == sale.id:
            return _void_receipt(db, existing, customer)
        raise HTTPException(status_code=409, detail="No se pudo anular el crédito. Intenta de nuevo.") from None

    db.refresh(entry)
    return _void_receipt(db, entry, customer)


# ---------------------------------------------------------------------------
# Abonos, reversos y saldo inicial
# ---------------------------------------------------------------------------

def create_payment(db: Session, payload: PaymentCreate, actor: User) -> dict:
    customer = _get_customer_for_update(db, payload.customer_id)
    key = f"payment:{payload.idempotency_key}"
    existing = _find_entry_by_idem(db, customer.id, key)
    if existing is not None:
        if (
            existing.kind != EntryKind.PAYMENT.value
            or -existing.amount_cents != payload.amount_cents
            or existing.method != payload.method
        ):
            raise HTTPException(status_code=409, detail="Esa clave de idempotencia ya se usó con otros datos.")
        return _payment_receipt(db, existing, customer)

    summary = compute_summary(load_account_entries(db, customer.id), clock.today_bogota())
    if summary.balance_cents <= 0:
        raise HTTPException(status_code=400, detail="El cliente no tiene saldo pendiente.")
    if payload.amount_cents > summary.balance_cents:
        raise HTTPException(
            status_code=400,
            detail=f"El abono supera el saldo pendiente ({format_cop(summary.balance_cents)}).",
        )

    reference = normalize_optional(payload.reference, "La referencia", max_len=80)
    note = normalize_optional(payload.note, "La nota", max_len=300)
    if payload.method not in (PaymentMethod.CASH.value, PaymentMethod.TRANSFER.value):
        raise HTTPException(status_code=400, detail="El medio de pago debe ser efectivo o transferencia.")

    now = clock.now_utc()
    entry = LedgerEntry(
        customer_id=customer.id,
        entry_type=EntryType.PAYMENT.value,
        kind=EntryKind.PAYMENT.value,
        amount_cents=-payload.amount_cents,
        occurred_at=now,
        method=payload.method,
        reference=reference,
        note=note,
        created_by=actor.id,
        idempotency_key=key,
        created_at=now,
    )
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _find_entry_by_idem(db, customer.id, key)
        if existing is not None and existing.kind == EntryKind.PAYMENT.value:
            return _payment_receipt(db, existing, customer)
        raise HTTPException(status_code=409, detail="No se pudo registrar el abono. Intenta de nuevo.") from None

    db.refresh(entry)
    return _payment_receipt(db, entry, customer)


def reverse_payment(db: Session, payment_id: int, payload: ReversePaymentCreate, actor: User) -> dict:
    payment = db.get(LedgerEntry, payment_id)
    if payment is None or payment.kind != EntryKind.PAYMENT.value:
        raise HTTPException(status_code=404, detail="Abono no encontrado.")
    customer = _get_customer_for_update(db, payment.customer_id)

    key = f"reverse:{payload.idempotency_key}"
    existing = _find_entry_by_idem(db, customer.id, key)
    if existing is not None:
        if existing.kind != EntryKind.PAYMENT_REVERSAL.value or existing.reverses_entry_id != payment.id:
            raise HTTPException(status_code=409, detail="Esa clave de idempotencia ya se usó con otros datos.")
        return _reversal_receipt(db, existing, customer)

    prior = db.scalar(
        select(LedgerEntry).where(
            LedgerEntry.kind == EntryKind.PAYMENT_REVERSAL.value,
            LedgerEntry.reverses_entry_id == payment.id,
        )
    )
    if prior is not None:
        raise HTTPException(status_code=409, detail="Este abono ya fue revertido.")

    note = _clean_note(payload.note)
    now = clock.now_utc()
    entry = LedgerEntry(
        customer_id=customer.id,
        entry_type=EntryType.ADJUSTMENT.value,
        kind=EntryKind.PAYMENT_REVERSAL.value,
        amount_cents=-payment.amount_cents,
        occurred_at=now,
        reverses_entry_id=payment.id,
        note=note,
        created_by=actor.id,
        idempotency_key=key,
        created_at=now,
    )
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _find_entry_by_idem(db, customer.id, key)
        if existing is not None and existing.kind == EntryKind.PAYMENT_REVERSAL.value and existing.reverses_entry_id == payment.id:
            return _reversal_receipt(db, existing, customer)
        raise HTTPException(status_code=409, detail="No se pudo revertir el abono. Intenta de nuevo.") from None

    db.refresh(entry)
    return _reversal_receipt(db, entry, customer)


def create_opening_balance(
    db: Session, customer_id: int, payload: OpeningBalanceCreate, actor: User
) -> dict:
    customer = _get_customer_for_update(db, customer_id)
    key = f"opening:{payload.idempotency_key}"
    existing = _find_entry_by_idem(db, customer.id, key)
    if existing is not None:
        if (
            existing.kind != EntryKind.OPENING_BALANCE.value
            or existing.amount_cents != payload.amount_cents
            or clock.local_date(existing.occurred_at) != payload.date
        ):
            raise HTTPException(status_code=409, detail="Esa clave de idempotencia ya se usó con otros datos.")
        return _opening_receipt(db, existing, customer)

    already = db.scalar(
        select(LedgerEntry.id).where(
            LedgerEntry.customer_id == customer.id,
            LedgerEntry.kind == EntryKind.OPENING_BALANCE.value,
        )
    )
    if already is not None:
        raise HTTPException(
            status_code=409,
            detail="Este cliente ya tiene un saldo inicial cargado. Usa un ajuste o registra un nuevo crédito.",
        )

    today = clock.today_bogota()
    if payload.date > today:
        raise HTTPException(status_code=400, detail="La fecha del saldo inicial no puede ser futura.")
    due_date = payload.due_date or payload.date
    if due_date < payload.date:
        raise HTTPException(status_code=400, detail="El vencimiento no puede ser anterior a la fecha del saldo inicial.")

    note = _clean_note(payload.note, "La nota del saldo inicial")
    now = clock.now_utc()
    occurred_at = clock.start_of_bogota_day_utc(payload.date)
    entry = LedgerEntry(
        customer_id=customer.id,
        entry_type=EntryType.CHARGE.value,
        kind=EntryKind.OPENING_BALANCE.value,
        amount_cents=payload.amount_cents,
        occurred_at=occurred_at,
        due_date=due_date,
        note=note,
        created_by=actor.id,
        idempotency_key=key,
        created_at=now,
    )
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = _find_entry_by_idem(db, customer.id, key)
        if existing is not None and existing.kind == EntryKind.OPENING_BALANCE.value:
            return _opening_receipt(db, existing, customer)
        raise HTTPException(
            status_code=409,
            detail="Este cliente ya tiene un saldo inicial cargado. Usa un ajuste o registra un nuevo crédito.",
        ) from None

    db.refresh(entry)
    return _opening_receipt(db, entry, customer)
