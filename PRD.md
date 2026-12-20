# Product Requirements Document (PRD): KiranaPulse

## 1. Problem Statement
Local kirana stores carry ~1,200 SKUs versus a quick-commerce dark store's ~6,000 SKUs. Digitising a single shop in isolation fails because one missing staple (milk, atta, curd) causes the customer to abandon the entire basket. Secondary bottlenecks include catalogue upkeep fatigue, metered WhatsApp chat costs (Meta Oct 2026 rate card), missing monthly credit (*khata*) support, and high buyer browsing friction.

## 2. Target Users & Pilot Geography
- **Primary (Merchants):** Owner-run neighbourhood kirana stores in dense urban clusters. Pilot beachhead: **Triplicane, Royapettah, and Mylapore (Chennai, Tamil Nadu)**.
- **Secondary (Households):** Local families, working parents, older relatives, and domestic help ordering daily baskets (₹300–₹500) within 1 km via voice notes or handwritten lists (*parchi*).
- **Future B2B:** FMCG brands (hyperlocal retail media) and RBI-regulated NBFCs (cashflow-backed working capital).

## 3. Core MVP Pillars (Strict 9-Day Sprint Scope)

### Pillar 1: Zero-Typing AI On-Ramp
- **Snap-to-Shelf (Merchant):** Photograph a crumpled distributor paper bill or shelf → extracts SKU, quantity, and MRP/price in <15s → fuzzy-matches against the Master Indian FMCG SKU Catalogue (300–500 MVP SKUs).
- **Voice-to-Stock (Merchant):** Record a Tamil, English, or Tanglish voice note (e.g., *"Toor dal twenty kilo, ninety-two a kilo podunga. Aavin milk stock theernthuduchu"*) to update stock/prices.
- **Amber Confirmation Gate:** Any row below confidence threshold is highlighted in amber and requires 1-tap merchant confirmation before publishing. Wrong prices never go live silently.
- **Snap-to-Cart (Household):** Photograph a handwritten *parchi* or record a 10-second voice note → builds a full cart in ~5 seconds with 1-tap Smart Swap for unavailable items.

### Pillar 2: The Kirana Mesh (Virtual Dark Store)
- **1 km Cluster Pooling:** Connects 5 partner stores within a 1 km radius (targeting 99.8% fill rate).
- **Silent Stockout Resolution:** When Shop A is out of an SKU, the engine queries partner shops inside 1 km. Shop A accepts a Mesh Relay with 1 tap.
- **Four Automated Ledger Rules:**
  1. **Fixed 80/20 Retail Margin Split:** Supplying shop (Shop B) receives wholesale cost + 80% of retail margin; selling shop (Shop A) keeps 20% + the customer + the rest of the basket.
  2. **Blind Customer Privacy:** Shop B sees ONLY SKU and quantity—never buyer name, phone, address, or full basket.
  3. **Auto-Netted Sunday UPI Ledger + Reciprocity Caps:** Mutual relays net off weekly into one 1-tap 0%-MDR UPI settlement; give-to-get caps prevent pure takers.
  4. **"Clear Slow Stock" Toggle:** Shops flag aging inventory to receive priority relay routing at full price.

### Pillar 3: Digital Khata & 0%-MDR Rails
- **Dual Checkout:** Direct UPI Intent deep link (0% MDR for baskets ≤₹2,000) OR "Add to Store Khata" within a merchant-set customer credit cap.
- **Channel-Per-Job Cost Firewall:** WhatsApp is used strictly for free inbound media, store link distribution, and 1 consolidated Utility receipt (₹0.1357 incl. GST). All browsing/checkout happens in the zero-install PWA.
- **Kirana Cashflow Trust Score (0–900):** Computed from verified GMV, on-time khata recovery rate, and dispute-free settlement history (demo display for NBFC readiness).

## 4. Explicitly Out of Scope (Do Not Build in Sprint)
- Family Khata Pass (stretch goal only if Mesh ledger finishes early)
- Live ONDC Beckn catalogue publish toggle (stretch/Finale only)
- FMCG Retail Media self-serve ad console (post-hackathon)
- Live NBFC underwriting API integration (display calculated Trust Score only; never fake a third-party lender call)

## 5. Monetization Rules (Reference Only)
- Local orders: **0% commission** forever.
- Freemium Merchant SaaS: Free ≤50 orders/month; Pro ₹299/month.
- Blended ARPU target: ₹420/store/month (Retail media ₹220, SaaS ₹120, Fintech referrals ₹45, B2B restock ₹38).
