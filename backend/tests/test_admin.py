from conftest import login_staff


def test_roles_permissions_and_user_management(client, owner_headers, cashier_headers):
    # El cajero puede consultar catálogo y configuración, pero no modificarlos.
    assert client.get("/api/products", headers=cashier_headers).status_code == 200
    assert client.get("/api/settings", headers=cashier_headers).status_code == 200
    assert client.get("/api/users", headers=cashier_headers).status_code == 403
    denied_product = client.post(
        "/api/products",
        headers=cashier_headers,
        json={"name": "Producto cajero", "price_cents": 100000},
    )
    assert denied_product.status_code == 403
    denied_settings = client.put(
        "/api/settings",
        headers=cashier_headers,
        json={
            "store_name": "Otra",
            "address": "Calle 1",
            "hours": "8 a 6",
            "whatsapp_phone": "3001234567",
            "payment_instructions": "Nequi",
            "default_due_days": 15,
        },
    )
    assert denied_settings.status_code == 403

    created_user = client.post(
        "/api/users",
        headers=owner_headers,
        json={
            "username": "Maria.Cajera",
            "full_name": "María Cajera",
            "password": "OtraClave1",
            "role": "cashier",
        },
    )
    assert created_user.status_code == 201, created_user.text
    user = created_user.json()["user"]
    assert user["username"] == "maria.cajera"
    assert user["role"] == "cashier"

    duplicate = client.post(
        "/api/users",
        headers=owner_headers,
        json={
            "username": "maria.cajera",
            "full_name": "Otra María",
            "password": "OtraClave1",
            "role": "cashier",
        },
    )
    assert duplicate.status_code == 409

    bad_username = client.post(
        "/api/users",
        headers=owner_headers,
        json={"username": "a b", "full_name": "Nombre", "password": "OtraClave1", "role": "cashier"},
    )
    assert bad_username.status_code == 400

    login = client.post(
        "/api/auth/staff/login", json={"username": "maria.cajera", "password": "OtraClave1"}
    )
    assert login.status_code == 200
    maria_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    # El dueño cambia la contraseña y desactiva a María.
    changed = client.patch(
        f"/api/users/{user['id']}",
        headers=owner_headers,
        json={"password": "NuevaClave2"},
    )
    assert changed.status_code == 200
    assert client.post(
        "/api/auth/staff/login", json={"username": "maria.cajera", "password": "OtraClave1"}
    ).status_code == 401
    assert client.post(
        "/api/auth/staff/login", json={"username": "maria.cajera", "password": "NuevaClave2"}
    ).status_code == 200

    deactivated = client.patch(
        f"/api/users/{user['id']}", headers=owner_headers, json={"active": False}
    )
    assert deactivated.status_code == 200
    assert client.get("/api/auth/staff/me", headers=maria_headers).status_code == 401
    blocked_login = client.post(
        "/api/auth/staff/login", json={"username": "maria.cajera", "password": "NuevaClave2"}
    )
    assert blocked_login.status_code == 403

    # El único dueño activo no puede quedarse sin dueño ni desactivarse.
    me = client.get("/api/auth/staff/me", headers=owner_headers).json()["user"]
    demote_self = client.patch(
        f"/api/users/{me['id']}", headers=owner_headers, json={"role": "cashier"}
    )
    assert demote_self.status_code == 400
    assert "al menos un dueño activo" in demote_self.json()["detail"]
    deactivate_self = client.patch(
        f"/api/users/{me['id']}", headers=owner_headers, json={"active": False}
    )
    assert deactivate_self.status_code == 400
    assert "tu propia cuenta" in deactivate_self.json()["detail"]


