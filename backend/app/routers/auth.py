from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select

from .. import clock
from ..config import settings
from ..deps import CurrentCustomer, CurrentStaff, DbSession
from ..models import Customer, PortalActivation, User
from ..normalization import normalize_cedula, validate_password
from ..rate_limit import login_limiter
from ..schemas import PortalActivate, PortalLogin, StaffLogin
from ..security import (
    create_access_token,
    hash_activation_token,
    hash_password,
    verify_password,
)
from ..serializers import serialize_customer, serialize_user

router = APIRouter(prefix="/auth", tags=["auth"])


def _client_host(request: Request) -> str:
    return request.client.host if request.client else "desconocido"


@router.post("/staff/login")
def staff_login(payload: StaffLogin, request: Request, db: DbSession) -> dict:
    username = payload.username.strip().lower()
    limiter_key = f"staff:{_client_host(request)}:{username}"
    login_limiter.check(limiter_key)

    user = db.scalar(select(User).where(User.username == username))
    valid = verify_password(payload.password, user.password_hash if user else None)
    if user is None or not valid:
        login_limiter.record_failure(limiter_key)
        raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos.")
    if not user.active:
        raise HTTPException(status_code=403, detail="Usuario inactivo. Contacta al administrador.")

    login_limiter.reset(limiter_key)
    token = create_access_token(f"staff:{user.id}", user.role, settings.staff_token_minutes)
    return {"access_token": token, "token_type": "bearer", "user": serialize_user(user)}


@router.get("/staff/me")
def staff_me(staff: CurrentStaff) -> dict:
    return {"user": serialize_user(staff)}


@router.post("/portal/login")
def portal_login(payload: PortalLogin, request: Request, db: DbSession) -> dict:
    cedula = normalize_cedula(payload.cedula)
    limiter_key = f"portal:{_client_host(request)}:{cedula}"
    login_limiter.check(limiter_key)

    customer = db.scalar(select(Customer).where(Customer.cedula == cedula))
    valid = verify_password(payload.password, customer.portal_password_hash if customer else None)
    if customer is None or not valid or not customer.portal_password_hash:
        login_limiter.record_failure(limiter_key)
        raise HTTPException(status_code=401, detail="Cédula o contraseña incorrectas.")

    login_limiter.reset(limiter_key)
    token = create_access_token(f"customer:{customer.id}", "customer", settings.portal_token_minutes)
    return {"access_token": token, "token_type": "bearer", "customer": serialize_customer(customer)}


@router.post("/portal/activate")
def portal_activate(payload: PortalActivate, db: DbSession) -> dict:
    cedula = normalize_cedula(payload.cedula)
    password = validate_password(payload.password)
    token_hash = hash_activation_token(payload.token.strip())

    activation = db.scalar(
        select(PortalActivation)
        .where(PortalActivation.token_hash == token_hash)
        .with_for_update()
    )
    now = clock.now_utc()
    invalid_detail = "El enlace de activación ya fue utilizado o venció. Pide uno nuevo en la tienda."
    if activation is None or activation.used_at is not None or clock.as_utc(activation.expires_at) <= now:
        raise HTTPException(status_code=400, detail=invalid_detail)

    customer = db.get(Customer, activation.customer_id)
    if customer is None or customer.cedula != cedula:
        raise HTTPException(status_code=400, detail="La cédula no corresponde al enlace de activación.")

    customer.portal_password_hash = hash_password(password)
    customer.portal_activated_at = now
    activation.used_at = now
    db.commit()
    db.refresh(customer)

    token = create_access_token(f"customer:{customer.id}", "customer", settings.portal_token_minutes)
    return {"access_token": token, "token_type": "bearer", "customer": serialize_customer(customer)}


@router.get("/portal/me")
def portal_me(customer: CurrentCustomer) -> dict:
    return {"customer": serialize_customer(customer)}
