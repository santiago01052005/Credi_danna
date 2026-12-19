from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import Customer, Role, User
from .security import decode_access_token

bearer_scheme = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail="Sesión inválida o expirada. Inicia sesión de nuevo.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _subject_id(payload: dict, prefix: str) -> int | None:
    subject = payload.get("sub")
    if not isinstance(subject, str) or not subject.startswith(prefix):
        return None
    try:
        return int(subject[len(prefix) :])
    except ValueError:
        return None


def get_current_staff(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: DbSession,
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()
    payload = decode_access_token(credentials.credentials)
    if payload is None or payload.get("role") not in (Role.OWNER.value, Role.CASHIER.value):
        raise _unauthorized()
    staff_id = _subject_id(payload, "staff:")
    if staff_id is None:
        raise _unauthorized()
    user = db.get(User, staff_id)
    if user is None or not user.active:
        raise _unauthorized()
    return user


def require_owner(staff: Annotated[User, Depends(get_current_staff)]) -> User:
    if staff.role != Role.OWNER.value:
        raise HTTPException(status_code=403, detail="Solo el dueño puede realizar esta acción.")
    return staff


def get_current_customer(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: DbSession,
) -> Customer:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()
    payload = decode_access_token(credentials.credentials)
    if payload is None or payload.get("role") != "customer":
        raise _unauthorized()
    customer_id = _subject_id(payload, "customer:")
    if customer_id is None:
        raise _unauthorized()
    customer = db.get(Customer, customer_id)
    if customer is None or not customer.portal_password_hash:
        raise _unauthorized()
    return customer


CurrentStaff = Annotated[User, Depends(get_current_staff)]
OwnerUser = Annotated[User, Depends(require_owner)]
CurrentCustomer = Annotated[Customer, Depends(get_current_customer)]
