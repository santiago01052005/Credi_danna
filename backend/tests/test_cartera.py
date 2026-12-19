from datetime import timedelta

from conftest import login_staff
from helpers import create_customer, create_product, make_payment, make_sale, manual_item


def test_credit_sale_fifo_payments_and_receipt(client, owner_headers, cashier_headers, business_clock):
    customer = create_customer(client, cashier_headers)["customer"]
    customer_id = customer["id"]
    product = create_product(client, owner_headers, price_cents=250000, barcode="770001")

    # Venta 1: producto de catálogo + línea manual, vencimiento por defecto (30 días).
    sale1 = make_sale(
        client,
        cashier_headers,
        customer_id,
        [{"product_id": product["id"], "quantity": 2}, manual_item(150000, "Domicilio")],
        "sale-key-0001",
    )
    assert sale1.status_code == 201, sale1.text
    body1 = sale1.json()
    assert body1["sale"]["number"] == "C-000001"
    assert body1["sale"]["total_cents"] == 650000
    assert body1["sale"]["due_date"] == "2026-02-14"
    assert body1["sale"]["cashier_name"] == "Carlos Cajero"
    assert len(body1["sale"]["items"]) == 2
    assert body1["new_balance_cents"] == 650000

    # Reintento idempotente: mismo crédito, sin duplicar cartera.
    retry = make_sale(
        client,
        cashier_headers,
        customer_id,
        [{"product_id": product["id"], "quantity": 2}, manual_item(150000, "Domicilio")],
        "sale-key-0001",
    )
    assert retry.status_code == 201
    assert retry.json()["sale"]["id"] == body1["sale"]["id"]

    # Cambiar el precio del catálogo no altera la venta anterior.
    changed = client.patch(
        f"/api/products/{product['id']}", headers=owner_headers, json={"price_cents": 300000}
    )
    assert changed.status_code == 200
    old_sale = client.get(f"/api/sales/{body1['sale']['id']}", headers=cashier_headers).json()["sale"]
    assert old_sale["items"][0]["unit_price_cents"] == 250000

    # Venta 2 con precio nuevo y vencimiento corto.
    sale2 = make_sale(
        client,
        cashier_headers,
        customer_id,
        [{"product_id": product["id"], "quantity": 1}, manual_item(50000, "Bolsa")],
        "sale-key-0002",
        due_date="2026-01-20",
    )
    assert sale2.status_code == 201, sale2.text
    assert sale2.json()["sale"]["total_cents"] == 350000
    assert sale2.json()["new_balance_cents"] == 1000000

    # Abono 1: cubre por completo la venta más antigua y abona a la segunda.
    pay1 = make_payment(
        client, cashier_headers, customer_id, 700000, "pay-key-0001", reference="Recibo caja 12"
    )
    assert pay1.status_code == 201, pay1.text
    assert pay1.json()["new_balance_cents"] == 300000
    # El número del comprobante usa el consecutivo del libro (cargos y abonos).
    assert pay1.json()["payment"]["number"] == "A-000003"

    retry_pay = make_payment(
        client, cashier_headers, customer_id, 700000, "pay-key-0001", reference="Recibo caja 12"
    )
    assert retry_pay.status_code == 201
    assert retry_pay.json()["payment"]["id"] == pay1.json()["payment"]["id"]

    detail = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert detail["balance_cents"] == 300000
    assert detail["charges"][0]["outstanding_cents"] == 0
    assert detail["charges"][0]["status"] == "paid"
    assert detail["charges"][1]["outstanding_cents"] == 300000
    assert detail["charges"][1]["paid_cents"] == 50000
    assert detail["charges"][1]["status"] == "partial"
    assert len([e for e in detail["history"] if e["kind"] == "payment"]) == 1

    # No se admite abonar más que el saldo.
    too_much = make_payment(client, cashier_headers, customer_id, 300001, "pay-key-0002")
    assert too_much.status_code == 400
    assert "supera el saldo pendiente" in too_much.json()["detail"]

    # Abono parcial por transferencia.
    pay2 = make_payment(
        client, cashier_headers, customer_id, 200000, "pay-key-0003", method="transfer", reference="Nequi 987"
    )
    assert pay2.status_code == 201
    assert pay2.json()["new_balance_cents"] == 100000

    # Al día siguiente del vencimiento de la venta 2, solo ese saldo está vencido.
    business_clock["now"] = business_clock["now"] + timedelta(days=6)
    detail = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert detail["status"] == "overdue"
    assert detail["overdue_cents"] == 100000
    assert detail["max_overdue_days"] == 1
    assert detail["charges"][0]["overdue_days"] == 0
    assert detail["charges"][1]["overdue_days"] == 1
    assert detail["charges"][1]["outstanding_cents"] == 100000
    assert detail["charges"][1]["items"][0]["description"] == "Arroz 500 g"

    overdue = client.get("/api/overdue", headers=cashier_headers)
    assert overdue.status_code == 200
    assert len(overdue.json()) == 1
    assert overdue.json()[0]["customer"]["id"] == customer_id
    assert overdue.json()[0]["overdue_cents"] == 100000
    assert overdue.json()[0]["max_overdue_days"] == 1

    dashboard = client.get("/api/dashboard", headers=cashier_headers).json()
    assert dashboard["overdue_customers"] == 1
    assert dashboard["overdue_cents"] == 100000
    assert dashboard["payments_today_cents"] == 0
    assert dashboard["credits_today_cents"] == 0

    # El cajero no puede ajustar; el dueño sí, hasta el saldo disponible.
    forbidden = client.post(
        f"/api/sales/{sale2.json()['sale']['id']}/adjustments",
        headers=cashier_headers,
        json={"amount_cents": 30000, "note": "Reclamo de producto", "idempotency_key": "adj-key-0001"},
    )
    assert forbidden.status_code == 403

    sale2_id = sale2.json()["sale"]["id"]
    adjust = client.post(
        f"/api/sales/{sale2_id}/adjustments",
        headers=owner_headers,
        json={"amount_cents": 30000, "note": "Reclamo de producto", "idempotency_key": "adj-key-0001"},
    )
    assert adjust.status_code == 200, adjust.text
    assert adjust.json()["new_balance_cents"] == 70000

    too_big = client.post(
        f"/api/sales/{sale2_id}/adjustments",
        headers=owner_headers,
        json={"amount_cents": 70001, "note": "Otro ajuste", "idempotency_key": "adj-key-0002"},
    )
    assert too_big.status_code == 400
    assert "máximo permitido" in too_big.json()["detail"]

    pay3 = make_payment(client, cashier_headers, customer_id, 70000, "pay-key-0004")
    assert pay3.status_code == 201
    assert pay3.json()["new_balance_cents"] == 0

    paid_detail = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert paid_detail["balance_cents"] == 0
    assert paid_detail["status"] == "current"
    assert paid_detail["overdue_cents"] == 0
    assert paid_detail["charges"][1]["adjusted_cents"] == 30000
    assert paid_detail["charges"][1]["paid_cents"] == 320000
    assert paid_detail["charges"][1]["outstanding_cents"] == 0
    assert client.get("/api/overdue", headers=cashier_headers).json() == []

    # Un crédito ya pagado no se puede ajustar ni anular (no hay reembolsos en esta etapa).
    adjust_paid = client.post(
        f"/api/sales/{sale2_id}/adjustments",
        headers=owner_headers,
        json={"amount_cents": 1000, "note": "Ajuste tardío", "idempotency_key": "adj-key-0003"},
    )
    assert adjust_paid.status_code == 400
    void_paid = client.post(
        f"/api/sales/{sale2_id}/void",
        headers=owner_headers,
        json={"note": "Anulación tardía", "idempotency_key": "void-key-0001"},
    )
    assert void_paid.status_code == 400


