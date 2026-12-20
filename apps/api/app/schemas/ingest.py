"""Pydantic v2 schemas for multimodal ingestion and SKU matching."""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator


def to_money(value: Decimal | int | float | str) -> Decimal:
    """Quantize numeric value to 2 decimal places using ROUND_HALF_UP."""
    return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class RawParsedItem(BaseModel):
    raw_text: str
    item_name_en: str
    quantity: Decimal = Field(gt=Decimal("0"))
    unit: Literal["kg", "L", "pcs", "pack"] = "pcs"
    price_inr: Decimal = Field(ge=Decimal("0"))
    action: Literal["RESTOCK", "OUT_OF_STOCK", "ORDER"] = "RESTOCK"
    confidence: float = Field(ge=0.0, le=1.0)

    @field_validator("quantity", "price_inr", mode="before")
    @classmethod
    def _coerce_decimal(cls, v: Any) -> Decimal:
        return to_money(v)


class GeminiExtractionResponse(BaseModel):
    items: list[RawParsedItem] = Field(default_factory=list)


class MatchedSKU(BaseModel):
    sku_id: str
    canonical_name: str
    brand: str
    category: str
    unit_size: str
    mrp: Decimal
    wholesale_est: Decimal
    similarity: float = Field(ge=0.0, le=1.0)


class ParsedInventoryItem(BaseModel):
    raw_text: str
    item_name_en: str
    quantity: Decimal
    unit: Literal["kg", "L", "pcs", "pack"]
    price_inr: Decimal
    action: Literal["RESTOCK", "OUT_OF_STOCK", "ORDER"]
    confidence: float = Field(ge=0.0, le=1.0)
    needs_confirmation: bool
    matched_sku: MatchedSKU | None = None


class MerchantBillIngestResponse(BaseModel):
    shop_id: str
    used_fallback_model: bool
    model_used: str
    requires_confirmation_count: int
    items: list[ParsedInventoryItem]


class MerchantConfirmItem(BaseModel):
    sku_id: str
    stock_qty: Decimal = Field(ge=Decimal("0"))
    selling_price: Decimal = Field(ge=Decimal("0"))
    wholesale_cost: Decimal | None = Field(default=None, ge=Decimal("0"))
    clear_slow_stock: bool = False
    confirmed: bool = True
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)

    @field_validator("stock_qty", "selling_price", mode="before")
    @classmethod
    def _coerce_money(cls, v: Any) -> Decimal:
        return to_money(v)

    @field_validator("wholesale_cost", mode="before")
    @classmethod
    def _coerce_optional_money(cls, v: Any) -> Decimal | None:
        if v is None:
            return None
        return to_money(v)


class MerchantConfirmRequest(BaseModel):
    shop_id: str
    items: list[MerchantConfirmItem] = Field(min_length=1)


class MerchantConfirmResponse(BaseModel):
    shop_id: str
    published_count: int
    updated_sku_ids: list[str]


class SmartSwapOption(BaseModel):
    sku_id: str
    canonical_name: str
    unit_size: str
    selling_price: Decimal


class HouseholdCartItem(BaseModel):
    raw_text: str
    item_name_en: str
    requested_qty: Decimal
    unit: Literal["kg", "L", "pcs", "pack"]
    confidence: float
    needs_confirmation: bool
    sku_id: str | None = None
    canonical_name: str | None = None
    unit_price: Decimal = Decimal("0.00")
    line_total: Decimal = Decimal("0.00")
    availability: Literal["IN_STOCK", "MESH_RELAY", "UNMATCHED", "OUT_OF_STOCK"]
    mesh_distance_m: int | None = None
    smart_swaps: list[SmartSwapOption] = Field(default_factory=list)


class HouseholdParchiResponse(BaseModel):
    shop_id: str
    shop_name: str
    used_fallback_model: bool
    items: list[HouseholdCartItem]
    estimated_total: Decimal
    delivery_fee: Decimal = Decimal("0.00")
