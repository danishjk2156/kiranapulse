"""Kirana Mesh 1 km relay engine, 80/20 margin split, Sunday auto-netting, and dashboard."""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

from app.config import settings
from app.routers.ingest import APIError
from app.schemas.ingest import to_money
from app.schemas.mesh import (
    DashboardOrderSummary,
    DashboardOutgoingRelay,
    MerchantDashboardResponse,
    MeshAcceptResponse,
    MeshFindRelaysRequest,
    MeshFindRelaysResponse,
    MeshRelayCandidate,
    MeshSettlementPair,
    MeshSettlementsResponse,
    SupplierRelayResponse,
)
from app.services.orders_repo import build_upi_deep_link, get_shared_local_bundle
from app.services.store_repo import MESH_RADIUS_METERS, haversine_meters
from app.services.ws_manager import ws_manager

MIN_RECIPROCITY_RATIO = Decimal("0.50")
SUPPLIER_MARGIN_SHARE = Decimal("0.80")
SELLER_MARGIN_SHARE = Decimal("0.20")


def current_settlement_week(ref_date: date | None = None) -> str:
    """Return the upcoming/current Sunday ISO date string (YYYY-MM-DD) for weekly netting."""
    d = ref_date or date.today()
    days_until_sunday = (6 - d.weekday()) % 7
    return (d + timedelta(days=days_until_sunday)).isoformat()


def compute_80_20_split(
    unit_mrp: Decimal,
    unit_wholesale_cost: Decimal,
    qty: Decimal,
) -> tuple[Decimal, Decimal, Decimal, Decimal, Decimal]:
    """Compute Decimal-only 80/20 Mesh relay payout split.

    Returns (total_mrp, total_wholesale, retail_margin, supplier_payout, seller_share).
    """
    total_mrp = to_money(unit_mrp * qty)
    total_wholesale = to_money(unit_wholesale_cost * qty)
    margin = to_money(max(Decimal("0.00"), total_mrp - total_wholesale))
    supplier_payout = to_money(total_wholesale + (margin * SUPPLIER_MARGIN_SHARE))
    seller_share = to_money(margin * SELLER_MARGIN_SHARE)
    return total_mrp, total_wholesale, margin, supplier_payout, seller_share


def trust_tier_for_score(score: int) -> str:
    if score >= 750:
        return "Tier-A"
    if score >= 600:
        return "Tier-B"
    return "Tier-C"


def _pickup_instruction(supplying_shop_name: str, sku_name: str, qty: Decimal) -> str:
    return f"Pick up {qty} x {sku_name} from {supplying_shop_name} (<= 1 km Mesh partner)."


