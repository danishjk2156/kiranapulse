from decimal import Decimal
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.ingest import GeminiExtractionResponse, RawParsedItem
from app.services.gemini_parser import TieredGeminiParser
from app.services.sku_matcher import SKUMatcher

client = TestClient(app)


@pytest.mark.asyncio
async def test_tiered_gemini_parser_skips_fallback_when_confident() -> None:
    parser = TieredGeminiParser(api_key="test-key")
    high_conf = GeminiExtractionResponse(
        items=[
            RawParsedItem(
                raw_text="Toor Dal 1kg 165",
                item_name_en="Toor Dal 1kg",
                quantity=Decimal("5.00"),
                unit="kg",
                price_inr=Decimal("165.00"),
                action="RESTOCK",
                confidence=0.95,
            )
        ]
    )

    with patch.object(parser, "_call_model", return_value=high_conf) as mock_call:
        items, used_fallback, model_used = await parser.parse(
            mode="merchant", transcript="Toor Dal 5kg"
        )

    assert len(items) == 1
    assert used_fallback is False
    assert model_used == parser.fast_model
    mock_call.assert_called_once()


@pytest.mark.asyncio
async def test_tiered_gemini_parser_escalates_below_082() -> None:
    parser = TieredGeminiParser(api_key="test-key")
    low_conf = GeminiExtractionResponse(
        items=[
            RawParsedItem(
                raw_text="Aavin 1L ?",
                item_name_en="Aavin Full Cream Milk 1L",
                quantity=Decimal("2.00"),
                unit="L",
                price_inr=Decimal("60.00"),
                action="RESTOCK",
                confidence=0.71,
            )
        ]
    )
    fallback_res = GeminiExtractionResponse(
        items=[
            RawParsedItem(
                raw_text="Aavin 1L",
                item_name_en="Aavin Full Cream Milk 1L",
                quantity=Decimal("2.00"),
                unit="L",
                price_inr=Decimal("60.00"),
                action="RESTOCK",
                confidence=0.91,
            )
        ]
    )

    with patch.object(parser, "_call_model", side_effect=[low_conf, fallback_res]) as mock_call:
        items, used_fallback, model_used = await parser.parse(
            mode="merchant", transcript="Aavin 1L"
        )

    assert len(items) == 1
    assert used_fallback is True
    assert model_used == parser.fallback_model
    assert mock_call.call_count == 2


@pytest.mark.asyncio
async def test_sku_matcher_fuzzy_and_tamil_aliases() -> None:
    matcher = SKUMatcher(database_url="")
    aavin_matches = await matcher.match_sku("Aavin Full Cream Milk 1L", limit=1)
    assert len(aavin_matches) == 1
    assert aavin_matches[0].canonical_name == "Aavin Full Cream Milk 1L"

    tamil_matches = await matcher.match_sku("thuvaram paruppu", limit=3)
    assert any("Toor Dal" in m.canonical_name for m in tamil_matches)


def test_merchant_bill_and_amber_confirmation_gate() -> None:
    res = client.post(
        "/api/v1/ingest/merchant-bill",
        data={"shop_id": "senthil-stores"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["requires_confirmation_count"] >= 1
    low_item = next(i for i in body["items"] if i["needs_confirmation"])
    sku_id = low_item["matched_sku"]["sku_id"]

    # Attempting to confirm a low-confidence item with confirmed=False must fail
    bad_confirm = client.post(
        "/api/v1/ingest/merchant-confirm",
        json={
            "shop_id": body["shop_id"],
            "items": [
                {
                    "sku_id": sku_id,
                    "stock_qty": "10.00",
                    "selling_price": "158.00",
                    "confidence": low_item["confidence"],
                    "confirmed": False,
                }
            ],
        },
    )
    assert bad_confirm.status_code == 400
    assert bad_confirm.json()["error_code"] == "AMBER_CONFIRMATION_REQUIRED"

    # Explicit confirmation succeeds
    ok_confirm = client.post(
        "/api/v1/ingest/merchant-confirm",
        json={
            "shop_id": body["shop_id"],
            "items": [
                {
                    "sku_id": sku_id,
                    "stock_qty": "10.00",
                    "selling_price": "158.00",
                    "confidence": low_item["confidence"],
                    "confirmed": True,
                    "clear_slow_stock": False,
                }
            ],
        },
    )
    assert ok_confirm.status_code == 200
    assert ok_confirm.json()["published_count"] == 1


def test_household_parchi_triggers_mesh_relay_for_aavin_milk() -> None:
    res = client.post(
        "/api/v1/ingest/household-parchi",
        data={"shop_id": "senthil-stores"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["delivery_fee"] == "0.00"

    aavin_item = next(
        i for i in body["items"] if i["canonical_name"] == "Aavin Full Cream Milk 1L"
    )
    assert aavin_item["availability"] == "MESH_RELAY"
    assert aavin_item["mesh_distance_m"] is not None
    assert 150 <= aavin_item["mesh_distance_m"] <= 210
    assert len(aavin_item["smart_swaps"]) >= 1
