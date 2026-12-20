# System Architecture: KiranaPulse

## 1. Four-Layer Architecture
```text
[LAYER 1: CLIENT & OFFLINE-FIRST]
  Merchant PWA (Next.js 15 + Serwist + IndexedDB)
  Household PWA (Zero-install QR/WhatsApp link + Snap-to-Cart)
  WhatsApp Ingress (Free inbound voice/photo webhook)
         │
         ▼
[LAYER 2: GATEWAY & MULTIMODAL AI]
  FastAPI Gateway (Python 3.12, DPDP consent checks)
  Tiered Gemini Parser (3.5 Flash-Lite 80% → 3.8 Flash fallback)
  Master SKU Matcher (PostgreSQL pg_trgm fuzzy transliteration match)
         │
         ▼
[LAYER 3: TRANSACTION, MESH & DATA]
  1 km Mesh Radius Engine (Geospatial inventory lookup + Clear Slow Stock ranker)
  ACID Credit Book (Khata) + Weekly Auto-Netting Mesh Ledger + Trust Score Engine
  Supabase PostgreSQL + Upstash Redis (WebSocket order chimes + cache)
         │
         ▼
[LAYER 4: DIGITAL PUBLIC INFRASTRUCTURE]
  Meta WhatsApp Cloud API (1 Utility receipt @ ₹0.1357)
  Direct UPI Intent Deep Links (upi://pay?...)
  ONDC Beckn / DigiDukaan (Async sandbox adapter)
```

## 2. Core Database Schema (Supabase PostgreSQL)

Enable extensions: `CREATE EXTENSION IF NOT EXISTS pg_trgm;`

* **`shops`**: `id (uuid)`, `name`, `owner_name`, `phone`, `upi_vpa`, `lat (double)`, `lng (double)`, `cluster_id (uuid)`, `trust_score (int, default 600)`, `reciprocity_ratio (numeric)`, `is_active (bool)`
* **`master_skus`**: `id (uuid)`, `canonical_name`, `brand`, `category`, `unit_size`, `mrp (numeric)`, `wholesale_est (numeric)`, `aliases (text[])` — indexed with GIN `pg_trgm` on `canonical_name`
* **`shop_inventory`**: `id (uuid)`, `shop_id (fk)`, `sku_id (fk)`, `stock_qty (numeric)`, `selling_price (numeric)`, `wholesale_cost (numeric)`, `clear_slow_stock (bool, default false)`, `is_published (bool)`, `updated_at`
* **`orders`**: `id (uuid)`, `selling_shop_id (fk)`, `customer_id (fk)`, `total_amount (numeric)`, `payment_mode ('UPI' | 'KHATA')`, `status ('PENDING' | 'RELAY_PENDING' | 'CONFIRMED' | 'DELIVERED')`, `whatsapp_receipt_sent (bool)`, `created_at`
* **`order_items`**: `id (uuid)`, `order_id (fk)`, `sku_id (fk)`, `qty (numeric)`, `unit_price (numeric)`, `is_relayed (bool)`
* **`mesh_relays`**: `id (uuid)`, `order_item_id (fk)`, `selling_shop_id (fk)`, `supplying_shop_id (fk)`, `sku_id (fk)`, `qty (numeric)`, `wholesale_cost (numeric)`, `retail_margin (numeric)`, `supplier_payout (numeric)` (`cost + 0.8 * margin`), `seller_share (numeric)` (`0.2 * margin`), `status ('REQUESTED' | 'ACCEPTED' | 'PICKED_UP' | 'SETTLED')`, `settlement_week (date)`
* **`khata_accounts`**: `id (uuid)`, `shop_id (fk)`, `customer_id (fk)`, `credit_limit (numeric)`, `current_balance (numeric)`
* **`khata_ledger`** (append-only ACID): `id (uuid)`, `account_id (fk)`, `order_id (fk, nullable)`, `entry_type ('DEBIT' | 'CREDIT')`, `amount (numeric)`, `upi_ref (text, nullable)`, `created_at`
* **`dpdp_consents`**: `id (uuid)`, `subject_id (uuid)`, `subject_type ('MERCHANT' | 'CUSTOMER')`, `purpose`, `granted (bool)`, `timestamp`

## 3. Critical Data Flows

1. **Tiered AI Extraction:** Upload bill/audio/parchi → `gemini-3.5-flash-lite` with strict JSON schema → if any row has `confidence < 0.82`, re-parse via `gemini-3.8-flash` → fuzzy-match against `master_skus` (`similarity() > 0.35`) → return items with `needs_confirmation: true` (amber) for low-confidence rows.
2. **Mesh Relay (Blind Privacy):** Query `shop_inventory` where `distance(shop_a, shop_b) <= 1000m`, `stock_qty >= requested_qty`, ordered by `clear_slow_stock DESC, distance ASC`. Emit WebSocket alert to Shop B containing **strictly** `{ relay_id, sku_name, qty, supplier_payout }` — zero customer PII.
3. **Sunday Auto-Netting:** For each pair `(Shop A, Shop B)` in a `settlement_week`, compute `net = SUM(A_owes_B) - SUM(B_owes_A)` and generate a single `upi://pay` deep link for `abs(net)`.
4. **Offline-First Resilience:** Merchant PWA queues bill captures, stock edits, and khata entries in IndexedDB when offline and auto-syncs via background queue on reconnect (critical for live auditorium demos).