def test_void_reversal_and_fifo_reallocation(client, owner_headers, cashier_headers, business_clock):
    customer = create_customer(client, cashier_headers, cedula="9001")["customer"]
    customer_id = customer["id"]

    sale1 = make_sale(client, cashier_headers, customer_id, [manual_item(100000, "Compra 1")], "sale-a-0001")
    sale2 = make_sale(client, cashier_headers, customer_id, [manual_item(60000, "Compra 2")], "sale-a-0002")
    assert sale1.status_code == 201 and sale2.status_code == 201
    sale1_id = sale1.json()["sale"]["id"]
    sale2_id = sale2.json()["sale"]["id"]

    pay = make_payment(client, cashier_headers, customer_id, 40000, "pay-a-0001")
    assert pay.status_code == 201
    assert pay.json()["new_balance_cents"] == 120000

    before = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert before["charges"][0]["outstanding_cents"] == 60000
    assert before["charges"][1]["outstanding_cents"] == 60000

    # Anular la compra 1: el abono de 40.000 se reasigna a la compra 2.
    void = client.post(
        f"/api/sales/{sale1_id}/void",
        headers=owner_headers,
        json={"note": "La clienta devolvió todo lo de la compra 1", "idempotency_key": "void-a-0001"},
    )
    assert void.status_code == 200, void.text
    assert void.json()["void"]["amount_cents"] == 100000
    assert void.json()["new_balance_cents"] == 20000

    retry = client.post(
        f"/api/sales/{sale1_id}/void",
        headers=owner_headers,
        json={"note": "La clienta devolvió todo lo de la compra 1", "idempotency_key": "void-a-0001"},
    )
    assert retry.status_code == 200
    assert retry.json()["void"]["id"] == void.json()["void"]["id"]

    after = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert after["charges"][0]["status"] == "voided"
    assert after["charges"][0]["outstanding_cents"] == 0
    assert after["charges"][0]["remaining_gross_cents"] == 0
    assert after["charges"][1]["outstanding_cents"] == 20000
    assert after["charges"][1]["paid_cents"] == 40000
    assert after["balance_cents"] == 20000

    second_void = client.post(
        f"/api/sales/{sale1_id}/void",
        headers=owner_headers,
        json={"note": "Intento repetido con otra clave", "idempotency_key": "void-a-0002"},
    )
    assert second_void.status_code == 400
    assert "anulado por completo" in second_void.json()["detail"]

    settlement = make_payment(client, cashier_headers, customer_id, 20000, "pay-a-0002")
    assert settlement.json()["new_balance_cents"] == 0

    # Revertir el abono de 40.000 vuelve a dejar saldo por 40.000.
    payment_id = pay.json()["payment"]["id"]
    cashier_reverse = client.post(
        f"/api/payments/{payment_id}/reverse",
        headers=cashier_headers,
        json={"note": "No permitido", "idempotency_key": "rev-a-0001"},
    )
    assert cashier_reverse.status_code == 403

    reversal = client.post(
        f"/api/payments/{payment_id}/reverse",
        headers=owner_headers,
        json={"note": "Transferencia rechazada por el banco", "idempotency_key": "rev-a-0001"},
    )
    assert reversal.status_code == 200, reversal.text
    assert reversal.json()["reversal"]["amount_cents"] == 40000
    assert reversal.json()["new_balance_cents"] == 40000

    reversal_retry = client.post(
        f"/api/payments/{payment_id}/reverse",
        headers=owner_headers,
        json={"note": "Transferencia rechazada por el banco", "idempotency_key": "rev-a-0001"},
    )
    assert reversal_retry.status_code == 200
    assert reversal_retry.json()["reversal"]["id"] == reversal.json()["reversal"]["id"]

    duplicate = client.post(
        f"/api/payments/{payment_id}/reverse",
        headers=owner_headers,
        json={"note": "Otro intento", "idempotency_key": "rev-a-0002"},
    )
    assert duplicate.status_code == 409

    final = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert final["balance_cents"] == 40000
    assert final["charges"][1]["outstanding_cents"] == 40000
    assert final["charges"][1]["paid_cents"] == 20000
    payment_history = [e for e in final["history"] if e["id"] == payment_id][0]
    assert payment_history["reversible_cents"] == 0
    assert any(e["kind"] == "payment_reversal" for e in final["history"])


