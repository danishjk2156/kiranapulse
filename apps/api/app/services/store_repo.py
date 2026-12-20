"""Repository for shop, inventory, and 1 km Mesh availability lookups."""

from __future__ import annotations

import math
from decimal import Decimal
from typing import Any

from app.config import settings
from app.schemas.ingest import MerchantConfirmItem, SmartSwapOption, to_money

MESH_RADIUS_METERS = 1000.0


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


class StoreRepository:
    """Provides shop & inventory reads/writes with Postgres + local JSON demo fallback."""

    def __init__(self, database_url: str | None = None) -> None:
        self.database_url = database_url if database_url is not None else settings.database_url

    def _bundle(self) -> dict[str, Any]:
        from app.services.orders_repo import get_shared_local_bundle

        return get_shared_local_bundle()

    async def get_shop(self, shop_id_or_slug: str) -> dict[str, Any] | None:
        if self.database_url:
            import asyncpg

            conn = await asyncpg.connect(self.database_url)
            try:
                row = await conn.fetchrow(
                    "SELECT * FROM shops WHERE id::text = $1 OR slug = $1 LIMIT 1",
                    shop_id_or_slug,
                )
                return dict(row) if row else None
            finally:
                await conn.close()

        for shop in self._bundle()["shops"]:
            if shop["id"] == shop_id_or_slug or shop["slug"] == shop_id_or_slug:
                return shop
        return None

    async def upsert_merchant_inventory(
        self,
        shop_id: str,
        items: list[MerchantConfirmItem],
    ) -> list[str]:
        if self.database_url:
            import asyncpg

            conn = await asyncpg.connect(self.database_url)
            try:
                async with conn.transaction():
                    for item in items:
                        wholesale = (
                            item.wholesale_cost
                            if item.wholesale_cost is not None
                            else to_money(item.selling_price * Decimal("0.88"))
                        )
                        await conn.execute(
                            """
                            INSERT INTO shop_inventory (
                                shop_id, sku_id, stock_qty, selling_price, wholesale_cost, clear_slow_stock, is_published, updated_at
                            )
                            VALUES ($1::uuid, $2::uuid, $3::numeric, $4::numeric, $5::numeric, $6, true, now())
                            ON CONFLICT (shop_id, sku_id) DO UPDATE SET
                                stock_qty = EXCLUDED.stock_qty,
                                selling_price = EXCLUDED.selling_price,
                                wholesale_cost = EXCLUDED.wholesale_cost,
                                clear_slow_stock = EXCLUDED.clear_slow_stock,
                                is_published = true,
                                updated_at = now()
                            """,
                            shop_id,
                            item.sku_id,
                            item.stock_qty,
                            item.selling_price,
                            wholesale,
                            item.clear_slow_stock,
                        )
                return [item.sku_id for item in items]
            finally:
                await conn.close()

        # Local JSON/in-memory update for offline/test mode
        inv_list = self._bundle()["shop_inventory"]
        by_key = {(i["shop_id"], i["sku_id"]): i for i in inv_list}
        updated: list[str] = []
        for item in items:
            wholesale = (
                item.wholesale_cost
                if item.wholesale_cost is not None
                else to_money(item.selling_price * Decimal("0.88"))
            )
            key = (shop_id, item.sku_id)
            if key in by_key:
                row = by_key[key]
                row["stock_qty"] = f"{item.stock_qty:.2f}"
                row["selling_price"] = f"{item.selling_price:.2f}"
                row["wholesale_cost"] = f"{wholesale:.2f}"
                row["clear_slow_stock"] = item.clear_slow_stock
                row["is_published"] = True
            else:
                inv_list.append(
                    {
                        "id": f"local-{shop_id}-{item.sku_id}",
                        "shop_id": shop_id,
                        "sku_id": item.sku_id,
                        "stock_qty": f"{item.stock_qty:.2f}",
                        "selling_price": f"{item.selling_price:.2f}",
                        "wholesale_cost": f"{wholesale:.2f}",
                        "clear_slow_stock": item.clear_slow_stock,
                        "is_published": True,
                    }
                )
            updated.append(item.sku_id)
        return updated

    async def check_item_availability(
        self,
        shop: dict[str, Any],
        sku_id: str,
        category: str,
        requested_qty: Decimal,
    ) -> tuple[str, Decimal, int | None, list[SmartSwapOption]]:
        """Return (availability, unit_price, mesh_distance_m, smart_swaps)."""
        shop_id = str(shop["id"])
        bundle = self._bundle()

        # Local lookup (also used when DATABASE_URL is not configured)
        if not self.database_url:
            inv_by_shop_sku = {
                (i["shop_id"], i["sku_id"]): i for i in bundle["shop_inventory"]
            }
            skus_by_id = {k["id"]: k for k in bundle["master_skus"]}

            own_inv = inv_by_shop_sku.get((shop_id, sku_id))
            if own_inv and Decimal(own_inv["stock_qty"]) >= requested_qty:
                return "IN_STOCK", to_money(own_inv["selling_price"]), None, []

            # Check 1 km Mesh partners (clear_slow_stock DESC, distance ASC)
            candidates: list[tuple[bool, float, dict[str, Any]]] = []
            for partner in bundle["shops"]:
                if partner["id"] == shop_id or not partner.get("is_active", True):
                    continue
                dist = haversine_meters(shop["lat"], shop["lng"], partner["lat"], partner["lng"])
                if dist > MESH_RADIUS_METERS:
                    continue
                p_inv = inv_by_shop_sku.get((partner["id"], sku_id))
                if p_inv and Decimal(p_inv["stock_qty"]) >= requested_qty:
                    candidates.append((bool(p_inv.get("clear_slow_stock", False)), dist, p_inv))

            # Smart swaps in same category stocked at selling shop
            swaps: list[SmartSwapOption] = []
            for (s_id, k_id), inv in inv_by_shop_sku.items():
                if s_id != shop_id or k_id == sku_id:
                    continue
                if Decimal(inv["stock_qty"]) < requested_qty:
                    continue
                sku_meta = skus_by_id.get(k_id)
                if sku_meta and sku_meta["category"] == category:
                    swaps.append(
                        SmartSwapOption(
                            sku_id=k_id,
                            canonical_name=sku_meta["canonical_name"],
                            unit_size=sku_meta["unit_size"],
                            selling_price=to_money(inv["selling_price"]),
                        )
                    )
                if len(swaps) >= 3:
                    break

            if candidates:
                candidates.sort(key=lambda c: (not c[0], c[1]))
                _, best_dist, best_inv = candidates[0]
                return "MESH_RELAY", to_money(best_inv["selling_price"]), round(best_dist), swaps

            sku_meta = skus_by_id.get(sku_id)
            fallback_price = to_money(sku_meta["mrp"]) if sku_meta else Decimal("0.00")
            return "OUT_OF_STOCK", fallback_price, None, swaps

        # Postgres lookup
        import asyncpg

        conn = await asyncpg.connect(self.database_url)
        try:
            own_row = await conn.fetchrow(
                """
                SELECT selling_price, stock_qty
                FROM shop_inventory
                WHERE shop_id = $1::uuid AND sku_id = $2::uuid AND is_published = true
                """,
                shop_id,
                sku_id,
            )
            if own_row and Decimal(own_row["stock_qty"]) >= requested_qty:
                return "IN_STOCK", to_money(own_row["selling_price"]), None, []

            partner_rows = await conn.fetch(
                """
                SELECT s.lat, s.lng, si.selling_price, si.clear_slow_stock
                FROM shop_inventory si
                JOIN shops s ON s.id = si.shop_id
                WHERE si.sku_id = $1::uuid
                  AND si.shop_id <> $2::uuid
                  AND si.is_published = true
                  AND si.stock_qty >= $3::numeric
                  AND s.is_active = true
                """,
                sku_id,
                shop_id,
                requested_qty,
            )
            candidates = []
            for row in partner_rows:
                dist = haversine_meters(shop["lat"], shop["lng"], row["lat"], row["lng"])
                if dist <= MESH_RADIUS_METERS:
                    candidates.append((bool(row["clear_slow_stock"]), dist, row))

            swap_rows = await conn.fetch(
                """
                SELECT m.id AS sku_id, m.canonical_name, m.unit_size, si.selling_price
                FROM shop_inventory si
                JOIN master_skus m ON m.id = si.sku_id
                WHERE si.shop_id = $1::uuid
                  AND si.sku_id <> $2::uuid
                  AND si.is_published = true
                  AND si.stock_qty >= $3::numeric
                  AND m.category = $4
                LIMIT 3
                """,
                shop_id,
                sku_id,
                requested_qty,
                category,
            )
            swaps = [
                SmartSwapOption(
                    sku_id=str(r["sku_id"]),
                    canonical_name=r["canonical_name"],
                    unit_size=r["unit_size"],
                    selling_price=to_money(r["selling_price"]),
                )
                for r in swap_rows
            ]

            if candidates:
                candidates.sort(key=lambda c: (not c[0], c[1]))
                _, best_dist, best_row = candidates[0]
                return "MESH_RELAY", to_money(best_row["selling_price"]), round(best_dist), swaps

            return "OUT_OF_STOCK", Decimal("0.00"), None, swaps
        finally:
            await conn.close()
