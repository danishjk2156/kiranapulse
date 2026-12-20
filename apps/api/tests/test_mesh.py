"""Tests for Kirana Mesh engine, 80/20 math, Blind Privacy, Sunday netting, and WS."""

from __future__ import annotations

import copy
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import orders_repo
from app.services.mesh_engine import compute_80_20_split


@pytest.fixture(autouse=True)
def reset_local_bundle() -> None:
    """Snapshot and restore _SHARED_LOCAL_BUNDLE around each test."""
    orders_repo._SHARED_LOCAL_BUNDLE = None
    original = copy.deepcopy(orders_repo.get_shared_local_bundle())
    yield
    orders_repo._SHARED_LOCAL_BUNDLE = original


def test_80_20_decimal_math() -> None:
    total_mrp, total_wholesale, margin, supplier_payout, seller_share = compute_80_20_split(
        unit_mrp=Decimal("60.00"),
        unit_wholesale_cost=Decimal("55.00"),
        qty=Decimal("2.00"),
    )
    assert total_mrp == Decimal("120.00")
    assert total_wholesale == Decimal("110.00")
    assert margin == Decimal("10.00")
    assert supplier_payout == Decimal("118.00")  # 110.00 + 0.80 * 10.00
    assert seller_share == Decimal("2.00")       # 0.20 * 10.00