def test_opening_balance_fifo_and_date_rules(client, owner_headers, cashier_headers, business_clock):
    customer = create_customer(client, cashier_headers, cedula="8001", name="Pedro Antiguo")["customer"]
    customer_id = customer["id"]

    opening_payload = {
        "amount_cents": 500000,
        "date": "2025-12-01",
        "due_date": "2025-12-15",
        "note": "Saldo según libro al 30 de noviembre",
        "idempotency_key": "open-key-0001",
    }
    forbidden = client.post(
        f"/api/customers/{customer_id}/opening-balance", headers=cashier_headers, json=opening_payload
    )
    assert forbidden.status_code == 403

    opening = client.post(
        f"/api/customers/{customer_id}/opening-balance", headers=owner_headers, json=opening_payload
    )
    assert opening.status_code == 201, opening.text
    assert opening.json()["new_balance_cents"] == 500000
    assert opening.json()["opening_balance"]["number"] == "S-000001"

    retry = client.post(
        f"/api/customers/{customer_id}/opening-balance", headers=owner_headers, json=opening_payload
    )
    assert retry.status_code == 201
    assert retry.json()["opening_balance"]["entry_id"] == opening.json()["opening_balance"]["entry_id"]

    second = dict(opening_payload, idempotency_key="open-key-0002")
    duplicate = client.post(
        f"/api/customers/{customer_id}/opening-balance", headers=owner_headers, json=second
    )
    assert duplicate.status_code == 409
    assert "ya tiene un saldo inicial" in duplicate.json()["detail"]

    future = create_customer(client, cashier_headers, cedula="8002", name="Cliente Futuro")["customer"]
    future_payload = {
        "amount_cents": 100000,
        "date": "2026-01-16",
        "note": "Fecha futura no permitida",
        "idempotency_key": "open-key-0003",
    }
    assert client.post(
        f"/api/customers/{future['id']}/opening-balance", headers=owner_headers, json=future_payload
    ).status_code == 400

    # CRUD de cliente: actualizar nombre y teléfono.
    updated = client.patch(
        f"/api/customers/{customer_id}",
        headers=cashier_headers,
        json={"full_name": "Pedro Antonio Antiguo", "phone": "3009998877"},
    )
    assert updated.status_code == 200
    assert updated.json()["customer"]["phone"] == "3009998877"

    # El saldo inicial vence el 15 de diciembre; al 15 de enero ya está vencido.
    detail = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert detail["overdue_cents"] == 500000
    assert detail["max_overdue_days"] == 31

    past_due = make_sale(
        client, cashier_headers, customer_id, [manual_item(100000, "Compra nueva")], "sale-open-0001", due_date="2026-01-10"
    )
    assert past_due.status_code == 400
    assert "anterior a hoy" in past_due.json()["detail"]

    sale = make_sale(
        client, cashier_headers, customer_id, [manual_item(100000, "Compra nueva")], "sale-open-0002", due_date="2026-01-15"
    )
    assert sale.status_code == 201
    assert sale.json()["new_balance_cents"] == 600000

    # El abono cubre primero el saldo inicial (más antiguo).
    pay = make_payment(client, cashier_headers, customer_id, 550000, "pay-open-0001")
    assert pay.status_code == 201
    assert pay.json()["new_balance_cents"] == 50000

    detail = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert detail["charges"][0]["status"] == "paid"
    assert detail["charges"][0]["outstanding_cents"] == 0
    assert detail["charges"][1]["outstanding_cents"] == 50000
    assert detail["charges"][1]["paid_cents"] == 50000
    assert detail["charges"][1]["status"] == "partial"
    assert detail["overdue_cents"] == 0

    # Al día siguiente, la compra que vencía hoy pasa a vencida.
    business_clock["now"] = business_clock["now"] + timedelta(days=1)
    detail = client.get(f"/api/customers/{customer_id}", headers=cashier_headers).json()["account"]
    assert detail["overdue_cents"] == 50000
    assert detail["max_overdue_days"] == 1