def test_catalog_and_settings(client, owner_headers, cashier_headers):
    default_settings = client.get("/api/settings", headers=cashier_headers).json()["settings"]
    assert default_settings["default_due_days"] == 30

    updated = client.put(
        "/api/settings",
        headers=owner_headers,
        json={
            "store_name": "Tienda Danna Centro",
            "address": "Calle 10 # 5-20, Neiva",
            "hours": "Lunes a sábado, 8:00 a. m. a 7:00 p. m.",
            "whatsapp_phone": "300 123 4567",
            "payment_instructions": "Nequi: 300 123 4567\nTambién recibimos efectivo en tienda.",
            "default_due_days": 15,
        },
    )
    assert updated.status_code == 200, updated.text
    settings = client.get("/api/settings", headers=cashier_headers).json()["settings"]
    assert settings["store_name"] == "Tienda Danna Centro"
    assert settings["default_due_days"] == 15
    assert settings["whatsapp_phone"] == "3001234567"
    assert "Nequi" in settings["payment_instructions"]

    invalid_days = client.put(
        "/api/settings",
        headers=owner_headers,
        json={
            "store_name": "Tienda Danna",
            "address": "Calle 10",
            "hours": "8 a 6",
            "whatsapp_phone": "3001234567",
            "payment_instructions": "Efectivo",
            "default_due_days": 0,
        },
    )
    assert invalid_days.status_code == 422

    product = client.post(
        "/api/products",
        headers=owner_headers,
        json={"name": "  Panela   cuadrada  ", "price_cents": 350000, "barcode": " 770111 "},
    )
    assert product.status_code == 201, product.text
    body = product.json()["product"]
    assert body["name"] == "Panela cuadrada"
    assert body["barcode"] == "770111"
    assert body["active"] is True

    no_barcode = client.post(
        "/api/products",
        headers=owner_headers,
        json={"name": "Producto a granel", "price_cents": 120000, "barcode": "   "},
    )
    assert no_barcode.status_code == 201
    assert no_barcode.json()["product"]["barcode"] is None

    search = client.get("/api/products", headers=cashier_headers, params={"q": "panela"}).json()
    assert len(search) == 1
    by_barcode = client.get("/api/products", headers=cashier_headers, params={"q": "770111"}).json()
    assert len(by_barcode) == 1

    deactivated = client.patch(
        f"/api/products/{body['id']}", headers=owner_headers, json={"active": False}
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["product"]["active"] is False

    missing = client.patch("/api/products/9999", headers=owner_headers, json={"active": False})
    assert missing.status_code == 404

    invalid_price = client.post(
        "/api/products",
        headers=owner_headers,
        json={"name": "Precio cero", "price_cents": 0},
    )
    assert invalid_price.status_code == 422


def test_dashboard_today_and_scope_isolation(client, owner_headers, cashier_headers, business_clock):
    from helpers import create_customer, manual_item, make_payment, make_sale

    first = create_customer(client, cashier_headers, cedula="111", name="Cliente Uno")["customer"]
    second = create_customer(client, cashier_headers, cedula="222", name="Cliente Dos")["customer"]

    sale = make_sale(client, cashier_headers, first["id"], [manual_item(120000, "Compra")], "sale-dash-0001")
    assert sale.status_code == 201
    pay = make_payment(client, cashier_headers, first["id"], 20000, "pay-dash-0001")
    assert pay.status_code == 201

    dashboard = client.get("/api/dashboard", headers=cashier_headers).json()
    assert dashboard["date"] == "2026-01-15"
    assert dashboard["credits_today_count"] == 1
    assert dashboard["credits_today_cents"] == 120000
    assert dashboard["payments_today_count"] == 1
    assert dashboard["payments_today_cents"] == 20000
    assert dashboard["overdue_customers"] == 0

    # Cada cliente solo ve su propia cartera en el portal.
    first_created = client.post(
        f"/api/customers/{first['id']}/activation", headers=cashier_headers
    ).json()["activation"]["token"]
    activated = client.post(
        "/api/auth/portal/activate",
        json={"token": first_created, "cedula": "111", "password": "PortalClave1"},
    )
    assert activated.status_code == 200
    portal_headers = {"Authorization": f"Bearer {activated.json()['access_token']}"}
    account = client.get("/api/portal/account", headers=portal_headers).json()
    assert account["customer"]["id"] == first["id"]
    assert account["account"]["balance_cents"] == 100000
    assert len(account["account"]["charges"]) == 1
    assert "second" not in str(account["customer"]).lower()
    assert client.get("/api/overdue", headers=portal_headers).status_code == 401
    assert client.get("/api/dashboard", headers=portal_headers).status_code == 401

    # La segunda clienta no tiene cargos ni aparece en la cartera de la primera.
    second_detail = client.get(f"/api/customers/{second['id']}", headers=cashier_headers).json()
    assert second_detail["account"]["balance_cents"] == 0
    assert second_detail["account"]["charges"] == []
