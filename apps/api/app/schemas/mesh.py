"""Pydantic v2 strict schemas for Kirana Mesh relay, settlements, and merchant dashboard."""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.ingest import to_money


class MeshMissingItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sku_id: str
    qty: Decimal = Field(gt=Decimal("0"))

    @field_validator("qty", mode="before")
    @classmethod
    def _coerce_qty(cls, v: Any) -> Decimal:
        return to_money(v)


class MeshFindRelaysRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selling_shop_id: str
    missing_items: list[MeshMissingItem] = Field(min_length=1)
    order_item_id: str | None = None
    settlement_week: str | None = None


class MeshRelayCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    relay_id: str
    sku_id: str
    sku_name: str
    qty: Decimal
    selling_shop_id: str
    supplying_shop_id: str
    supplying_shop_name: str
    distance_meters: int
    clear_slow_stock: bool
    mrp: Decimal
    wholesale_cost: Decimal
    retail_margin: Decimal
    supplier_payout: Decimal
    seller_share: Decimal
    status: Literal["REQUESTED", "ACCEPTED", "PICKED_UP", "SETTLED"]
    settlement_week: str
    created_at: str


class MeshFindRelaysResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    selling_shop_id: str
    relays: list[MeshRelayCandidate]
    unfulfilled_sku_ids: list[str] = Field(default_factory=list)


class SupplierRelayResponse(BaseModel):
    """Blind Customer Privacy: strictly excludes all customer PII and other order items."""

    model_config = ConfigDict(extra="forbid")

    relay_id: str
    sku_id: str
    sku_name: str
    qty: Decimal
    supplier_payout: Decimal
    status: Literal["REQUESTED", "ACCEPTED", "PICKED_UP", "SETTLED"]
    created_at: str


SupplierRelayNotification = SupplierRelayResponse


class MeshAcceptResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    relay_id: str
    status: Literal["ACCEPTED"]
    selling_shop_id: str
    supplying_shop_id: str
    supplying_shop_name: str
    sku_id: str
    sku_name: str
    qty: Decimal
    supplier_payout: Decimal
    seller_share: Decimal
    remaining_supplying_stock: Decimal
    pickup_instruction: str


class MeshSettlementPair(BaseModel):
    model_config = ConfigDict(extra="forbid")

    partner_shop_id: str
    partner_shop_name: str
    partner_upi_vpa: str
    shop_owes_partner: Decimal
    partner_owes_shop: Decimal
    net_amount: Decimal
    direction: Literal["PAY", "RECEIVE", "SETTLED"]
    upi_deep_link: str | None = None


class MeshSettlementsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shop_id: str
    shop_name: str
    settlement_week: str
    total_net_payable: Decimal
    total_net_receivable: Decimal
    pairs: list[MeshSettlementPair]


class DashboardOrderSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    order_id: str
    total_amount: Decimal
    payment_mode: str
    status: str
    whatsapp_receipt_sent: bool


class DashboardOutgoingRelay(BaseModel):
    model_config = ConfigDict(extra="forbid")

    relay_id: str
    sku_id: str
    sku_name: str
    qty: Decimal
    supplying_shop_id: str
    supplying_shop_name: str
    seller_share: Decimal
    supplier_payout: Decimal
    status: Literal["REQUESTED", "ACCEPTED", "PICKED_UP", "SETTLED"]
    pickup_instruction: str
    created_at: str


class MerchantDashboardResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shop_id: str
    shop_name: str
    trust_score: int = Field(ge=300, le=900)
    trust_tier: Literal["Tier-A", "Tier-B", "Tier-C"]
    incoming_orders: list[DashboardOrderSummary]
    outgoing_relays: list[DashboardOutgoingRelay]
    incoming_supplier_requests: list[SupplierRelayResponse]
    weekly_settlements: MeshSettlementsResponse
