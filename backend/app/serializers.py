from . import clock
from .models import CreditSale, Customer, Product, StoreSettings, User


def format_cop(cents: int) -> str:
    sign = "-" if cents < 0 else ""
    cents = abs(cents)
    if cents % 100 == 0:
        return f"{sign}$ {cents // 100:,.0f}".replace(",", ".")
    return f"{sign}$ {cents // 100:,.0f},{cents % 100:02d}".replace(",", "X").replace(".", ",").replace("X", ".")


def sale_number(sale_id: int) -> str:
    return f"C-{sale_id:06d}"


def payment_number(entry_id: int) -> str:
    return f"A-{entry_id:06d}"


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "role": user.role,
        "active": user.active,
        "created_at": clock.iso_utc(user.created_at),
    }


def serialize_customer(customer: Customer) -> dict:
    active = bool(customer.portal_password_hash and customer.portal_activated_at)
    return {
        "id": customer.id,
        "cedula": customer.cedula,
        "full_name": customer.full_name,
        "phone": customer.phone,
        "portal_active": active,
        "portal_activated_at": clock.iso_utc(customer.portal_activated_at) if customer.portal_activated_at else None,
        "created_at": clock.iso_utc(customer.created_at),
    }


def serialize_product(product: Product) -> dict:
    return {
        "id": product.id,
        "barcode": product.barcode,
        "name": product.name,
        "price_cents": product.price_cents,
        "active": product.active,
        "created_at": clock.iso_utc(product.created_at),
        "updated_at": clock.iso_utc(product.updated_at),
    }


def serialize_settings(settings: StoreSettings) -> dict:
    return {
        "store_name": settings.store_name,
        "address": settings.address,
        "hours": settings.hours,
        "whatsapp_phone": settings.whatsapp_phone,
        "payment_instructions": settings.payment_instructions,
        "default_due_days": settings.default_due_days,
        "updated_at": clock.iso_utc(settings.updated_at),
    }


def serialize_sale_item(item) -> dict:  # type: ignore[no-untyped-def]
    return {
        "id": item.id,
        "product_id": item.product_id,
        "description": item.description,
        "barcode": item.barcode,
        "unit_price_cents": item.unit_price_cents,
        "quantity": item.quantity,
        "line_total_cents": item.line_total_cents,
    }


def serialize_sale(sale: CreditSale, customer_name: str | None, cashier_name: str | None) -> dict:
    return {
        "id": sale.id,
        "number": sale_number(sale.id),
        "customer_id": sale.customer_id,
        "customer_name": customer_name,
        "cashier_name": cashier_name,
        "due_date": sale.due_date.isoformat(),
        "total_cents": sale.total_cents,
        "created_at": clock.iso_utc(sale.created_at),
        "items": [serialize_sale_item(item) for item in sale.items],
    }
