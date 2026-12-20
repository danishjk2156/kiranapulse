# TASKS.md — 9-Day Build Sprint (22–30 Dec 2026)

## Phase 1: Days 1–3 — Schema, Master SKU Catalogue & Tiered AI Parser
- [x] **T1.1:** Initialize monorepo (`apps/web` Next.js 15 + `apps/api` FastAPI) and configure `.env.example` files.
- [x] **T1.2:** Apply Supabase SQL migrations (`shops`, `master_skus` with `pg_trgm`, `shop_inventory`, `orders`, `mesh_relays`, `khata_accounts`, `khata_ledger`, `dpdp_consents`). *(Applied to Neon Postgres 18)*
- [x] **T1.3:** Build `scripts/seed_chennai_cluster.py` with 300–500 Indian FMCG SKUs + 5 Triplicane shops within 1 km (Senthil Stores out of Aavin Milk 1L; Shop B 180 m away stocked).
- [x] **T1.4:** Implement tiered Gemini parser (`3.5-flash-lite` primary + `3.8-flash` fallback for `< 0.82` confidence) for distributor bills, Tamil/English voice notes, and handwritten *parchis*.
- [x] **T1.5:** Implement PostgreSQL `pg_trgm` fuzzy matcher + `/api/v1/ingest/*` endpoints + unit tests.

## Phase 2: Days 4–6 — Offline-First PWA, Snap-to-Cart & ACID Khata
- [x] **T2.1:** Configure Serwist PWA + IndexedDB offline queue (`src/lib/indexeddb.ts`) with auto-sync on reconnect.
- [x] **T2.2:** Build Merchant Zero-Typing Restock UI (`/dashboard/restock`) with camera/mic capture, amber confirmation gate, and `Clear Slow Stock` toggle.
- [x] **T2.3:** Build Household Storefront PWA (`/store/[shopId]`) with Snap-to-Cart (*parchi*/voice), Smart Swap, and ₹0 delivery display.
- [x] **T2.4:** Implement Dual Checkout (`/api/v1/orders/checkout`): 0%-MDR UPI Intent deep links + ACID Khata debit/credit endpoints.
- [x] **T2.5:** Wire Meta WhatsApp Cloud API single Utility receipt on delivery + sandbox fallback.

## Phase 3: Days 7–9 — Kirana Mesh, Auto-Netting Ledger & Demo Polish
- [x] **T3.1:** Build 1 km Mesh Radius Engine (`/api/v1/mesh/find-relays`) prioritizing `clear_slow_stock` and enforcing reciprocity caps.
- [x] **T3.2:** Build Blind-Privacy Relay Accept flow + Upstash Redis/WebSocket live order chimes on Merchant Dashboard.
- [x] **T3.3:** Build Sunday Auto-Netting Ledger calculation + 1-tap UPI settlement link.
- [x] **T3.4:** Build Kirana Cashflow Trust Score (300–900) calculation and Merchant Dashboard display.
- [x] **T3.5:** Build `/dashboard/qr` live jury tent-card QR view + verify full 90-second end-to-end demo flow (offline & online).

## Backlog / Deferred (Do NOT start until T1–T3 are 100% verified)
- [ ] Stretch: Family Khata Pass (sub-user daily micro-caps)
- [ ] Stretch: ONDC Beckn sandbox publish toggle
