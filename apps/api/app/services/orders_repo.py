"""ACID Orders & Khata repository (Postgres + local JSON/in-memory fallback)."""

from __future__ import annotations

import json
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any
from urllib.parse import quote

from app.config import settings
from app.routers.ingest import APIError
from app.schemas.ingest import to_money
from app.schemas.orders import (
    KhataRepayResponse,
    OrderCheckoutRequest,
    OrderCheckoutResponse,
    OrderDeliverResponse,
    StoreCatalogItem,
    StoreInfoResponse,
)
from app.services.trust_score import calculate_trust_score
from app.services.whatsapp import send_utility_delivery_receipt

SEED_JSON_PATH = Path(__file__).resolve().parent.parent / "data" / "chennai_cluster_seed.json"

_SHARED_LOCAL_BUNDLE: dict[str, Any] | None = None


def get_shared_local_bundle() -> dict[str, Any]:
    global _SHARED_LOCAL_BUNDLE
    if _SHARED_LOCAL_BUNDLE is None:
        if SEED_JSON_PATH.exists():
            data = json.loads(SEED_JSON_PATH.read_text(encoding="utf-8"))
        else:
            data = {
                "shops": [],
                "master_skus": [],
                "shop_inventory": [],
                "customers": [],
                "khata_accounts": [],
            }
        data.setdefault("orders", [])
        data.setdefault("khata_ledger", [])
        _SHARED_LOCAL_BUNDLE = data
    return _SHARED_LOCAL_BUNDLE


def build_upi_deep_link(upi_vpa: str, shop_name: str, amount: Decimal, note: str) -> str:
    """Build 0%-MDR UPI Intent deep link."""
    return (
        f"upi://pay?pa={quote(upi_vpa)}"
        f"&pn={quote(shop_name)}"
        f"&am={amount:.2f}"
        f"&cu=INR"
        f"&tn={quote(note)}"
    )


