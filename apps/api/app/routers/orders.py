"""Orders & Storefront router (/api/v1/orders/*, /api/v1/stores/*)."""

from __future__ import annotations

from fastapi import APIRouter

from app.schemas.orders import (
    OrderCheckoutRequest,
    OrderCheckoutResponse,
    OrderDeliverResponse,
    StoreInfoResponse,
)
from app.services.orders_repo import OrdersRepository

router = APIRouter(tags=["orders"])


@router.get("/stores/{shop_id}", response_model=StoreInfoResponse)
async def get_store_info(
    shop_id: str, customer_phone: str = "+919840200001"
) -> StoreInfoResponse:
    """Return store profile, featured stocked items, and customer Khata summary."""
    repo = OrdersRepository()
    return await repo.get_store_info(shop_id, customer_phone=customer_phone)


@router.post("/orders/checkout", response_model=OrderCheckoutResponse)
async def checkout_order(payload: OrderCheckoutRequest) -> OrderCheckoutResponse:
    """Create order via 0%-MDR UPI Intent deep link or ACID Store Khata."""
    repo = OrdersRepository()
    return await repo.checkout(payload)


@router.post("/orders/{order_id}/deliver", response_model=OrderDeliverResponse)
async def deliver_order(order_id: str) -> OrderDeliverResponse:
    """Mark order delivered and fire exactly 1 WhatsApp Utility receipt."""
    repo = OrdersRepository()
    return await repo.deliver_order(order_id)
