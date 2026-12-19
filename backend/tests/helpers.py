def create_customer(client, headers, cedula="1020304050", name="Ana Pérez", phone="3001234567"):
    response = client.post(
        "/api/customers",
        headers=headers,
        json={"cedula": cedula, "full_name": name, "phone": phone},
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_product(client, headers, name="Arroz 500 g", price_cents=250000, barcode="7701234567890"):
    response = client.post(
        "/api/products",
        headers=headers,
        json={"name": name, "price_cents": price_cents, "barcode": barcode},
    )
    assert response.status_code == 201, response.text
    return response.json()["product"]


def make_sale(client, headers, customer_id, items, key, due_date=None):
    payload = {"customer_id": customer_id, "items": items, "idempotency_key": key}
    if due_date is not None:
        payload["due_date"] = due_date
    return client.post("/api/sales", headers=headers, json=payload)


def make_payment(
    client, headers, customer_id, amount_cents, key, method="cash", reference=None, note=None
):
    payload = {
        "customer_id": customer_id,
        "amount_cents": amount_cents,
        "method": method,
        "idempotency_key": key,
    }
    if reference is not None:
        payload["reference"] = reference
    if note is not None:
        payload["note"] = note
    return client.post("/api/payments", headers=headers, json=payload)


def manual_item(amount_cents, description="Producto sin código", quantity=1):
    return {
        "description": description,
        "unit_price_cents": amount_cents,
        "quantity": quantity,
    }
