from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .. import clock
from ..models import CreditSale, Customer, EntryKind, EntryType, LedgerEntry, User
from ..serializers import sale_number, serialize_customer, serialize_sale


@dataclass
class ChargeInfo:
    entry: LedgerEntry
    capacity_cents: int
    adjusted_cents: int
    paid_cents: int
    outstanding_cents: int
    overdue_days: int
    days_elapsed: int
    status: str
    max_adjustable_cents: int
    remaining_gross_cents: int


@dataclass
class PaymentInfo:
    entry: LedgerEntry
    reversible_cents: int


@dataclass
class Summary:
    entries: list[LedgerEntry]
    charges: list[ChargeInfo]
    payments: list[PaymentInfo]
    balance_cents: int
    overdue_cents: int
    max_overdue_days: int
    status: str
    has_opening_balance: bool


def compute_summary(entries: list[LedgerEntry], today: date | None = None) -> Summary:
    """Calcula la cartera a partir del libro inmutable.

    Reglas:
    - Los ajustes ligados a una venta reducen primero la capacidad de esa venta.
    - Los pagos (menos sus reversos) se aplican FIFO sobre lo que quede por cubrir.
    - Nunca se modifica un movimiento; el saldo siempre se deriva.
    """
    today = today or clock.today_bogota()
    ordered = sorted(entries, key=lambda entry: (clock.as_utc(entry.occurred_at), entry.id or 0))

    adjustments_by_sale: dict[int, int] = defaultdict(int)
    reversals_by_payment: dict[int, int] = defaultdict(int)
    gross_payments = 0
    reversed_total = 0

    for entry in ordered:
        if entry.entry_type == EntryType.PAYMENT.value:
            gross_payments += -entry.amount_cents
        elif entry.entry_type == EntryType.ADJUSTMENT.value:
            if entry.kind == EntryKind.PAYMENT_REVERSAL.value and entry.reverses_entry_id is not None:
                reversed_total += entry.amount_cents
                reversals_by_payment[entry.reverses_entry_id] += entry.amount_cents
            elif entry.sale_id is not None:
                adjustments_by_sale[entry.sale_id] += -entry.amount_cents

    charge_entries = [entry for entry in ordered if entry.entry_type == EntryType.CHARGE.value]
    payment_entries = [entry for entry in ordered if entry.entry_type == EntryType.PAYMENT.value]

    work: list[dict] = []
    total_capacity = 0
    for entry in charge_entries:
        adjusted = adjustments_by_sale.get(entry.sale_id, 0) if entry.sale_id is not None else 0
        capacity = entry.amount_cents - adjusted
        if capacity < 0:
            raise RuntimeError("Los movimientos de cartera son inconsistentes: ajuste mayor al cargo.")
        total_capacity += capacity
        work.append({"entry": entry, "adjusted": adjusted, "capacity": capacity})

    pool = gross_payments - reversed_total
    if pool < 0:
        raise RuntimeError("Los movimientos de cartera son inconsistentes: reversos mayores a pagos.")
    if pool > total_capacity:
        raise RuntimeError("Los movimientos de cartera son inconsistentes: pagos mayores a la deuda.")

    balance = total_capacity - pool

    charges: list[ChargeInfo] = []
    for item in work:
        entry = item["entry"]
        capacity = item["capacity"]
        paid = min(pool, capacity)
        pool -= paid
        outstanding = capacity - paid
        due = entry.due_date or clock.local_date(entry.occurred_at)
        overdue_days = max(0, (today - due).days) if outstanding > 0 else 0
        days_elapsed = max(0, (today - clock.local_date(entry.occurred_at)).days)

        if outstanding == 0:
            status = "voided" if capacity == 0 else "paid"
        elif overdue_days > 0:
            status = "overdue"
        elif paid > 0:
            status = "partial"
        else:
            status = "pending"

        charges.append(
            ChargeInfo(
                entry=entry,
                capacity_cents=capacity,
                adjusted_cents=item["adjusted"],
                paid_cents=paid,
                outstanding_cents=outstanding,
                overdue_days=overdue_days,
                days_elapsed=days_elapsed,
                status=status,
                max_adjustable_cents=min(capacity, balance),
                remaining_gross_cents=capacity,
            )
        )

    payments = [
        PaymentInfo(
            entry=entry,
            reversible_cents=max(0, -entry.amount_cents - reversals_by_payment.get(entry.id, 0)),
        )
        for entry in payment_entries
    ]

    overdue_cents = sum(charge.outstanding_cents for charge in charges if charge.overdue_days > 0)
    max_overdue_days = max((charge.overdue_days for charge in charges if charge.outstanding_cents > 0), default=0)

    return Summary(
        entries=ordered,
        charges=charges,
        payments=payments,
        balance_cents=balance,
        overdue_cents=overdue_cents,
        max_overdue_days=max_overdue_days,
        status="overdue" if overdue_cents > 0 else "current",
        has_opening_balance=any(entry.kind == EntryKind.OPENING_BALANCE.value for entry in ordered),
    )


