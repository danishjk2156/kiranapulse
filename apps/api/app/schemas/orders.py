"""Pydantic v2 schemas for orders, UPI intent, ACID Khata, and delivery receipts."""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.ingest import to_money


class OrderItemInput(BaseModel):
    sku_id: str
    qty: Decimal = Field(gt=Decimal("0"))
    unit_price: Decimal = Field(ge=Decimal("0"))
    is_relayed: bool = False

    @field_validator("qty", "unit_price", mode="before")
    @classmethod
    def _coerce_decimal(cls, v: Any) -> Decimal:
        return to_money(v)


class OrderCheckoutRequest(BaseModel):
    selling_shop_id: str
    customer_phone: str = "+919840200001"
    payment_mode: Literal["UPI", "KHATA"]
    items: list[OrderItemInput] = Field(min_length=1)


class OrderCheckoutResponse(BaseModel):
    order_id: str
    selling_shop_id: str
    shop_name: str
    status: Literal["PENDING", "RELAY_PENDING", "CONFIRMED", "DELIVERED"]
    payment_mode: Literal["UPI", "KHATA"]
    total_amount: Decimal
    upi_deep_link: str | None = None
    khata_account_id: str | None = None
    khata_balance_after: Decimal | None = None
    khata_remaining_limit: Decimal | None = None


class OrderDeliverResponse(BaseModel):
    order_id: str
    status: Literal["DELIVERED"]
    whatsapp_receipt_sent: bool
    whatsapp_mode: Literal["LIVE", "SANDBOX"]
    receipt_preview: str


class KhataRepayRequest(BaseModel):
    amount: Decimal = Field(gt=Decimal("0"))
    upi_ref: str | None = None

    @field_validator("amount", mode="before")
    @classmethod
    def _coerce_amount(cls, v: Any) -> Decimal:
        return to_money(v)


class KhataRepayResponse(BaseModel):
    account_id: str
    new_balance: Decimal
    credit_limit: Decimal
    remaining_limit: Decimal
    shop_trust_score: int


class StoreCatalogItem(BaseModel):
    sku_id: str
    canonical_name: str
    category: str
    unit_size: str
    selling_price: Decimal
    stock_qty: Decimal


class StoreInfoResponse(BaseModel):
    shop_id: str
    slug: str
    name: str
    owner_name: str
    upi_vpa: str
    trust_score: int
    khata_account_id: str | None = None
    khata_credit_limit: Decimal = Decimal("2000.00")
    khata_current_balance: Decimal = Decimal("0.00")
    khata_remaining_limit: Decimal = Decimal("2000.00")
    featured_items: list[StoreCatalogItem] = Field(default_factory=list)
