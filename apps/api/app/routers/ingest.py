"""Multimodal ingestion router (/api/v1/ingest/*)."""

from __future__ import annotations

from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, File, Form, UploadFile

from app.schemas.ingest import (
    HouseholdCartItem,
    HouseholdParchiResponse,
    MerchantBillIngestResponse,
    MerchantConfirmRequest,
    MerchantConfirmResponse,
    ParsedInventoryItem,
    to_money,
)
from app.services.gemini_parser import CONFIDENCE_THRESHOLD, TieredGeminiParser
from app.services.sku_matcher import SKUMatcher
from app.services.store_repo import StoreRepository

router = APIRouter(prefix="/ingest", tags=["ingest"])
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


class APIError(Exception):
    """Structured API error matching BACKEND_REQUIREMENTS.md."""

    def __init__(
        self,
        status_code: int,
        error_code: str,
        message: str,
        details: dict | None = None,
    ) -> None:
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        self.details = details
        super().__init__(message)


@router.post("/merchant-bill", response_model=MerchantBillIngestResponse)
async def ingest_merchant_bill(
    shop_id: Annotated[str, Form(...)],
    file: Annotated[UploadFile | None, File()] = None,
    transcript: Annotated[str | None, Form()] = None,
) -> MerchantBillIngestResponse:
    """Parse distributor bill photo or Tamil/English voice note without auto-publishing."""
    repo = StoreRepository()
    shop = await repo.get_shop(shop_id)
    if not shop:
        raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{shop_id}' not found")

    media_bytes: bytes | None = None
    mime_type: str | None = None
    if file is not None:
        media_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(media_bytes) > MAX_UPLOAD_BYTES:
            raise APIError(413, "FILE_TOO_LARGE", "Uploaded file exceeds 10 MB limit")
        mime_type = file.content_type or "image/jpeg"

    parser = TieredGeminiParser()
    raw_items, used_fallback, model_used = await parser.parse(
        mode="merchant",
        media_bytes=media_bytes,
        mime_type=mime_type,
        transcript=transcript,
    )

    matcher = SKUMatcher()
    parsed_items: list[ParsedInventoryItem] = []
    requires_confirmation_count = 0

    for item in raw_items:
        matches = await matcher.match_sku(item.item_name_en, limit=1)
        matched_sku = matches[0] if matches else None
        needs_confirmation = item.confidence < CONFIDENCE_THRESHOLD or matched_sku is None
        if needs_confirmation:
            requires_confirmation_count += 1

        parsed_items.append(
            ParsedInventoryItem(
                raw_text=item.raw_text,
                item_name_en=item.item_name_en,
                quantity=item.quantity,
                unit=item.unit,
                price_inr=item.price_inr,
                action=item.action,
                confidence=item.confidence,
                needs_confirmation=needs_confirmation,
                matched_sku=matched_sku,
            )
        )

    return MerchantBillIngestResponse(
        shop_id=str(shop["id"]),
        used_fallback_model=used_fallback,
        model_used=model_used,
        requires_confirmation_count=requires_confirmation_count,
        items=parsed_items,
    )


@router.post("/merchant-confirm", response_model=MerchantConfirmResponse)
async def confirm_merchant_inventory(
    payload: MerchantConfirmRequest,
) -> MerchantConfirmResponse:
    """Commit merchant-confirmed stock updates to shop_inventory.

    Enforces Amber Confirmation Gate: rows with confidence < 0.82 must have confirmed=True.
    """
    unconfirmed = [
        item.sku_id
        for item in payload.items
        if item.confidence < CONFIDENCE_THRESHOLD and not item.confirmed
    ]
    if unconfirmed:
        raise APIError(
            status_code=400,
            error_code="AMBER_CONFIRMATION_REQUIRED",
            message="Low-confidence items (< 0.82) require explicit merchant confirmation before publishing.",
            details={"unconfirmed_sku_ids": unconfirmed},
        )

    confirmed_items = [item for item in payload.items if item.confirmed]
    if not confirmed_items:
        raise APIError(
            status_code=400,
            error_code="NO_CONFIRMED_ITEMS",
            message="At least one confirmed item is required to publish.",
        )

    repo = StoreRepository()
    shop = await repo.get_shop(payload.shop_id)
    if not shop:
        raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{payload.shop_id}' not found")

    updated_ids = await repo.upsert_merchant_inventory(str(shop["id"]), confirmed_items)
    return MerchantConfirmResponse(
        shop_id=str(shop["id"]),
        published_count=len(updated_ids),
        updated_sku_ids=updated_ids,
    )


@router.post("/household-parchi", response_model=HouseholdParchiResponse)
async def ingest_household_parchi(
    shop_id: Annotated[str, Form(...)],
    file: Annotated[UploadFile | None, File()] = None,
    transcript: Annotated[str | None, Form()] = None,
) -> HouseholdParchiResponse:
    """Parse handwritten parchi or 10s voice note into a Mesh-aware household cart."""
    repo = StoreRepository()
    shop = await repo.get_shop(shop_id)
    if not shop:
        raise APIError(404, "SHOP_NOT_FOUND", f"Shop '{shop_id}' not found")

    media_bytes: bytes | None = None
    mime_type: str | None = None
    if file is not None:
        media_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(media_bytes) > MAX_UPLOAD_BYTES:
            raise APIError(413, "FILE_TOO_LARGE", "Uploaded file exceeds 10 MB limit")
        mime_type = file.content_type or "image/jpeg"

    parser = TieredGeminiParser()
    raw_items, used_fallback, _ = await parser.parse(
        mode="household",
        media_bytes=media_bytes,
        mime_type=mime_type,
        transcript=transcript,
    )

    matcher = SKUMatcher()
    cart_items: list[HouseholdCartItem] = []
    estimated_total = Decimal("0.00")

    for item in raw_items:
        matches = await matcher.match_sku(item.item_name_en, limit=1)
        if not matches:
            cart_items.append(
                HouseholdCartItem(
                    raw_text=item.raw_text,
                    item_name_en=item.item_name_en,
                    requested_qty=item.quantity,
                    unit=item.unit,
                    confidence=item.confidence,
                    needs_confirmation=True,
                    availability="UNMATCHED",
                )
            )
            continue

        matched = matches[0]
        availability, unit_price, mesh_dist, swaps = await repo.check_item_availability(
            shop=shop,
            sku_id=matched.sku_id,
            category=matched.category,
            requested_qty=item.quantity,
        )
        line_total = (
            to_money(unit_price * item.quantity)
            if availability in ("IN_STOCK", "MESH_RELAY")
            else Decimal("0.00")
        )
        estimated_total = to_money(estimated_total + line_total)

        cart_items.append(
            HouseholdCartItem(
                raw_text=item.raw_text,
                item_name_en=item.item_name_en,
                requested_qty=item.quantity,
                unit=item.unit,
                confidence=item.confidence,
                needs_confirmation=item.confidence < CONFIDENCE_THRESHOLD,
                sku_id=matched.sku_id,
                canonical_name=matched.canonical_name,
                unit_price=unit_price,
                line_total=line_total,
                availability=availability,  # type: ignore[arg-type]
                mesh_distance_m=mesh_dist,
                smart_swaps=swaps,
            )
        )

    return HouseholdParchiResponse(
        shop_id=str(shop["id"]),
        shop_name=shop["name"],
        used_fallback_model=used_fallback,
        items=cart_items,
        estimated_total=estimated_total,
        delivery_fee=Decimal("0.00"),
    )
