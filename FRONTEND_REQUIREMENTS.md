# Frontend Requirements (Next.js 15 PWA)

## 1. Core Stack & Libraries
- **Framework:** Next.js 15 (App Router, React 19, TypeScript strict mode)
- **Styling:** Tailwind CSS + `lucide-react` icons + lightweight shadcn/ui primitives (Button, Card, Badge, Sheet, Switch)
- **PWA & Offline:** `@serwist/next` for Service Worker + `idb` wrapper for IndexedDB offline queue
- **Target Viewport:** Mobile-first (`360px–430px` primary, responsive desktop fallback). Must load cleanly on low-end Android devices over 4G.

## 2. Three Load-Bearing Screens
1. **Merchant Zero-Typing Restock (`/dashboard/restock`):**
   - Giant 2-button capture bar: `Snap Paper Bill / Shelf` (camera input `capture="environment"`) and `Hold to Speak (Tamil / English)` (MediaRecorder WebM/WAV).
   - Parsed list preview: green checkmark for high-confidence rows; **amber highlight card** (`! Low confidence · tap once to confirm`) for rows `< 0.82`.
   - `Clear Slow Stock` toggle per item.
   - `Publish Live →` CTA syncing to PWA + Mesh.
   - Top status pill: `Offline ready` / `Syncing N queued items`.

2. **Household Snap-to-Cart Storefront (`/store/[shopId]`):**
   - Zero-install entry via QR code or WhatsApp link.
   - Top capture strip: `Snap List (Parchi)` | `Speak 10s`.
   - Cart list showing items, ₹ prices (`tabular-nums`), and ₹0 staff cycle delivery badge.
   - Stockout handling: subtle inline card (`Mesh Relay — sourced from a partner 180 m away` + `Or 1-tap swap: [Alternative]`).
   - Dual Checkout CTA: `Pay UPI Now (0% MDR)` (triggers `upi://pay` deep link) or `Add to Store Khata` (shows remaining credit limit).

3. **Merchant Live Dashboard (`/dashboard`):**
   - Incoming order cards with WebSocket chime alert.
   - Mesh Relay pickup instruction card explicitly displaying: `1 × Aavin Milk at Shop B · 80/20 · Customer details hidden from Shop B`.
   - Incoming Mesh Supply requests (when acting as Shop B): **ONLY** shows SKU, qty, payout, and `Accept Relay` button.
   - `Mark Delivered + Send Receipt` button (fires 1 WhatsApp Utility receipt).
   - Bottom fintech strip: `Cashflow Trust Score (e.g., 782/900 · Tier-A)` + `Sunday Mesh Net Settlement` with `Settle with 1-tap UPI`.

## 3. UX & Performance Rules
- **No Heavy Animations:** Use CSS transitions ≤150ms only; no Framer Motion bloat.
- **Offline Queue Guarantee:** If `navigator.onLine === false` or API times out, write bill capture / khata entry to IndexedDB and display an optimistic UI state with a sync badge. Auto-flush on `window.addEventListener('online')`.
- **Live Demo QR Tent Card Mode:** Include `/dashboard/qr` route that renders a printable/scannable QR code pointing to `/store/senthil-stores`.
