# Backend Requirements (FastAPI + Supabase + Gemini)

## 1. API Structure & Conventions
- **Framework:** FastAPI (Python 3.12), async endpoints, Pydantic v2 strict models.
- **Prefix:** `/api/v1`
- **Money Handling:** Always use `Decimal` (2 decimal places, `ROUND_HALF_UP`) for prices, margins, khata balances, and UPI amounts.
- **Error Format:** Consistent JSON `{ "error_code": str, "message": str, "details": dict | None }`.

## 2. Required Endpoints

### A. Multimodal Ingestion (`/api/v1/ingest`)
- `POST /ingest/merchant-bill`: Accepts image (multipart) or audio (Tamil/English/Tanglish). Runs tiered Gemini extraction (`3.5-flash-lite` → `3.8-flash` if any item `confidence < 0.82`), fuzzy-matches `master_skus` via PostgreSQL `pg_trgm`, returns structured `ParsedItem[]` with `needs_confirmation` flags.
- `POST /ingest/merchant-confirm`: Commits merchant-confirmed items to `shop_inventory`.
- `POST /ingest/household-parchi`: Accepts handwritten list image or 10s voice note + `shop_id`. Returns matched cart items, stockout flags, Mesh relay availability, and 1-tap Smart Swap alternatives.

### B. Kirana Mesh Engine (`/api/v1/mesh`)
- `POST /mesh/find-relays`: Given `selling_shop_id` and missing `[{sku_id, qty}]`, queries partner shops within 1 km (`Haversine <= 1000m`), checks reciprocity cap, ranks by `clear_slow_stock DESC, distance ASC`.
- `POST /mesh/relays/{relay_id}/accept`: Locks stock at supplying shop, records 80/20 split in `mesh_relays`, pushes WebSocket update to both shops (strictly stripping buyer PII for supplying shop).
- `GET /mesh/settlements/{shop_id}`: Computes weekly auto-netted balances across all partner pairs and returns 1-tap `upi://pay` deep links.

### C. Orders, Khata & Trust Score (`/api/v1/orders`, `/api/v1/khata`)
- `POST /orders/checkout`: Supports `UPI` (returns `upi://pay` deep link) or `KHATA` (atomic transaction verifying `credit_limit`, inserting `khata_ledger` DEBIT, updating `khata_accounts`).
- `POST /orders/{order_id}/deliver`: Marks order delivered and triggers 1 WhatsApp Cloud API Utility receipt (with sandbox fallback logger if Meta token is absent).
- `POST /khata/{account_id}/repay`: Logs `CREDIT` entry in `khata_ledger`, updates balance, recalculates `shops.trust_score` (weighted formula: verified GMV + on-time recovery % + dispute-free ratio, scaled 300–900).

### D. Webhooks (`/api/v1/webhooks`)
- `GET/POST /webhooks/whatsapp`: Verifies Meta webhook signature and ingests free inbound merchant bill photos/voice notes.

## 3. Gemini Structured Output Schema
Enforce `response_mime_type="application/json"` with strict schema:
```json
{
  "items": [
    {
      "raw_text": "string",
      "item_name_en": "string",
      "quantity": 1.0,
      "unit": "kg | L | pcs | pack",
      "price_inr": 66.0,
      "action": "RESTOCK | OUT_OF_STOCK | ORDER",
      "confidence": 0.94
    }
  ]
}
```
