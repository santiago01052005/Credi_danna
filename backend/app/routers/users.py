from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from ..deps import DbSession, OwnerUser
from ..models import Role, User
from ..normalization import normalize_name, normalize_username, validate_password
from ..schemas import UserCreate, UserUpdate
from ..security import hash_password
from ..serializers import serialize_user

router = APIRouter(prefix="/users", tags=["users"])


@router.get("")
def list_users(db: DbSession, owner: OwnerUser) -> list[dict]:
    users = db.scalars(select(User).order_by(User.full_name, User.id)).all()
    return [serialize_user(user) for user in users]


@router.post("", status_code=201)
def create_user(payload: UserCreate, db: DbSession, owner: OwnerUser) -> dict:
    username = normalize_username(payload.username)
    full_name = normalize_name(payload.full_name, "El nombre")
    validate_password(payload.password)
    if payload.role not in (Role.OWNER.value, Role.CASHIER.value):
        raise HTTPException(status_code=400, detail="Rol inválido.")
    if db.scalar(select(User.id).where(User.username == username)) is not None:
        raise HTTPException(status_code=409, detail="Ya existe un usuario con ese nombre de acceso.")

    user = User(
        username=username,
        full_name=full_name,
        role=payload.role,
        password_hash=hash_password(payload.password),
        active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Ya existe un usuario con ese nombre de acceso.") from None
    db.refresh(user)
    return {"user": serialize_user(user)}


@router.patch("/{user_id}")
def update_user(user_id: int, payload: UserUpdate, db: DbSession, owner: OwnerUser) -> dict:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")

    fields = payload.model_dump(exclude_unset=True)
    new_role = user.role
    new_active = user.active

    if "full_name" in fields:
        if fields["full_name"] is None:
            raise HTTPException(status_code=400, detail="El nombre no puede quedar vacío.")
        user.full_name = normalize_name(fields["full_name"], "El nombre")
    if "password" in fields:
        if fields["password"] is None:
            raise HTTPException(status_code=400, detail="La contraseña no puede quedar vacía.")
        validate_password(fields["password"])
        user.password_hash = hash_password(fields["password"])
    if "role" in fields:
        if fields["role"] is None:
            raise HTTPException(status_code=400, detail="El rol no puede quedar vacío.")
        new_role = fields["role"]
    if "active" in fields:
        if fields["active"] is None:
            raise HTTPException(status_code=400, detail="El estado no puede quedar vacío.")
        new_active = bool(fields["active"])

    if user.id == owner.id and not new_active:
        raise HTTPException(status_code=400, detail="No puedes desactivar tu propia cuenta.")
    if user.role == Role.OWNER.value and user.active and (new_role != Role.OWNER.value or not new_active):
        other_owners = db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.role == Role.OWNER.value, User.active.is_(True), User.id != user.id)
        )
        if not other_owners:
            raise HTTPException(status_code=400, detail="Debe existir al menos un dueño activo.")

    user.role = new_role
    user.active = new_active
    db.commit()
    db.refresh(user)
    return {"user": serialize_user(user)}