class MeshEngine:
    """Handles 1 km Mesh relay discovery, acceptance, Sunday auto-netting, and dashboard."""

    def __init__(self, database_url: str | None = None) -> None:
        self.database_url = database_url if database_url is not None else settings.database_url

    def _bundle(self) -> dict[str, Any]:
        bundle = get_shared_local_bundle()
        bundle.setdefault("mesh_relays", [])
        return bundle

    async def find_relays(self, payload: MeshFindRelaysRequest) -> MeshFindRelaysResponse:
        week = payload.settlement_week or current_settlement_week()
        if self.database_url:
            relays, unfulfilled, selling_shop_id = await self._find_relays_postgres(payload, week)
        else:
            relays, unfulfilled, selling_shop_id = self._find_relays_local(payload, week)

        # Broadcast blind supplier request notifications (zero customer PII)
        for relay in relays:
            blind_payload = SupplierRelayResponse(
                relay_id=relay.relay_id,
                sku_id=relay.sku_id,
                sku_name=relay.sku_name,
                qty=relay.qty,
                supplier_payout=relay.supplier_payout,
                status=relay.status,
                created_at=relay.created_at,
            ).model_dump(mode="json")
            await ws_manager.broadcast_to_shop(
                relay.supplying_shop_id,
                {"event": "SUPPLIER_RELAY_REQUEST", "relay": blind_payload},
            )

        return MeshFindRelaysResponse(
            selling_shop_id=selling_shop_id,
            relays=relays,
            unfulfilled_sku_ids=unfulfilled,
        )

    def _find_relays_local(
        self, payload: MeshFindRelaysRequest, settlement_week: str
    ) -> tuple[list[MeshRelayCandidate], list[str], str]:
        bundle = self._bundle()
        selling_shop = next(
            (
                s
                for s in bundle["shops"]
                if s["id"] == payload.selling_shop_id or s["slug"] == payload.selling_shop_id
            ),
            None,
        )
        if not selling_shop:
            raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{payload.selling_shop_id}' not found")

        shops_by_id = {s["id"]: s for s in bundle["shops"]}
        skus_by_id = {k["id"]: k for k in bundle["master_skus"]}
        relays: list[MeshRelayCandidate] = []
        unfulfilled: list[str] = []

        for item in payload.missing_items:
            sku = skus_by_id.get(item.sku_id)
            if not sku:
                unfulfilled.append(item.sku_id)
                continue

            candidates: list[tuple[bool, float, dict[str, Any], dict[str, Any]]] = []
            for inv in bundle["shop_inventory"]:
                if inv["sku_id"] != item.sku_id:
                    continue
                if inv["shop_id"] == selling_shop["id"]:
                    continue
                if not inv.get("is_published", True):
                    continue
                if Decimal(str(inv["stock_qty"])) < item.qty:
                    continue
                partner = shops_by_id.get(inv["shop_id"])
                if not partner or not partner.get("is_active", True):
                    continue
                reciprocity = Decimal(str(partner.get("reciprocity_ratio", "1.0")))
                if reciprocity < MIN_RECIPROCITY_RATIO:
                    continue

                dist = haversine_meters(
                    float(selling_shop["lat"]),
                    float(selling_shop["lng"]),
                    float(partner["lat"]),
                    float(partner["lng"]),
                )
                if dist <= MESH_RADIUS_METERS:
                    clear_slow = bool(inv.get("clear_slow_stock", False))
                    candidates.append((not clear_slow, dist, partner, inv))

            if not candidates:
                unfulfilled.append(item.sku_id)
                continue

            # Rank by clear_slow_stock DESC, distance ASC
            candidates.sort(key=lambda c: (c[0], c[1]))
            _, best_dist, best_partner, best_inv = candidates[0]

            unit_mrp = to_money(sku["mrp"])
            unit_wholesale = to_money(
                best_inv.get("wholesale_cost") or sku.get("wholesale_est") or Decimal("0.00")
            )
            total_mrp, total_wholesale, margin, supplier_payout, seller_share = compute_80_20_split(
                unit_mrp=unit_mrp,
                unit_wholesale_cost=unit_wholesale,
                qty=item.qty,
            )

            relay_id = str(uuid.uuid4())
            created_at = datetime.now(UTC).isoformat()
            record = {
                "id": relay_id,
                "order_item_id": payload.order_item_id,
                "selling_shop_id": selling_shop["id"],
                "supplying_shop_id": best_partner["id"],
                "sku_id": sku["id"],
                "sku_name": sku["canonical_name"],
                "qty": f"{item.qty:.2f}",
                "mrp": f"{total_mrp:.2f}",
                "wholesale_cost": f"{total_wholesale:.2f}",
                "retail_margin": f"{margin:.2f}",
                "supplier_payout": f"{supplier_payout:.2f}",
                "seller_share": f"{seller_share:.2f}",
                "status": "REQUESTED",
                "settlement_week": settlement_week,
                "created_at": created_at,
            }
            bundle["mesh_relays"].append(record)

            relays.append(
                MeshRelayCandidate(
                    relay_id=relay_id,
                    sku_id=sku["id"],
                    sku_name=sku["canonical_name"],
                    qty=item.qty,
                    selling_shop_id=selling_shop["id"],
                    supplying_shop_id=best_partner["id"],
                    supplying_shop_name=best_partner["name"],
                    distance_meters=round(best_dist),
                    clear_slow_stock=bool(best_inv.get("clear_slow_stock", False)),
                    mrp=total_mrp,
                    wholesale_cost=total_wholesale,
                    retail_margin=margin,
                    supplier_payout=supplier_payout,
                    seller_share=seller_share,
                    status="REQUESTED",
                    settlement_week=settlement_week,
                    created_at=created_at,
                )
            )

        return relays, unfulfilled, selling_shop["id"]

    async def _find_relays_postgres(
        self, payload: MeshFindRelaysRequest, settlement_week: str
    ) -> tuple[list[MeshRelayCandidate], list[str], str]:
        import asyncpg

        conn = await asyncpg.connect(self.database_url)
        try:
            async with conn.transaction():
                selling_shop = await conn.fetchrow(
                    "SELECT * FROM shops WHERE id::text = $1 OR slug = $1 LIMIT 1",
                    payload.selling_shop_id,
                )
                if not selling_shop:
                    raise APIError(
                        404, "SHOP_NOT_FOUND", f"Shop '{payload.selling_shop_id}' not found"
                    )

                selling_id = str(selling_shop["id"])
                relays: list[MeshRelayCandidate] = []
                unfulfilled: list[str] = []

                for item in payload.missing_items:
                    sku = await conn.fetchrow(
                        "SELECT * FROM master_skus WHERE id::text = $1 LIMIT 1",
                        item.sku_id,
                    )
                    if not sku:
                        unfulfilled.append(item.sku_id)
                        continue

                    rows = await conn.fetch(
                        """
                        SELECT s.id AS partner_id, s.name AS partner_name, s.lat, s.lng,
                               s.reciprocity_ratio, si.stock_qty, si.wholesale_cost, si.clear_slow_stock
                        FROM shop_inventory si
                        JOIN shops s ON s.id = si.shop_id
                        WHERE si.sku_id = $1::uuid
                          AND si.shop_id <> $2::uuid
                          AND si.is_published = true
                          AND si.stock_qty >= $3::numeric
                          AND s.is_active = true
                          AND s.reciprocity_ratio >= 0.50
                        """,
                        item.sku_id,
                        selling_id,
                        item.qty,
                    )

                    candidates: list[tuple[bool, float, Any]] = []
                    for row in rows:
                        dist = haversine_meters(
                            float(selling_shop["lat"]),
                            float(selling_shop["lng"]),
                            float(row["lat"]),
                            float(row["lng"]),
                        )
                        if dist <= MESH_RADIUS_METERS:
                            candidates.append((not bool(row["clear_slow_stock"]), dist, row))

                    if not candidates:
                        unfulfilled.append(item.sku_id)
                        continue

                    candidates.sort(key=lambda c: (c[0], c[1]))
                    _, best_dist, best = candidates[0]

                    unit_mrp = to_money(sku["mrp"])
                    unit_wholesale = to_money(
                        best["wholesale_cost"] or sku["wholesale_est"] or Decimal("0.00")
                    )
                    total_mrp, total_wholesale, margin, supplier_payout, seller_share = (
                        compute_80_20_split(unit_mrp, unit_wholesale, item.qty)
                    )

                    created_at = datetime.now(UTC).isoformat()
                    inserted = await conn.fetchrow(
                        """
                        INSERT INTO mesh_relays (
                            order_item_id, selling_shop_id, supplying_shop_id, sku_id,
                            qty, wholesale_cost, retail_margin, supplier_payout, seller_share,
                            status, settlement_week
                        )
                        VALUES (
                            $1::uuid, $2::uuid, $3::uuid, $4::uuid,
                            $5::numeric, $6::numeric, $7::numeric, $8::numeric, $9::numeric,
                            'REQUESTED', $10::date
                        )
                        RETURNING id
                        """,
                        payload.order_item_id,
                        selling_id,
                        str(best["partner_id"]),
                        str(sku["id"]),
                        item.qty,
                        total_wholesale,
                        margin,
                        supplier_payout,
                        seller_share,
                        date.fromisoformat(settlement_week),
                    )

                    relays.append(
                        MeshRelayCandidate(
                            relay_id=str(inserted["id"]),
                            sku_id=str(sku["id"]),
                            sku_name=sku["canonical_name"],
                            qty=item.qty,
                            selling_shop_id=selling_id,
                            supplying_shop_id=str(best["partner_id"]),
                            supplying_shop_name=best["partner_name"],
                            distance_meters=round(best_dist),
                            clear_slow_stock=bool(best["clear_slow_stock"]),
                            mrp=total_mrp,
                            wholesale_cost=total_wholesale,
                            retail_margin=margin,
                            supplier_payout=supplier_payout,
                            seller_share=seller_share,
                            status="REQUESTED",
                            settlement_week=settlement_week,
                            created_at=created_at,
                        )
                    )

                return relays, unfulfilled, selling_id
        finally:
            await conn.close()

    async def accept_relay(self, relay_id: str) -> MeshAcceptResponse:
        if self.database_url:
            resp, blind_notif = await self._accept_relay_postgres(relay_id)
        else:
            resp, blind_notif = self._accept_relay_local(relay_id)

        # Broadcast to selling shop (includes pickup instruction)
        await ws_manager.broadcast_to_shop(
            resp.selling_shop_id,
            {
                "event": "RELAY_ACCEPTED",
                "relay_id": resp.relay_id,
                "sku_id": resp.sku_id,
                "sku_name": resp.sku_name,
                "qty": str(resp.qty),
                "supplying_shop_id": resp.supplying_shop_id,
                "supplying_shop_name": resp.supplying_shop_name,
                "seller_share": str(resp.seller_share),
                "pickup_instruction": resp.pickup_instruction,
            },
        )
        # Broadcast to supplying shop (Blind Customer Privacy: ZERO buyer PII)
        await ws_manager.broadcast_to_shop(
            resp.supplying_shop_id,
            {
                "event": "RELAY_ACCEPTED",
                "relay": blind_notif.model_dump(mode="json"),
            },
        )
        return resp

    def _accept_relay_local(
        self, relay_id: str
    ) -> tuple[MeshAcceptResponse, SupplierRelayResponse]:
        bundle = self._bundle()
        relay = next((r for r in bundle["mesh_relays"] if r["id"] == relay_id), None)
        if not relay:
            raise APIError(404, "RELAY_NOT_FOUND", f"Relay '{relay_id}' not found")
        if relay["status"] != "REQUESTED":
            raise APIError(
                400,
                "RELAY_ALREADY_PROCESSED",
                f"Relay '{relay_id}' is already {relay['status']}",
            )

        qty = to_money(relay["qty"])
        inv = next(
            (
                i
                for i in bundle["shop_inventory"]
                if i["shop_id"] == relay["supplying_shop_id"] and i["sku_id"] == relay["sku_id"]
            ),
            None,
        )
        if not inv or to_money(inv["stock_qty"]) < qty:
            raise APIError(
                409,
                "INSUFFICIENT_STOCK",
                "Supplying shop no longer has sufficient stock for this relay",
            )

        remaining_stock = to_money(to_money(inv["stock_qty"]) - qty)
        inv["stock_qty"] = f"{remaining_stock:.2f}"
        relay["status"] = "ACCEPTED"

        shops_by_id = {s["id"]: s for s in bundle["shops"]}
        supplying_shop = shops_by_id[relay["supplying_shop_id"]]
        selling_shop = shops_by_id[relay["selling_shop_id"]]

        # Update reciprocity ratios (Decimal-safe)
        sup_ratio = Decimal(str(supplying_shop.get("reciprocity_ratio", "1.0000")))
        sell_ratio = Decimal(str(selling_shop.get("reciprocity_ratio", "1.0000")))
        supplying_shop["reciprocity_ratio"] = f"{(sup_ratio + Decimal('0.0200')):.4f}"
        selling_shop["reciprocity_ratio"] = f"{max(Decimal('0.0000'), sell_ratio - Decimal('0.0100')):.4f}"

        pickup_msg = _pickup_instruction(supplying_shop["name"], relay["sku_name"], qty)
        resp = MeshAcceptResponse(
            relay_id=relay["id"],
            status="ACCEPTED",
            selling_shop_id=relay["selling_shop_id"],
            supplying_shop_id=relay["supplying_shop_id"],
            supplying_shop_name=supplying_shop["name"],
            sku_id=relay["sku_id"],
            sku_name=relay["sku_name"],
            qty=qty,
            supplier_payout=to_money(relay["supplier_payout"]),
            seller_share=to_money(relay["seller_share"]),
            remaining_supplying_stock=remaining_stock,
            pickup_instruction=pickup_msg,
        )
        blind = SupplierRelayResponse(
            relay_id=relay["id"],
            sku_id=relay["sku_id"],
            sku_name=relay["sku_name"],
            qty=qty,
            supplier_payout=to_money(relay["supplier_payout"]),
            status="ACCEPTED",
            created_at=relay["created_at"],
        )
        return resp, blind

    async def _accept_relay_postgres(
        self, relay_id: str
    ) -> tuple[MeshAcceptResponse, SupplierRelayResponse]:
        import asyncpg

        conn = await asyncpg.connect(self.database_url)
        try:
            async with conn.transaction():
                relay = await conn.fetchrow(
                    "SELECT * FROM mesh_relays WHERE id::text = $1 FOR UPDATE",
                    relay_id,
                )
                if not relay:
                    raise APIError(404, "RELAY_NOT_FOUND", f"Relay '{relay_id}' not found")
                if relay["status"] != "REQUESTED":
                    raise APIError(
                        400,
                        "RELAY_ALREADY_PROCESSED",
                        f"Relay '{relay_id}' is already {relay['status']}",
                    )

                inv = await conn.fetchrow(
                    """
                    SELECT * FROM shop_inventory
                    WHERE shop_id = $1::uuid AND sku_id = $2::uuid
                    FOR UPDATE
                    """,
                    str(relay["supplying_shop_id"]),
                    str(relay["sku_id"]),
                )
                qty = to_money(relay["qty"])
                if not inv or to_money(inv["stock_qty"]) < qty:
                    raise APIError(
                        409,
                        "INSUFFICIENT_STOCK",
                        "Supplying shop no longer has sufficient stock for this relay",
                    )

                remaining_stock = to_money(to_money(inv["stock_qty"]) - qty)
                await conn.execute(
                    """
                    UPDATE shop_inventory
                    SET stock_qty = $1::numeric, updated_at = now()
                    WHERE id = $2::uuid
                    """,
                    remaining_stock,
                    inv["id"],
                )
                await conn.execute(
                    "UPDATE mesh_relays SET status = 'ACCEPTED' WHERE id = $1::uuid",
                    relay["id"],
                )
                await conn.execute(
                    "UPDATE shops SET reciprocity_ratio = reciprocity_ratio + 0.02 WHERE id = $1::uuid",
                    relay["supplying_shop_id"],
                )
                await conn.execute(
                    "UPDATE shops SET reciprocity_ratio = GREATEST(0, reciprocity_ratio - 0.01) WHERE id = $1::uuid",
                    relay["selling_shop_id"],
                )

                sup_shop = await conn.fetchrow(
                    "SELECT name FROM shops WHERE id = $1::uuid",
                    relay["supplying_shop_id"],
                )
                sku = await conn.fetchrow(
                    "SELECT canonical_name FROM master_skus WHERE id = $1::uuid",
                    relay["sku_id"],
                )
                sup_name = sup_shop["name"] if sup_shop else "Partner Shop"
                sku_name = sku["canonical_name"] if sku else str(relay["sku_id"])
                pickup_msg = _pickup_instruction(sup_name, sku_name, qty)
                created_at = datetime.now(UTC).isoformat()

                resp = MeshAcceptResponse(
                    relay_id=str(relay["id"]),
                    status="ACCEPTED",
                    selling_shop_id=str(relay["selling_shop_id"]),
                    supplying_shop_id=str(relay["supplying_shop_id"]),
                    supplying_shop_name=sup_name,
                    sku_id=str(relay["sku_id"]),
                    sku_name=sku_name,
                    qty=qty,
                    supplier_payout=to_money(relay["supplier_payout"]),
                    seller_share=to_money(relay["seller_share"]),
                    remaining_supplying_stock=remaining_stock,
                    pickup_instruction=pickup_msg,
                )
                blind = SupplierRelayResponse(
                    relay_id=str(relay["id"]),
                    sku_id=str(relay["sku_id"]),
                    sku_name=sku_name,
                    qty=qty,
                    supplier_payout=to_money(relay["supplier_payout"]),
                    status="ACCEPTED",
                    created_at=created_at,
                )
                return resp, blind
        finally:
            await conn.close()

    async def get_weekly_settlements(
        self, shop_id_or_slug: str, settlement_week: str | None = None
    ) -> MeshSettlementsResponse:
        week = settlement_week or current_settlement_week()
        if self.database_url:
            return await self._get_weekly_settlements_postgres(shop_id_or_slug, week)
        return self._get_weekly_settlements_local(shop_id_or_slug, week)

    def _get_weekly_settlements_local(
        self, shop_id_or_slug: str, week: str
    ) -> MeshSettlementsResponse:
        bundle = self._bundle()
        shop = next(
            (
                s
                for s in bundle["shops"]
                if s["id"] == shop_id_or_slug or s["slug"] == shop_id_or_slug
            ),
            None,
        )
        if not shop:
            raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{shop_id_or_slug}' not found")

        shops_by_id = {s["id"]: s for s in bundle["shops"]}
        owes: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
        owed: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))

        for relay in bundle["mesh_relays"]:
            if relay.get("settlement_week") != week:
                continue
            if relay.get("status") not in ("ACCEPTED", "PICKED_UP"):
                continue
            payout = to_money(relay["supplier_payout"])
            if relay["selling_shop_id"] == shop["id"]:
                owes[relay["supplying_shop_id"]] = to_money(
                    owes[relay["supplying_shop_id"]] + payout
                )
            elif relay["supplying_shop_id"] == shop["id"]:
                owed[relay["selling_shop_id"]] = to_money(owed[relay["selling_shop_id"]] + payout)

        return self._build_settlement_response(shop, shops_by_id, owes, owed, week)

    async def _get_weekly_settlements_postgres(
        self, shop_id_or_slug: str, week: str
    ) -> MeshSettlementsResponse:
        import asyncpg

        conn = await asyncpg.connect(self.database_url)
        try:
            shop_row = await conn.fetchrow(
                "SELECT * FROM shops WHERE id::text = $1 OR slug = $1 LIMIT 1",
                shop_id_or_slug,
            )
            if not shop_row:
                raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{shop_id_or_slug}' not found")

            shop = dict(shop_row)
            shop_id = str(shop["id"])
            all_shops = await conn.fetch("SELECT id, name, upi_vpa FROM shops")
            shops_by_id = {str(r["id"]): dict(r) for r in all_shops}

            relays = await conn.fetch(
                """
                SELECT selling_shop_id, supplying_shop_id, supplier_payout
                FROM mesh_relays
                WHERE settlement_week = $1::date
                  AND status IN ('ACCEPTED', 'PICKED_UP')
                  AND (selling_shop_id = $2::uuid OR supplying_shop_id = $2::uuid)
                """,
                date.fromisoformat(week),
                shop_id,
            )

            owes: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
            owed: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
            for r in relays:
                payout = to_money(r["supplier_payout"])
                sell_id = str(r["selling_shop_id"])
                sup_id = str(r["supplying_shop_id"])
                if sell_id == shop_id:
                    owes[sup_id] = to_money(owes[sup_id] + payout)
                elif sup_id == shop_id:
                    owed[sell_id] = to_money(owed[sell_id] + payout)

            return self._build_settlement_response(shop, shops_by_id, owes, owed, week)
        finally:
            await conn.close()

    def _build_settlement_response(
        self,
        shop: dict[str, Any],
        shops_by_id: dict[str, dict[str, Any]],
        owes: dict[str, Decimal],
        owed: dict[str, Decimal],
        week: str,
    ) -> MeshSettlementsResponse:
        partner_ids = sorted(set(owes.keys()) | set(owed.keys()))
        pairs: list[MeshSettlementPair] = []
        total_payable = Decimal("0.00")
        total_receivable = Decimal("0.00")

        for pid in partner_ids:
            partner = shops_by_id.get(pid)
            if not partner:
                continue
            shop_owes = to_money(owes.get(pid, Decimal("0.00")))
            partner_owes = to_money(owed.get(pid, Decimal("0.00")))
            net = to_money(shop_owes - partner_owes)
            abs_net = to_money(abs(net))

            if net > Decimal("0.00"):
                direction = "PAY"
                total_payable = to_money(total_payable + abs_net)
                upi_link = build_upi_deep_link(
                    upi_vpa=partner["upi_vpa"],
                    shop_name=partner["name"],
                    amount=abs_net,
                    note=f"KiranaMesh Net {week}",
                )
            elif net < Decimal("0.00"):
                direction = "RECEIVE"
                total_receivable = to_money(total_receivable + abs_net)
                upi_link = build_upi_deep_link(
                    upi_vpa=shop["upi_vpa"],
                    shop_name=shop["name"],
                    amount=abs_net,
                    note=f"KiranaMesh Net {week}",
                )
            else:
                direction = "SETTLED"
                upi_link = None

            pairs.append(
                MeshSettlementPair(
                    partner_shop_id=pid,
                    partner_shop_name=partner["name"],
                    partner_upi_vpa=partner["upi_vpa"],
                    shop_owes_partner=shop_owes,
                    partner_owes_shop=partner_owes,
                    net_amount=abs_net,
                    direction=direction,  # type: ignore[arg-type]
                    upi_deep_link=upi_link,
                )
            )

        return MeshSettlementsResponse(
            shop_id=str(shop["id"]),
            shop_name=shop["name"],
            settlement_week=week,
            total_net_payable=total_payable,
            total_net_receivable=total_receivable,
            pairs=pairs,
        )

    async def get_merchant_dashboard(
        self, shop_id_or_slug: str, settlement_week: str | None = None
    ) -> MerchantDashboardResponse:
        week = settlement_week or current_settlement_week()
        if self.database_url:
            return await self._get_merchant_dashboard_postgres(shop_id_or_slug, week)
        return self._get_merchant_dashboard_local(shop_id_or_slug, week)

    def _get_merchant_dashboard_local(
        self, shop_id_or_slug: str, week: str
    ) -> MerchantDashboardResponse:
        bundle = self._bundle()
        shop = next(
            (
                s
                for s in bundle["shops"]
                if s["id"] == shop_id_or_slug or s["slug"] == shop_id_or_slug
            ),
            None,
        )
        if not shop:
            raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{shop_id_or_slug}' not found")

        shops_by_id = {s["id"]: s for s in bundle["shops"]}
        incoming_orders = [
            DashboardOrderSummary(
                order_id=o["id"],
                total_amount=to_money(o["total_amount"]),
                payment_mode=o["payment_mode"],
                status=o["status"],
                whatsapp_receipt_sent=bool(o.get("whatsapp_receipt_sent", False)),
            )
            for o in bundle.get("orders", [])
            if o["selling_shop_id"] == shop["id"]
        ]

        outgoing_relays: list[DashboardOutgoingRelay] = []
        incoming_supplier_requests: list[SupplierRelayResponse] = []

        for r in bundle.get("mesh_relays", []):
            qty = to_money(r["qty"])
            if r["selling_shop_id"] == shop["id"]:
                sup = shops_by_id.get(r["supplying_shop_id"])
                sup_name = sup["name"] if sup else "Partner Shop"
                outgoing_relays.append(
                    DashboardOutgoingRelay(
                        relay_id=r["id"],
                        sku_id=r["sku_id"],
                        sku_name=r["sku_name"],
                        qty=qty,
                        supplying_shop_id=r["supplying_shop_id"],
                        supplying_shop_name=sup_name,
                        seller_share=to_money(r["seller_share"]),
                        supplier_payout=to_money(r["supplier_payout"]),
                        status=r["status"],
                        pickup_instruction=_pickup_instruction(sup_name, r["sku_name"], qty),
                        created_at=r["created_at"],
                    )
                )
            elif r["supplying_shop_id"] == shop["id"]:
                # Blind Customer Privacy: strictly {relay_id, sku_id, sku_name, qty, supplier_payout, status, created_at}
                incoming_supplier_requests.append(
                    SupplierRelayResponse(
                        relay_id=r["id"],
                        sku_id=r["sku_id"],
                        sku_name=r["sku_name"],
                        qty=qty,
                        supplier_payout=to_money(r["supplier_payout"]),
                        status=r["status"],
                        created_at=r["created_at"],
                    )
                )

        score = max(300, min(900, int(shop["trust_score"])))
        settlements = self._get_weekly_settlements_local(shop["id"], week)

        return MerchantDashboardResponse(
            shop_id=shop["id"],
            shop_name=shop["name"],
            trust_score=score,
            trust_tier=trust_tier_for_score(score),  # type: ignore[arg-type]
            incoming_orders=incoming_orders,
            outgoing_relays=outgoing_relays,
            incoming_supplier_requests=incoming_supplier_requests,
            weekly_settlements=settlements,
        )

    async def _get_merchant_dashboard_postgres(
        self, shop_id_or_slug: str, week: str
    ) -> MerchantDashboardResponse:
        import asyncpg

        conn = await asyncpg.connect(self.database_url)
        try:
            shop_row = await conn.fetchrow(
                "SELECT * FROM shops WHERE id::text = $1 OR slug = $1 LIMIT 1",
                shop_id_or_slug,
            )
            if not shop_row:
                raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{shop_id_or_slug}' not found")

            shop_id = str(shop_row["id"])
            order_rows = await conn.fetch(
                """
                SELECT id, total_amount, payment_mode, status, whatsapp_receipt_sent
                FROM orders
                WHERE selling_shop_id = $1::uuid
                ORDER BY created_at DESC
                LIMIT 50
                """,
                shop_id,
            )
            incoming_orders = [
                DashboardOrderSummary(
                    order_id=str(o["id"]),
                    total_amount=to_money(o["total_amount"]),
                    payment_mode=o["payment_mode"],
                    status=o["status"],
                    whatsapp_receipt_sent=bool(o["whatsapp_receipt_sent"]),
                )
                for o in order_rows
            ]

            outgoing_rows = await conn.fetch(
                """
                SELECT mr.id, mr.sku_id, mk.canonical_name AS sku_name, mr.qty,
                       mr.supplying_shop_id, s.name AS supplying_shop_name,
                       mr.seller_share, mr.supplier_payout, mr.status
                FROM mesh_relays mr
                JOIN master_skus mk ON mk.id = mr.sku_id
                JOIN shops s ON s.id = mr.supplying_shop_id
                WHERE mr.selling_shop_id = $1::uuid
                ORDER BY mr.id DESC
                LIMIT 50
                """,
                shop_id,
            )
            now_iso = datetime.now(UTC).isoformat()
            outgoing_relays = [
                DashboardOutgoingRelay(
                    relay_id=str(r["id"]),
                    sku_id=str(r["sku_id"]),
                    sku_name=r["sku_name"],
                    qty=to_money(r["qty"]),
                    supplying_shop_id=str(r["supplying_shop_id"]),
                    supplying_shop_name=r["supplying_shop_name"],
                    seller_share=to_money(r["seller_share"]),
                    supplier_payout=to_money(r["supplier_payout"]),
                    status=r["status"],
                    pickup_instruction=_pickup_instruction(
                        r["supplying_shop_name"], r["sku_name"], to_money(r["qty"])
                    ),
                    created_at=now_iso,
                )
                for r in outgoing_rows
            ]

            # Blind Customer Privacy: query selects ONLY non-PII columns
            supplier_rows = await conn.fetch(
                """
                SELECT mr.id, mr.sku_id, mk.canonical_name AS sku_name,
                       mr.qty, mr.supplier_payout, mr.status
                FROM mesh_relays mr
                JOIN master_skus mk ON mk.id = mr.sku_id
                WHERE mr.supplying_shop_id = $1::uuid
                ORDER BY mr.id DESC
                LIMIT 50
                """,
                shop_id,
            )
            incoming_supplier_requests = [
                SupplierRelayResponse(
                    relay_id=str(r["id"]),
                    sku_id=str(r["sku_id"]),
                    sku_name=r["sku_name"],
                    qty=to_money(r["qty"]),
                    supplier_payout=to_money(r["supplier_payout"]),
                    status=r["status"],
                    created_at=now_iso,
                )
                for r in supplier_rows
            ]

            score = max(300, min(900, int(shop_row["trust_score"])))
            settlements = await self._get_weekly_settlements_postgres(shop_id, week)

            return MerchantDashboardResponse(
                shop_id=shop_id,
                shop_name=shop_row["name"],
                trust_score=score,
                trust_tier=trust_tier_for_score(score),  # type: ignore[arg-type]
                incoming_orders=incoming_orders,
                outgoing_relays=outgoing_relays,
                incoming_supplier_requests=incoming_supplier_requests,
                weekly_settlements=settlements,
            )
        finally:
            await conn.close()