def entries_by_customer(db: Session, customer_ids: list[int]) -> dict[int, list[LedgerEntry]]:
    grouped: dict[int, list[LedgerEntry]] = {customer_id: [] for customer_id in customer_ids}
    if not customer_ids:
        return grouped
    rows = db.scalars(select(LedgerEntry).where(LedgerEntry.customer_id.in_(customer_ids))).all()
    for row in rows:
        grouped.setdefault(row.customer_id, []).append(row)
    return grouped


def load_account_entries(db: Session, customer_id: int) -> list[LedgerEntry]:
    return list(db.scalars(select(LedgerEntry).where(LedgerEntry.customer_id == customer_id)).all())


def customer_overview(customer: Customer, summary: Summary) -> dict:
    return {
        **serialize_customer(customer),
        "balance_cents": summary.balance_cents,
        "overdue_cents": summary.overdue_cents,
        "max_overdue_days": summary.max_overdue_days,
        "status": summary.status,
        "has_opening_balance": summary.has_opening_balance,
    }


def _created_by_names(db: Session, entries: list[LedgerEntry]) -> dict[int, str]:
    user_ids = {entry.created_by for entry in entries if entry.created_by is not None}
    if not user_ids:
        return {}
    users = db.scalars(select(User).where(User.id.in_(user_ids))).all()
    return {user.id: user.full_name for user in users}


def build_account_payload(db: Session, customer: Customer) -> dict:
    entries = load_account_entries(db, customer.id)
    summary = compute_summary(entries, clock.today_bogota())
    user_names = _created_by_names(db, entries)

    sale_ids = {charge.entry.sale_id for charge in summary.charges if charge.entry.sale_id is not None}
    sales: dict[int, CreditSale] = {}
    if sale_ids:
        rows = db.scalars(
            select(CreditSale)
            .where(CreditSale.id.in_(sale_ids))
            .options(selectinload(CreditSale.items))
        ).all()
        sales = {sale.id: sale for sale in rows}

    charges_payload = []
    for charge in summary.charges:
        entry = charge.entry
        sale = sales.get(entry.sale_id) if entry.sale_id is not None else None
        charges_payload.append(
            {
                "entry_id": entry.id,
                "kind": entry.kind,
                "is_opening_balance": entry.kind == EntryKind.OPENING_BALANCE.value,
                "sale_id": entry.sale_id,
                "sale_number": sale_number(entry.sale_id) if entry.sale_id is not None else None,
                "date": clock.iso_utc(entry.occurred_at),
                "due_date": (entry.due_date or clock.local_date(entry.occurred_at)).isoformat(),
                "total_cents": entry.amount_cents,
                "adjusted_cents": charge.adjusted_cents,
                "paid_cents": charge.paid_cents,
                "outstanding_cents": charge.outstanding_cents,
                "remaining_gross_cents": charge.remaining_gross_cents,
                "max_adjustable_cents": charge.max_adjustable_cents,
                "days_elapsed": charge.days_elapsed,
                "overdue_days": charge.overdue_days,
                "status": charge.status,
                "note": entry.note,
                "created_by_name": user_names.get(entry.created_by) if entry.created_by else None,
                "items": [
                    {
                        "id": item.id,
                        "product_id": item.product_id,
                        "description": item.description,
                        "barcode": item.barcode,
                        "unit_price_cents": item.unit_price_cents,
                        "quantity": item.quantity,
                        "line_total_cents": item.line_total_cents,
                    }
                    for item in (sale.items if sale is not None else [])
                ],
            }
        )

    reversible_by_entry = {info.entry.id: info.reversible_cents for info in summary.payments}
    history_payload = []
    for entry in reversed(summary.entries):
        history_payload.append(
            {
                "id": entry.id,
                "entry_type": entry.entry_type,
                "kind": entry.kind,
                "amount_cents": entry.amount_cents,
                "occurred_at": clock.iso_utc(entry.occurred_at),
                "due_date": entry.due_date.isoformat() if entry.due_date else None,
                "sale_id": entry.sale_id,
                "sale_number": sale_number(entry.sale_id) if entry.sale_id is not None else None,
                "method": entry.method,
                "reference": entry.reference,
                "note": entry.note,
                "created_by_name": user_names.get(entry.created_by) if entry.created_by else None,
                "reverses_entry_id": entry.reverses_entry_id,
                "reversible_cents": reversible_by_entry.get(entry.id, 0),
            }
        )

    return {
        "balance_cents": summary.balance_cents,
        "overdue_cents": summary.overdue_cents,
        "max_overdue_days": summary.max_overdue_days,
        "status": summary.status,
        "has_opening_balance": summary.has_opening_balance,
        "charges": charges_payload,
        "history": history_payload,
    }


def serialize_sale_with_names(db: Session, sale: CreditSale) -> dict:
    customer = db.get(Customer, sale.customer_id)
    cashier = db.get(User, sale.cashier_id)
    return serialize_sale(
        sale,
        customer.full_name if customer else None,
        cashier.full_name if cashier else None,
    )
