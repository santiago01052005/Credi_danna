from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class APIModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class StaffLogin(APIModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=72)


class PortalLogin(APIModel):
    cedula: str = Field(min_length=1, max_length=30)
    password: str = Field(min_length=1, max_length=72)


class PortalActivate(APIModel):
    token: str = Field(min_length=20, max_length=200)
    cedula: str = Field(min_length=1, max_length=30)
    password: str = Field(min_length=8, max_length=72)


class CustomerCreate(APIModel):
    cedula: str = Field(min_length=1, max_length=30)
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=1, max_length=30)


class CustomerUpdate(APIModel):
    full_name: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=30)


class ActivationCreate(APIModel):
    pass


class OpeningBalanceCreate(APIModel):
    amount_cents: int = Field(gt=0)
    date: date
    due_date: date | None = None
    note: str = Field(min_length=3, max_length=300)
    idempotency_key: str = Field(min_length=8, max_length=64)


class ProductCreate(APIModel):
    barcode: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=2, max_length=160)
    price_cents: int = Field(gt=0)
    active: bool = True


class ProductUpdate(APIModel):
    barcode: str | None = Field(default=None, max_length=64)
    name: str | None = Field(default=None, min_length=2, max_length=160)
    price_cents: int | None = Field(default=None, gt=0)
    active: bool | None = None


class SaleItemIn(APIModel):
    product_id: int | None = Field(default=None, gt=0)
    description: str | None = Field(default=None, max_length=160)
    unit_price_cents: int | None = Field(default=None, gt=0)
    quantity: int = Field(default=1, ge=1, le=999)

    @model_validator(mode="after")
    def validate_item(self) -> "SaleItemIn":
        if self.product_id is None:
            if not self.description or not self.description.strip():
                raise ValueError("La línea manual necesita una descripción.")
            if self.unit_price_cents is None:
                raise ValueError("La línea manual necesita un precio.")
        return self


class SaleCreate(APIModel):
    customer_id: int = Field(gt=0)
    items: list[SaleItemIn] = Field(min_length=1, max_length=200)
    due_date: date | None = None
    idempotency_key: str = Field(min_length=8, max_length=64)


class PaymentCreate(APIModel):
    customer_id: int = Field(gt=0)
    amount_cents: int = Field(gt=0)
    method: Literal["cash", "transfer"]
    reference: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=300)
    idempotency_key: str = Field(min_length=8, max_length=64)


class AdjustmentCreate(APIModel):
    amount_cents: int = Field(gt=0)
    note: str = Field(min_length=3, max_length=300)
    idempotency_key: str = Field(min_length=8, max_length=64)


class VoidCreate(APIModel):
    note: str = Field(min_length=3, max_length=300)
    idempotency_key: str = Field(min_length=8, max_length=64)


class ReversePaymentCreate(APIModel):
    note: str = Field(min_length=3, max_length=300)
    idempotency_key: str = Field(min_length=8, max_length=64)


class SettingsUpdate(APIModel):
    store_name: str = Field(min_length=2, max_length=100)
    address: str = Field(min_length=2, max_length=200)
    hours: str = Field(min_length=2, max_length=200)
    whatsapp_phone: str = Field(min_length=7, max_length=30)
    payment_instructions: str = Field(min_length=2, max_length=1000)
    default_due_days: int = Field(ge=1, le=365)


class UserCreate(APIModel):
    username: str = Field(min_length=3, max_length=30)
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=72)
    role: Literal["owner", "cashier"]


class UserUpdate(APIModel):
    full_name: str | None = Field(default=None, max_length=120)
    password: str | None = Field(default=None, min_length=8, max_length=72)
    role: Literal["owner", "cashier"] | None = None
    active: bool | None = None
