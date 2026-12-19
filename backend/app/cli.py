import argparse
import sys

from fastapi import HTTPException
from sqlalchemy import select

from .database import SessionLocal, init_db
from .models import Role, User
from .normalization import normalize_name, normalize_username, validate_password
from .serializers import serialize_settings
from .security import hash_password
from .services.store import get_settings_row


def _add_owner(db, username: str, password: str, full_name: str) -> int:
    username = normalize_username(username)
    full_name = normalize_name(full_name, "El nombre")
    validate_password(password)
    if db.scalar(select(User.id).where(User.username == username)) is not None:
        print(f"Error: el usuario '{username}' ya existe.", file=sys.stderr)
        return 1
    db.add(
        User(
            username=username,
            full_name=full_name,
            role=Role.OWNER.value,
            password_hash=hash_password(password),
            active=True,
        )
    )
    db.commit()
    print(f"Dueño creado: {username} ({full_name}).")
    return 0


def cmd_init_db(args: argparse.Namespace) -> int:
    init_db()
    db = SessionLocal()
    try:
        row = get_settings_row(db)
        print("Base de datos y configuración listas.")
        print("Tienda:", serialize_settings(row)["store_name"])
        if args.owner_username:
            if not args.owner_password:
                print("Error: falta --owner-password.", file=sys.stderr)
                return 1
            code = _add_owner(db, args.owner_username, args.owner_password, args.owner_name)
            if code:
                return code
        return 0
    except HTTPException as exc:
        print(f"Error: {exc.detail}", file=sys.stderr)
        return 1
    finally:
        db.close()


def cmd_create_user(args: argparse.Namespace) -> int:
    init_db()
    db = SessionLocal()
    try:
        username = normalize_username(args.username)
        full_name = normalize_name(args.name, "El nombre")
        validate_password(args.password)
        if args.role not in (Role.OWNER.value, Role.CASHIER.value):
            print("Error: el rol debe ser owner o cashier.", file=sys.stderr)
            return 1
        if db.scalar(select(User.id).where(User.username == username)) is not None:
            print(f"Error: el usuario '{username}' ya existe.", file=sys.stderr)
            return 1
        db.add(
            User(
                username=username,
                full_name=full_name,
                role=args.role,
                password_hash=hash_password(args.password),
                active=True,
            )
        )
        db.commit()
        print(f"Usuario creado: {username} ({args.role}).")
        return 0
    except HTTPException as exc:
        print(f"Error: {exc.detail}", file=sys.stderr)
        return 1
    finally:
        db.close()


def cmd_set_password(args: argparse.Namespace) -> int:
    init_db()
    db = SessionLocal()
    try:
        username = normalize_username(args.username)
        validate_password(args.password)
        user = db.scalar(select(User).where(User.username == username))
        if user is None:
            print(f"Error: no existe el usuario '{username}'.", file=sys.stderr)
            return 1
        user.password_hash = hash_password(args.password)
        user.active = True
        db.commit()
        print(f"Contraseña actualizada para {username}.")
        return 0
    except HTTPException as exc:
        print(f"Error: {exc.detail}", file=sys.stderr)
        return 1
    finally:
        db.close()


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="Administración de Danna Cartera")
    sub = parser.add_subparsers(dest="command", required=True)

    init_parser = sub.add_parser("init-db", help="Crea las tablas y la configuración inicial")
    init_parser.add_argument("--owner-username", help="Usuario del dueño a crear (opcional)")
    init_parser.add_argument("--owner-password", help="Contraseña del dueño (mínimo 8 caracteres)")
    init_parser.add_argument("--owner-name", default="Dueño", help="Nombre del dueño")
    init_parser.set_defaults(func=cmd_init_db)

    user_parser = sub.add_parser("create-user", help="Crea un dueño o cajero")
    user_parser.add_argument("--username", required=True)
    user_parser.add_argument("--password", required=True)
    user_parser.add_argument("--name", required=True)
    user_parser.add_argument("--role", choices=["owner", "cashier"], default="cashier")
    user_parser.set_defaults(func=cmd_create_user)

    pass_parser = sub.add_parser("set-password", help="Cambia la contraseña de un usuario y lo reactiva")
    pass_parser.add_argument("--username", required=True)
    pass_parser.add_argument("--password", required=True)
    pass_parser.set_defaults(func=cmd_set_password)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
