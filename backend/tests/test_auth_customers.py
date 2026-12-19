from conftest import PASSWORD, login_staff
from helpers import create_customer


def test_staff_login_and_session_validation(client, owner_headers):
    me = client.get("/api/auth/staff/me", headers=owner_headers)
    assert me.status_code == 200
    assert me.json()["user"]["role"] == "owner"
    assert "password_hash" not in me.json()["user"]

    bad = client.post("/api/auth/staff/login", json={"username": "dueno", "password": "incorrecta"})
    assert bad.status_code == 401
    assert "incorrectos" in bad.json()["detail"]

    garbage = client.get("/api/auth/staff/me", headers={"Authorization": "Bearer no-es-un-token"})
    assert garbage.status_code == 401


def test_staff_login_rate_limit(client):
    for _ in range(5):
        response = client.post(
            "/api/auth/staff/login", json={"username": "cajero", "password": "incorrecta"}
        )
        assert response.status_code == 401

    blocked = client.post(
        "/api/auth/staff/login", json={"username": "cajero", "password": PASSWORD}
    )
    assert blocked.status_code == 429
    assert "Demasiados intentos" in blocked.json()["detail"]


def test_customer_creation_duplicate_and_activation(client, cashier_headers):
    created = create_customer(client, cashier_headers, cedula="1.020.304.050")
    customer = created["customer"]
    activation = created["activation"]
    assert customer["cedula"] == "1020304050"
    assert customer["portal_active"] is False
    assert activation["token"] in activation["path"]
    assert activation["path"].startswith("/portal/activar?token=")

    duplicate = client.post(
        "/api/customers",
        headers=cashier_headers,
        json={"cedula": "1020304050", "full_name": "Otra Persona", "phone": "3009999999"},
    )
    assert duplicate.status_code == 409
    assert "cédula" in duplicate.json()["detail"]

    no_portal_yet = client.post(
        "/api/auth/portal/login", json={"cedula": "1020304050", "password": "Cualquiera1"}
    )
    assert no_portal_yet.status_code == 401

    wrong_cedula = client.post(
        "/api/auth/portal/activate",
        json={"token": activation["token"], "cedula": "999999", "password": "NuevaClave1"},
    )
    assert wrong_cedula.status_code == 400

    activated = client.post(
        "/api/auth/portal/activate",
        json={"token": activation["token"], "cedula": "1020304050", "password": "NuevaClave1"},
    )
    assert activated.status_code == 200, activated.text

    portal_headers = {"Authorization": f"Bearer {activated.json()['access_token']}"}
    account = client.get("/api/portal/account", headers=portal_headers)
    assert account.status_code == 200
    body = account.json()
    assert body["customer"]["portal_active"] is True
    assert body["account"]["balance_cents"] == 0
    assert body["store"]["store_name"] == "Tienda Danna"
    assert body["online_payments_enabled"] is False

    reused = client.post(
        "/api/auth/portal/activate",
        json={"token": activation["token"], "cedula": "1020304050", "password": "OtraClave12"},
    )
    assert reused.status_code == 400
    assert "venció" in reused.json()["detail"]

    login = client.post(
        "/api/auth/portal/login", json={"cedula": "1020304050", "password": "NuevaClave1"}
    )
    assert login.status_code == 200
    wrong = client.post(
        "/api/auth/portal/login", json={"cedula": "1020304050", "password": "Incorrecta1"}
    )
    assert wrong.status_code == 401

    # Un cliente no puede entrar a endpoints del personal.
    forbidden = client.get("/api/customers", headers=portal_headers)
    assert forbidden.status_code == 401


def test_regenerate_activation_invalidates_previous_and_expires(client, cashier_headers, business_clock):
    created = create_customer(client, cashier_headers, cedula="555", name="Luis Gómez")
    first_token = created["activation"]["token"]
    customer_id = created["customer"]["id"]

    regenerated = client.post(f"/api/customers/{customer_id}/activation", headers=cashier_headers)
    assert regenerated.status_code == 200, regenerated.text
    second_token = regenerated.json()["activation"]["token"]
    assert second_token != first_token

    old = client.post(
        "/api/auth/portal/activate",
        json={"token": first_token, "cedula": "555", "password": "ClaveNueva1"},
    )
    assert old.status_code == 400

    # El enlace vence a las 72 horas.
    from datetime import timedelta

    business_clock["now"] = business_clock["now"] + timedelta(hours=73)
    expired = client.post(
        "/api/auth/portal/activate",
        json={"token": second_token, "cedula": "555", "password": "ClaveNueva1"},
    )
    assert expired.status_code == 400
    assert "venció" in expired.json()["detail"]


def test_password_reset_for_activated_customer(client, cashier_headers):
    created = create_customer(client, cashier_headers, cedula="777", name="Marta Ruiz")
    customer_id = created["customer"]["id"]
    token = created["activation"]["token"]
    assert client.post(
        "/api/auth/portal/activate",
        json={"token": token, "cedula": "777", "password": "ClaveVieja1"},
    ).status_code == 200

    reset = client.post(f"/api/customers/{customer_id}/activation", headers=cashier_headers)
    assert reset.status_code == 200
    new_token = reset.json()["activation"]["token"]
    assert client.post(
        "/api/auth/portal/activate",
        json={"token": new_token, "cedula": "777", "password": "ClaveNueva2"},
    ).status_code == 200

    assert client.post(
        "/api/auth/portal/login", json={"cedula": "777", "password": "ClaveVieja1"}
    ).status_code == 401
    assert client.post(
        "/api/auth/portal/login", json={"cedula": "777", "password": "ClaveNueva2"}
    ).status_code == 200


def test_bad_customer_data_is_rejected(client, cashier_headers):
    bad_phone = client.post(
        "/api/customers",
        headers=cashier_headers,
        json={"cedula": "123", "full_name": "Sin Teléfono", "phone": "abc"},
    )
    assert bad_phone.status_code == 400
    assert "teléfono" in bad_phone.json()["detail"]

    short_name = client.post(
        "/api/customers",
        headers=cashier_headers,
        json={"cedula": "124", "full_name": "A", "phone": "3001234567"},
    )
    assert short_name.status_code == 422
