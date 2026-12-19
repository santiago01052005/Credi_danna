from collections import defaultdict

from fastapi import APIRouter
from sqlalchemy import select

from .. import clock
from ..deps import CurrentStaff, DbSession
from ..models import Customer, EntryKind, EntryType, LedgerEntry
from ..serializers import serialize_customer
from ..services.accounts import compute_summary, entries_by_customer

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard")
def dashboard(db: DbSession, _: CurrentStaff) -> dict:
    today = clock.today_bogota()
    entries = list(db.scalars(select(LedgerEntry)).all())

    grouped: dict[int, list[LedgerEntry]] = defaultdict(list)
    for entry in entries:
        grouped[entry.customer_id].append(entry)

    overdue_customers = 0
    overdue_cents = 0
    for customer_entries in grouped.values():
        summary = compute_summary(customer_entries, today)
        if summary.overdue_cents > 0:
            overdue_customers += 1
            overdue_cents += summary.overdue_cents

    sales_today = [
        entry
        for entry in entries
        if entry.kind == EntryKind.SALE.value and clock.local_date(entry.occurred_at) == today
    ]
    payments_today = [
        entry
        for entry in entries
        if entry.entry_type == EntryType.PAYMENT.value and clock.local_date(entry.occurred_at) == today
    ]

    return {
        "date": today.isoformat(),
        "credits_today_count": len(sales_today),
        "credits_today_cents": sum(entry.amount_cents for entry in sales_today),
        "payments_today_count": len(payments_today),
        "payments_today_cents": sum(-entry.amount_cents for entry in payments_today),
        "overdue_customers": overdue_customers,
        "overdue_cents": overdue_cents,
    }


@router.get("/overdue")
def overdue(db: DbSession, _: CurrentStaff) -> list[dict]:
    today = clock.today_bogota()
    customers = list(db.scalars(select(Customer).order_by(Customer.full_name, Customer.id)).all())
    grouped = entries_by_customer(db, [customer.id for customer in customers])

    items = []
    for customer in customers:
        summary = compute_summary(grouped.get(customer.id, []), today)
        if summary.overdue_cents <= 0:
            continue
        items.append(
            {
                "customer": serialize_customer(customer),
                "balance_cents": summary.balance_cents,
                "overdue_cents": summary.overdue_cents,
                "max_overdue_days": summary.max_overdue_days,
                "status": "overdue",
            }
        )

    items.sort(key=lambda item: (-item["max_overdue_days"], item["customer"]["full_name"]))
    return items
