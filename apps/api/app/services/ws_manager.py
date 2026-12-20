"""In-memory WebSocket connection manager with optional Upstash Redis publish."""

from __future__ import annotations

import json
import logging
from collections import defaultdict
from typing import Any

import httpx
from fastapi import WebSocket

from app.config import settings

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Manages active WebSocket connections per shop_id for live order & relay chimes."""

    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, shop_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[shop_id].add(websocket)

    def disconnect(self, shop_id: str, websocket: WebSocket) -> None:
        conns = self._connections.get(shop_id)
        if conns:
            conns.discard(websocket)
            if not conns:
                self._connections.pop(shop_id, None)

    def active_count(self, shop_id: str) -> int:
        return len(self._connections.get(shop_id, set()))

    async def broadcast_to_shop(self, shop_id: str, payload: dict[str, Any]) -> None:
        """Broadcast JSON payload to all active WebSocket clients for shop_id."""
        stale: list[WebSocket] = []
        for ws in list(self._connections.get(shop_id, set())):
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(shop_id, ws)

        await self._publish_upstash(shop_id, payload)

    async def _publish_upstash(self, shop_id: str, payload: dict[str, Any]) -> None:
        url = settings.upstash_redis_rest_url.strip().rstrip("/")
        token = settings.upstash_redis_rest_token.strip()
        if not url or not token:
            return
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                await client.post(
                    f"{url}/publish/mesh:{shop_id}",
                    headers={"Authorization": f"Bearer {token}"},
                    content=json.dumps(payload),
                )
        except Exception as exc:  # pragma: no cover - best-effort Redis fanout
            logger.debug("Upstash Redis publish skipped/failed for %s: %s", shop_id, exc)


ws_manager = ConnectionManager()