def test_inactive_product_cannot_be_sold_and_validation(client, owner_headers, cashier_headers):
    customer = create_customer(client, cashier_headers, cedula="7001")["customer"]
    product = create_product(client, owner_headers, name="Leche", price_cents=450000, barcode="770999")
    assert client.patch(
        f"/api/products/{product['id']}", headers=owner_headers, json={"active": False}
    ).status_code == 200

    sale = make_sale(
        client, cashier_headers, customer["id"], [{"product_id": product["id"], "quantity": 1}], "sale-inactive-001"
    )
    assert sale.status_code == 400
    assert "ya no está disponible" in sale.json()["detail"]

    no_items = client.post(
        "/api/sales",
        headers=cashier_headers,
        json={"customer_id": customer["id"], "items": [], "idempotency_key": "sale-empty-0001"},
    )
    assert no_items.status_code == 422

    missing_manual_price = client.post(
        "/api/sales",
        headers=cashier_headers,
        json={
            "customer_id": customer["id"],
            "items": [{"description": "Sin precio", "quantity": 1}],
            "idempotency_key": "sale-manual-0001",
        },
    )
    assert missing_manual_price.status_code == 422

    duplicate_barcode = client.post(
        "/api/products",
        headers=owner_headers,
        json={"name": "Otra leche", "price_cents": 500000, "barcode": "770999"},
    )
    assert duplicate_barcode.status_code == 409

    no_balance = make_payment(client, cashier_headers, customer["id"], 100000, "pay-zero-0001")
    assert no_balance.status_code == 400
    assert "no tiene saldo pendiente" in no_balance.json()["detail"]

    # Un cliente existente sin saldo no debe poder abonar.
    assert client.get("/api/customers", headers=cashier_headers).json()[0]["balance_cents"] == 0