def test_clear_slow_stock_ranking_and_reciprocity_cap() -> None:
    bundle = orders_repo.get_shared_local_bundle()
    selling_shop = bundle["shops"][0]  # Senthil Stores
    partner_1 = bundle["shops"][1]     # Murugan Provision Store (closer)
    partner_2 = bundle["shops"][2]     # Lakshmi Super Mart (further, within 1km)
    partner_3 = bundle["shops"][3]     # Bala & Co Kirana

    test_sku_id = "test-sku-slow-stock-001"
    bundle["master_skus"].append(
        {
            "id": test_sku_id,
            "canonical_name": "Test Filter Coffee 200g",
            "brand": "Narasus",
            "category": "Beverages",
            "unit_size": "200g",
            "mrp": "120.00",
            "wholesale_est": "100.00",
            "aliases": ["coffee"],
        }
    )

    # Remove any existing inventory for test_sku_id
    bundle["shop_inventory"] = [
        i for i in bundle["shop_inventory"] if i["sku_id"] != test_sku_id
    ]
    # Partner 1: closer, clear_slow_stock=False
    bundle["shop_inventory"].append(
        {
            "id": "inv-p1",
            "shop_id": partner_1["id"],
            "sku_id": test_sku_id,
            "stock_qty": "10.00",
            "selling_price": "120.00",
            "wholesale_cost": "100.00",
            "clear_slow_stock": False,
            "is_published": True,
        }
    )
    # Partner 2: further, clear_slow_stock=True -> MUST win ranking
    bundle["shop_inventory"].append(
        {
            "id": "inv-p2",
            "shop_id": partner_2["id"],
            "sku_id": test_sku_id,
            "stock_qty": "10.00",
            "selling_price": "120.00",
            "wholesale_cost": "100.00",
            "clear_slow_stock": True,
            "is_published": True,
        }
    )
    # Partner 3: clear_slow_stock=True, but reciprocity_ratio < 0.50 -> MUST be excluded
    partner_3["reciprocity_ratio"] = "0.4000"
    bundle["shop_inventory"].append(
        {
            "id": "inv-p3",
            "shop_id": partner_3["id"],
            "sku_id": test_sku_id,
            "stock_qty": "10.00",
            "selling_price": "120.00",
            "wholesale_cost": "100.00",
            "clear_slow_stock": True,
            "is_published": True,
        }
    )

    client = TestClient(app)
    resp = client.post(
        "/api/v1/mesh/find-relays",
        json={
            "selling_shop_id": selling_shop["id"],
            "missing_items": [{"sku_id": test_sku_id, "qty": "2"}],
            "settlement_week": "2026-12-20",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["relays"]) == 1
    relay = data["relays"][0]
    assert relay["supplying_shop_id"] == partner_2["id"]
    assert relay["clear_slow_stock"] is True
    assert relay["distance_meters"] <= 1000
    assert Decimal(relay["supplier_payout"]) == Decimal("232.00")
    assert Decimal(relay["seller_share"]) == Decimal("8.00")


def test_blind_customer_privacy_and_accept_websocket_flow() -> None:
    bundle = orders_repo.get_shared_local_bundle()
    selling_shop = bundle["shops"][0]
    supplying_shop = bundle["shops"][1]
    sku = bundle["master_skus"][0]

    # Ensure supplying_shop has deterministic stock for sku[0]
    bundle["shop_inventory"] = [
        i
        for i in bundle["shop_inventory"]
        if not (i["sku_id"] == sku["id"] and i["shop_id"] != selling_shop["id"])
    ]
    bundle["shop_inventory"].append(
        {
            "id": "inv-blind-test",
            "shop_id": supplying_shop["id"],
            "sku_id": sku["id"],
            "stock_qty": "8.00",
            "selling_price": sku["mrp"],
            "wholesale_cost": sku["wholesale_est"],
            "clear_slow_stock": True,
            "is_published": True,
        }
    )

    client = TestClient(app)
    find_resp = client.post(
        "/api/v1/mesh/find-relays",
        json={
            "selling_shop_id": selling_shop["id"],
            "missing_items": [{"sku_id": sku["id"], "qty": "3"}],
            "settlement_week": "2026-12-20",
        },
    )
    assert find_resp.status_code == 200
    relay = find_resp.json()["relays"][0]
    relay_id = relay["relay_id"]
    sup_id = relay["supplying_shop_id"]

    # Check supplier dashboard incoming_supplier_requests -> strictly blind
    dash_resp = client.get(f"/api/v1/mesh/dashboard/{sup_id}?settlement_week=2026-12-20")
    assert dash_resp.status_code == 200
    dash = dash_resp.json()
    assert len(dash["incoming_supplier_requests"]) == 1
    blind_req = dash["incoming_supplier_requests"][0]
    assert set(blind_req.keys()) == {
        "relay_id",
        "sku_id",
        "sku_name",
        "qty",
        "supplier_payout",
        "status",
        "created_at",
    }
    for forbidden in ("customer_id", "customer_name", "phone", "address", "selling_shop_id"):
        assert forbidden not in blind_req

    # Connect WebSocket for supplying shop and accept relay
    with client.websocket_connect(f"/api/v1/mesh/ws/{sup_id}") as ws:
        connected = ws.receive_json()
        assert connected["event"] == "CONNECTED"

        accept_resp = client.post(f"/api/v1/mesh/relays/{relay_id}/accept")
        assert accept_resp.status_code == 200
        accepted = accept_resp.json()
        assert accepted["status"] == "ACCEPTED"
        assert Decimal(accepted["remaining_supplying_stock"]) == Decimal("5.00")

        ws_msg = ws.receive_json()
        assert ws_msg["event"] == "RELAY_ACCEPTED"
        assert set(ws_msg["relay"].keys()) == {
            "relay_id",
            "sku_id",
            "sku_name",
            "qty",
            "supplier_payout",
            "status",
            "created_at",
        }
        assert ws_msg["relay"]["status"] == "ACCEPTED"


def test_sunday_auto_netting_pairwise_upi_links() -> None:
    bundle = orders_repo.get_shared_local_bundle()
    shop_a = bundle["shops"][0]  # Senthil Stores
    shop_b = bundle["shops"][1]  # Murugan Provision Store
    week = "2026-12-20"

    bundle["mesh_relays"] = [
        {
            "id": "r-a-owes-b",
            "order_item_id": None,
            "selling_shop_id": shop_a["id"],
            "supplying_shop_id": shop_b["id"],
            "sku_id": bundle["master_skus"][0]["id"],
            "sku_name": bundle["master_skus"][0]["canonical_name"],
            "qty": "5.00",
            "mrp": "150.00",
            "wholesale_cost": "137.50",
            "retail_margin": "12.50",
            "supplier_payout": "147.50",
            "seller_share": "2.50",
            "status": "ACCEPTED",
            "settlement_week": week,
            "created_at": "2026-12-17T06:00:00Z",
        },
        {
            "id": "r-b-owes-a",
            "order_item_id": None,
            "selling_shop_id": shop_b["id"],
            "supplying_shop_id": shop_a["id"],
            "sku_id": bundle["master_skus"][1]["id"],
            "sku_name": bundle["master_skus"][1]["canonical_name"],
            "qty": "1.00",
            "mrp": "60.00",
            "wholesale_cost": "55.00",
            "retail_margin": "5.00",
            "supplier_payout": "59.00",
            "seller_share": "1.00",
            "status": "PICKED_UP",
            "settlement_week": week,
            "created_at": "2026-12-17T06:05:00Z",
        },
    ]

    client = TestClient(app)
    resp = client.get(f"/api/v1/mesh/settlements/{shop_a['id']}?settlement_week={week}")
    assert resp.status_code == 200
    data = resp.json()
    assert Decimal(data["total_net_payable"]) == Decimal("88.50")  # 147.50 - 59.00
    assert Decimal(data["total_net_receivable"]) == Decimal("0.00")
    assert len(data["pairs"]) == 1
    pair = data["pairs"][0]
    assert pair["direction"] == "PAY"
    assert Decimal(pair["net_amount"]) == Decimal("88.50")
    assert pair["upi_deep_link"].startswith("upi://pay?")
    assert "am=88.50" in pair["upi_deep_link"]
    assert "murugan.prov%40okaxis" in pair["upi_deep_link"]