class OrdersRepository:
    """Handles checkout, ACID Khata ledger mutations, and delivery receipts."""

    def __init__(self, database_url: str | None = None) -> None:
        self.database_url = database_url if database_url is not None else settings.database_url
        self._bundle: dict[str, Any] | None = None

    def _load_bundle(self) -> dict[str, Any]:
        return get_shared_local_bundle()

    async def get_store_info(
        self, shop_id_or_slug: str, customer_phone: str = "+919840200001"
    ) -> StoreInfoResponse:
        if self.database_url:
            return await self._get_store_info_postgres(shop_id_or_slug, customer_phone)

        bundle = self._load_bundle()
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

        customer = next(
            (c for c in bundle["customers"] if c["phone"] == customer_phone), None
        )
        khata = None
        if customer:
            khata = next(
                (
                    a
                    for a in bundle["khata_accounts"]
                    if a["shop_id"] == shop["id"] and a["customer_id"] == customer["id"]
                ),
                None,
            )

        limit = to_money(khata["credit_limit"]) if khata else Decimal("2000.00")
        balance = to_money(khata["current_balance"]) if khata else Decimal("0.00")
        remaining = to_money(max(Decimal("0.00"), limit - balance))

        skus_by_id = {k["id"]: k for k in bundle["master_skus"]}
        featured: list[StoreCatalogItem] = []
        for inv in bundle["shop_inventory"]:
            if inv["shop_id"] == shop["id"] and Decimal(inv["stock_qty"]) > Decimal("0"):
                sku = skus_by_id.get(inv["sku_id"])
                if sku:
                    featured.append(
                        StoreCatalogItem(
                            sku_id=sku["id"],
                            canonical_name=sku["canonical_name"],
                            category=sku["category"],
                            unit_size=sku["unit_size"],
                            selling_price=to_money(inv["selling_price"]),
                            stock_qty=to_money(inv["stock_qty"]),
                        )
                    )
            if len(featured) >= 12:
                break

        return StoreInfoResponse(
            shop_id=shop["id"],
            slug=shop["slug"],
            name=shop["name"],
            owner_name=shop["owner_name"],
            upi_vpa=shop["upi_vpa"],
            trust_score=int(shop["trust_score"]),
            khata_account_id=khata["id"] if khata else None,
            khata_credit_limit=limit,
            khata_current_balance=balance,
            khata_remaining_limit=remaining,
            featured_items=featured,
        )

    async def _get_store_info_postgres(
        self, shop_id_or_slug: str, customer_phone: str
    ) -> StoreInfoResponse:
        import asyncpg

        conn = await asyncpg.connect(self.database_url)
        try:
            shop = await conn.fetchrow(
                "SELECT * FROM shops WHERE id::text = $1 OR slug = $1 LIMIT 1",
                shop_id_or_slug,
            )
            if not shop:
                raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{shop_id_or_slug}' not found")

            cust = await conn.fetchrow(
                "SELECT id FROM customers WHERE phone = $1 LIMIT 1",
                customer_phone,
            )
            khata = None
            if cust:
                khata = await conn.fetchrow(
                    """
                    SELECT id, credit_limit, current_balance
                    FROM khata_accounts
                    WHERE shop_id = $1::uuid AND customer_id = $2::uuid
                    LIMIT 1
                    """,
                    shop["id"],
                    cust["id"],
                )

            limit = to_money(khata["credit_limit"]) if khata else Decimal("2000.00")
            balance = to_money(khata["current_balance"]) if khata else Decimal("0.00")
            remaining = to_money(max(Decimal("0.00"), limit - balance))

            item_rows = await conn.fetch(
                """
                SELECT m.id AS sku_id, m.canonical_name, m.category, m.unit_size,
                       si.selling_price, si.stock_qty
                FROM shop_inventory si
                JOIN master_skus m ON m.id = si.sku_id
                WHERE si.shop_id = $1::uuid
                  AND si.is_published = true
                  AND si.stock_qty > 0
                ORDER BY m.canonical_name ASC
                LIMIT 12
                """,
                shop["id"],
            )
            featured = [
                StoreCatalogItem(
                    sku_id=str(r["sku_id"]),
                    canonical_name=r["canonical_name"],
                    category=r["category"],
                    unit_size=r["unit_size"],
                    selling_price=to_money(r["selling_price"]),
                    stock_qty=to_money(r["stock_qty"]),
                )
                for r in item_rows
            ]

            return StoreInfoResponse(
                shop_id=str(shop["id"]),
                slug=shop["slug"],
                name=shop["name"],
                owner_name=shop["owner_name"],
                upi_vpa=shop["upi_vpa"],
                trust_score=int(shop["trust_score"]),
                khata_account_id=str(khata["id"]) if khata else None,
                khata_credit_limit=limit,
                khata_current_balance=balance,
                khata_remaining_limit=remaining,
                featured_items=featured,
            )
        finally:
            await conn.close()

    async def checkout(self, payload: OrderCheckoutRequest) -> OrderCheckoutResponse:
        total_amount = to_money(
            sum((item.qty * item.unit_price for item in payload.items), Decimal("0.00"))
        )
        has_relayed = any(item.is_relayed for item in payload.items)
        initial_status = "RELAY_PENDING" if has_relayed else "CONFIRMED"

        if self.database_url:
            return await self._checkout_postgres(payload, total_amount, initial_status)
        return self._checkout_local(payload, total_amount, initial_status)

    def _checkout_local(
        self,
        payload: OrderCheckoutRequest,
        total_amount: Decimal,
        initial_status: str,
    ) -> OrderCheckoutResponse:
        bundle = self._load_bundle()
        shop = next(
            (
                s
                for s in bundle["shops"]
                if s["id"] == payload.selling_shop_id or s["slug"] == payload.selling_shop_id
            ),
            None,
        )
        if not shop:
            raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{payload.selling_shop_id}' not found")

        customer = next(
            (c for c in bundle["customers"] if c["phone"] == payload.customer_phone), None
        )
        if not customer:
            customer = {
                "id": str(uuid.uuid4()),
                "name": "Walk-in Household",
                "phone": payload.customer_phone,
                "address": "Triplicane, Chennai",
            }
            bundle["customers"].append(customer)

        order_id = str(uuid.uuid4())
        khata_id: str | None = None
        khata_balance_after: Decimal | None = None
        khata_remaining: Decimal | None = None
        upi_link: str | None = None

        if payload.payment_mode == "KHATA":
            khata = next(
                (
                    a
                    for a in bundle["khata_accounts"]
                    if a["shop_id"] == shop["id"] and a["customer_id"] == customer["id"]
                ),
                None,
            )
            if not khata:
                khata = {
                    "id": str(uuid.uuid4()),
                    "shop_id": shop["id"],
                    "customer_id": customer["id"],
                    "credit_limit": "2000.00",
                    "current_balance": "0.00",
                }
                bundle["khata_accounts"].append(khata)

            current_bal = to_money(khata["current_balance"])
            limit = to_money(khata["credit_limit"])
            new_bal = to_money(current_bal + total_amount)
            if new_bal > limit:
                raise APIError(
                    400,
                    "KHATA_LIMIT_EXCEEDED",
                    f"Order ₹{total_amount:.2f} exceeds remaining Khata limit ₹{limit - current_bal:.2f}.",
                    details={
                        "current_balance": str(current_bal),
                        "credit_limit": str(limit),
                        "order_total": str(total_amount),
                    },
                )

            # ACID Khata invariant: append ledger row + mutate balance together
            bundle["khata_ledger"].append(
                {
                    "id": str(uuid.uuid4()),
                    "account_id": khata["id"],
                    "order_id": order_id,
                    "entry_type": "DEBIT",
                    "amount": f"{total_amount:.2f}",
                    "upi_ref": None,
                }
            )
            khata["current_balance"] = f"{new_bal:.2f}"
            khata_id = khata["id"]
            khata_balance_after = new_bal
            khata_remaining = to_money(limit - new_bal)
        else:
            upi_link = build_upi_deep_link(
                upi_vpa=shop["upi_vpa"],
                shop_name=shop["name"],
                amount=total_amount,
                note=f"KiranaPulse Order {order_id[:8]}",
            )

        bundle["orders"].append(
            {
                "id": order_id,
                "selling_shop_id": shop["id"],
                "shop_name": shop["name"],
                "customer_id": customer["id"],
                "customer_phone": customer["phone"],
                "total_amount": f"{total_amount:.2f}",
                "payment_mode": payload.payment_mode,
                "status": initial_status,
                "whatsapp_receipt_sent": False,
            }
        )

        return OrderCheckoutResponse(
            order_id=order_id,
            selling_shop_id=shop["id"],
            shop_name=shop["name"],
            status=initial_status,  # type: ignore[arg-type]
            payment_mode=payload.payment_mode,
            total_amount=total_amount,
            upi_deep_link=upi_link,
            khata_account_id=khata_id,
            khata_balance_after=khata_balance_after,
            khata_remaining_limit=khata_remaining,
        )

    async def _checkout_postgres(
        self,
        payload: OrderCheckoutRequest,
        total_amount: Decimal,
        initial_status: str,
    ) -> OrderCheckoutResponse:
        import asyncpg

        conn = await asyncpg.connect(self.database_url)
        try:
            async with conn.transaction():
                shop = await conn.fetchrow(
                    "SELECT * FROM shops WHERE id::text = $1 OR slug = $1 LIMIT 1",
                    payload.selling_shop_id,
                )
                if not shop:
                    raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{payload.selling_shop_id}' not found")

                cust = await conn.fetchrow(
                    "SELECT * FROM customers WHERE phone = $1 LIMIT 1",
                    payload.customer_phone,
                )
                if not cust:
                    cust = await conn.fetchrow(
                        "INSERT INTO customers (name, phone) VALUES ($1, $2) RETURNING *",
                        "Walk-in Household",
                        payload.customer_phone,
                    )

                order_row = await conn.fetchrow(
                    """
                    INSERT INTO orders (selling_shop_id, customer_id, total_amount, payment_mode, status)
                    VALUES ($1::uuid, $2::uuid, $3::numeric, $4, $5)
                    RETURNING id
                    """,
                    shop["id"],
                    cust["id"],
                    total_amount,
                    payload.payment_mode,
                    initial_status,
                )
                order_id = str(order_row["id"])

                for item in payload.items:
                    await conn.execute(
                        """
                        INSERT INTO order_items (order_id, sku_id, qty, unit_price, is_relayed)
                        VALUES ($1::uuid, $2::uuid, $3::numeric, $4::numeric, $5)
                        """,
                        order_id,
                        item.sku_id,
                        item.qty,
                        item.unit_price,
                        item.is_relayed,
                    )

                khata_id: str | None = None
                khata_balance_after: Decimal | None = None
                khata_remaining: Decimal | None = None
                upi_link: str | None = None

                if payload.payment_mode == "KHATA":
                    acct = await conn.fetchrow(
                        """
                        SELECT * FROM khata_accounts
                        WHERE shop_id = $1::uuid AND customer_id = $2::uuid
                        FOR UPDATE
                        """,
                        shop["id"],
                        cust["id"],
                    )
                    if not acct:
                        acct = await conn.fetchrow(
                            """
                            INSERT INTO khata_accounts (shop_id, customer_id, credit_limit, current_balance)
                            VALUES ($1::uuid, $2::uuid, 2000.00, 0.00)
                            RETURNING *
                            """,
                            shop["id"],
                            cust["id"],
                        )

                    current_bal = to_money(acct["current_balance"])
                    limit = to_money(acct["credit_limit"])
                    new_bal = to_money(current_bal + total_amount)
                    if new_bal > limit:
                        raise APIError(
                            400,
                            "KHATA_LIMIT_EXCEEDED",
                            f"Order ₹{total_amount:.2f} exceeds remaining Khata limit ₹{limit - current_bal:.2f}.",
                        )

                    await conn.execute(
                        """
                        INSERT INTO khata_ledger (account_id, order_id, entry_type, amount)
                        VALUES ($1::uuid, $2::uuid, 'DEBIT', $3::numeric)
                        """,
                        acct["id"],
                        order_id,
                        total_amount,
                    )
                    await conn.execute(
                        "UPDATE khata_accounts SET current_balance = $1::numeric WHERE id = $2::uuid",
                        new_bal,
                        acct["id"],
                    )
                    khata_id = str(acct["id"])
                    khata_balance_after = new_bal
                    khata_remaining = to_money(limit - new_bal)
                else:
                    upi_link = build_upi_deep_link(
                        upi_vpa=shop["upi_vpa"],
                        shop_name=shop["name"],
                        amount=total_amount,
                        note=f"KiranaPulse Order {order_id[:8]}",
                    )

                return OrderCheckoutResponse(
                    order_id=order_id,
                    selling_shop_id=str(shop["id"]),
                    shop_name=shop["name"],
                    status=initial_status,  # type: ignore[arg-type]
                    payment_mode=payload.payment_mode,
                    total_amount=total_amount,
                    upi_deep_link=upi_link,
                    khata_account_id=khata_id,
                    khata_balance_after=khata_balance_after,
                    khata_remaining_limit=khata_remaining,
                )
        finally:
            await conn.close()

    async def deliver_order(self, order_id: str) -> OrderDeliverResponse:
        if self.database_url:
            import asyncpg

            conn = await asyncpg.connect(self.database_url)
            try:
                row = await conn.fetchrow(
                    """
                    SELECT o.*, s.name AS shop_name, c.phone AS customer_phone
                    FROM orders o
                    JOIN shops s ON s.id = o.selling_shop_id
                    JOIN customers c ON c.id = o.customer_id
                    WHERE o.id = $1::uuid
                    """,
                    order_id,
                )
                if not row:
                    raise APIError(404, "ORDER_NOT_FOUND", f"Order '{order_id}' not found")

                if row["whatsapp_receipt_sent"]:
                    short_id = order_id[:8].upper()
                    total_amt = to_money(row["total_amount"])
                    preview = (
                        f"KiranaPulse Receipt #{short_id} | {row['shop_name']}: "
                        f"Order delivered. Total ₹{total_amt:.2f} via {row['payment_mode']}. "
                        f"Thank you for shopping local!"
                    )
                    mode = "LIVE" if (settings.whatsapp_phone_number_id.strip() and settings.whatsapp_access_token.strip()) else "SANDBOX"
                    return OrderDeliverResponse(
                        order_id=order_id,
                        status="DELIVERED",
                        whatsapp_receipt_sent=True,
                        whatsapp_mode=mode,  # type: ignore[arg-type]
                        receipt_preview=preview,
                    )

                sent_ok, mode, preview = await send_utility_delivery_receipt(
                    customer_phone=row["customer_phone"],
                    shop_name=row["shop_name"],
                    order_id=order_id,
                    total_amount=to_money(row["total_amount"]),
                    payment_mode=row["payment_mode"],
                )
                await conn.execute(
                    "UPDATE orders SET status = 'DELIVERED', whatsapp_receipt_sent = $1 WHERE id = $2::uuid",
                    sent_ok,
                    order_id,
                )
                return OrderDeliverResponse(
                    order_id=order_id,
                    status="DELIVERED",
                    whatsapp_receipt_sent=sent_ok,
                    whatsapp_mode=mode,  # type: ignore[arg-type]
                    receipt_preview=preview,
                )
            finally:
                await conn.close()

        bundle = self._load_bundle()
        order = next((o for o in bundle["orders"] if o["id"] == order_id), None)
        if not order:
            raise APIError(404, "ORDER_NOT_FOUND", f"Order '{order_id}' not found")

        if order.get("whatsapp_receipt_sent"):
            short_id = order_id[:8].upper()
            total_amt = to_money(order["total_amount"])
            preview = (
                f"KiranaPulse Receipt #{short_id} | {order['shop_name']}: "
                f"Order delivered. Total ₹{total_amt:.2f} via {order['payment_mode']}. "
                f"Thank you for shopping local!"
            )
            mode = "LIVE" if (settings.whatsapp_phone_number_id.strip() and settings.whatsapp_access_token.strip()) else "SANDBOX"
            return OrderDeliverResponse(
                order_id=order_id,
                status="DELIVERED",
                whatsapp_receipt_sent=True,
                whatsapp_mode=mode,  # type: ignore[arg-type]
                receipt_preview=preview,
            )

        sent_ok, mode, preview = await send_utility_delivery_receipt(
            customer_phone=order["customer_phone"],
            shop_name=order["shop_name"],
            order_id=order_id,
            total_amount=to_money(order["total_amount"]),
            payment_mode=order["payment_mode"],
        )
        order["status"] = "DELIVERED"
        order["whatsapp_receipt_sent"] = sent_ok
        return OrderDeliverResponse(
            order_id=order_id,
            status="DELIVERED",
            whatsapp_receipt_sent=sent_ok,
            whatsapp_mode=mode,  # type: ignore[arg-type]
            receipt_preview=preview,
        )

    async def repay_khata(
        self, account_id: str, amount: Decimal, upi_ref: str | None = None
    ) -> KhataRepayResponse:
        if self.database_url:
            import asyncpg

            conn = await asyncpg.connect(self.database_url)
            try:
                async with conn.transaction():
                    acct = await conn.fetchrow(
                        "SELECT * FROM khata_accounts WHERE id = $1::uuid FOR UPDATE",
                        account_id,
                    )
                    if not acct:
                        raise APIError(404, "KHATA_ACCOUNT_NOT_FOUND", f"Account '{account_id}' not found")

                    current_bal = to_money(acct["current_balance"])
                    applied = min(current_bal, amount)
                    new_bal = to_money(current_bal - applied)
                    limit = to_money(acct["credit_limit"])

                    await conn.execute(
                        """
                        INSERT INTO khata_ledger (account_id, entry_type, amount, upi_ref)
                        VALUES ($1::uuid, 'CREDIT', $2::numeric, $3)
                        """,
                        account_id,
                        applied,
                        upi_ref,
                    )
                    await conn.execute(
                        "UPDATE khata_accounts SET current_balance = $1::numeric WHERE id = $2::uuid",
                        new_bal,
                        account_id,
                    )
                    new_score = calculate_trust_score(
                        verified_gmv_inr=Decimal("68000.00") + amount,
                        khata_recovery_rate=0.96,
                        dispute_free_ratio=1.0,
                    )
                    await conn.execute(
                        "UPDATE shops SET trust_score = $1 WHERE id = $2::uuid",
                        new_score,
                        acct["shop_id"],
                    )
                    return KhataRepayResponse(
                        account_id=account_id,
                        new_balance=new_bal,
                        credit_limit=limit,
                        remaining_limit=to_money(limit - new_bal),
                        shop_trust_score=new_score,
                    )
            finally:
                await conn.close()

        bundle = self._load_bundle()
        acct = next((a for a in bundle["khata_accounts"] if a["id"] == account_id), None)
        if not acct:
            raise APIError(404, "KHATA_ACCOUNT_NOT_FOUND", f"Account '{account_id}' not found")

        current_bal = to_money(acct["current_balance"])
        applied = min(current_bal, amount)
        new_bal = to_money(current_bal - applied)
        limit = to_money(acct["credit_limit"])

        bundle["khata_ledger"].append(
            {
                "id": str(uuid.uuid4()),
                "account_id": account_id,
                "order_id": None,
                "entry_type": "CREDIT",
                "amount": f"{applied:.2f}",
                "upi_ref": upi_ref,
            }
        )
        acct["current_balance"] = f"{new_bal:.2f}"

        new_score = calculate_trust_score(
            verified_gmv_inr=Decimal("68000.00") + amount,
            khata_recovery_rate=0.96,
            dispute_free_ratio=1.0,
        )
        shop = next((s for s in bundle["shops"] if s["id"] == acct["shop_id"]), None)
        if shop:
            shop["trust_score"] = new_score

        return KhataRepayResponse(
            account_id=account_id,
            new_balance=new_bal,
            credit_limit=limit,
            remaining_limit=to_money(limit - new_bal),
            shop_trust_score=new_score,
        )
