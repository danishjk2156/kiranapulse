from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_store_info_and_upi_checkout_and_deliver() -> None:
    store_res = client.get("/api/v1/stores/senthil-stores")
    assert store_res.status_code == 200
    store = store_res.json()
    assert store["slug"] == "senthil-stores"
    assert len(store["featured_items"]) >= 1
    first_item = store["featured_items"][0]

    checkout_res = client.post(
        "/api/v1/orders/checkout",
        json={
            "selling_shop_id": "senthil-stores",
            "customer_phone": "+919840200001",
            "payment_mode": "UPI",
            "items": [
                {
                    "sku_id": first_item["sku_id"],
                    "qty": "2.00",
                    "unit_price": first_item["selling_price"],
                    "is_relayed": False,
                }
            ],
        },
    )
    assert checkout_res.status_code == 200
    order = checkout_res.json()
    assert order["upi_deep_link"] is not None
    assert order["upi_deep_link"].startswith("upi://pay?")
    assert order["status"] == "CONFIRMED"

    # Deliver order -> fires 1 WhatsApp Utility receipt (SANDBOX mode when token absent)
    deliver_res = client.post(f"/api/v1/orders/{order['order_id']}/deliver")
    assert deliver_res.status_code == 200
    delivered = deliver_res.json()
    assert delivered["status"] == "DELIVERED"
    assert delivered["whatsapp_receipt_sent"] is True
    assert delivered["whatsapp_mode"] == "SANDBOX"


def test_acid_khata_limit_and_repay() -> None:
    store_res = client.get("/api/v1/stores/senthil-stores")
    store = store_res.json()
    first_item = store["featured_items"][0]
    acct_id = store["khata_account_id"]
    assert acct_id is not None

    # Attempt over-limit Khata checkout (remaining limit < 5000)
    over_res = client.post(
        "/api/v1/orders/checkout",
        json={
            "selling_shop_id": "senthil-stores",
            "customer_phone": "+919840200001",
            "payment_mode": "KHATA",
            "items": [
                {
                    "sku_id": first_item["sku_id"],
                    "qty": "1.00",
                    "unit_price": "5000.00",
                    "is_relayed": False,
                }
            ],
        },
    )
    assert over_res.status_code == 400
    assert over_res.json()["error_code"] == "KHATA_LIMIT_EXCEEDED"

    # Valid Khata checkout
    ok_res = client.post(
        "/api/v1/orders/checkout",
        json={
            "selling_shop_id": "senthil-stores",
            "customer_phone": "+919840200001",
            "payment_mode": "KHATA",
            "items": [
                {
                    "sku_id": first_item["sku_id"],
                    "qty": "1.00",
                    "unit_price": "100.00",
                    "is_relayed": False,
                }
            ],
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["khata_balance_after"] == "520.00"

    # Repay Khata -> updates balance & recalculates Trust Score
    repay_res = client.post(
        f"/api/v1/khata/{acct_id}/repay",
        json={"amount": "120.00", "upi_ref": "UPI123456789"},
    )
    assert repay_res.status_code == 200
    repay = repay_res.json()
    assert repay["new_balance"] == "400.00"
    assert 300 <= repay["shop_trust_score"] <= 900
