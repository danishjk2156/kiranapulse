"""Kirana Mesh router (/api/v1/mesh/*)."""

from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.schemas.mesh import (
    MerchantDashboardResponse,
    MeshAcceptResponse,
    MeshFindRelaysRequest,
    MeshFindRelaysResponse,
    MeshSettlementsResponse,
)
from app.services.mesh_engine import MeshEngine
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/mesh", tags=["mesh"])


@router.post("/find-relays", response_model=MeshFindRelaysResponse)
async def find_relays(payload: MeshFindRelaysRequest) -> MeshFindRelaysResponse:
    """Find partner shops within 1 km, rank by clear_slow_stock DESC, distance ASC."""
    engine = MeshEngine()
    return await engine.find_relays(payload)


@router.post("/relays/{relay_id}/accept", response_model=MeshAcceptResponse)
async def accept_relay(relay_id: str) -> MeshAcceptResponse:
    """Accept a Mesh relay, decrement supplying stock, and broadcast WebSocket events."""
    engine = MeshEngine()
    return await engine.accept_relay(relay_id)


@router.get("/settlements/{shop_id}", response_model=MeshSettlementsResponse)
async def get_weekly_settlements(
    shop_id: str, settlement_week: str | None = None
) -> MeshSettlementsResponse:
    """Compute Sunday auto-netted balances across all partner pairs with 1-tap UPI links."""
    engine = MeshEngine()
    return await engine.get_weekly_settlements(shop_id, settlement_week=settlement_week)


@router.get("/dashboard/{shop_id}", response_model=MerchantDashboardResponse)
async def get_merchant_dashboard(
    shop_id: str, settlement_week: str | None = None
) -> MerchantDashboardResponse:
    """Return live orders, outgoing relays, blind supplier requests, Trust Score, and settlements."""
    engine = MeshEngine()
    return await engine.get_merchant_dashboard(shop_id, settlement_week=settlement_week)


@router.websocket("/ws/{shop_id}")
async def mesh_websocket(websocket: WebSocket, shop_id: str) -> None:
    """WebSocket endpoint for live order & relay chimes."""
    await ws_manager.connect(shop_id, websocket)
    await websocket.send_json({"event": "CONNECTED", "shop_id": shop_id})
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "PONG", "shop_id": shop_id})
    except WebSocketDisconnect:
        ws_manager.disconnect(shop_id, websocket)
