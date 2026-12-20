# KiranaPulse: The Kirana Mesh

**One kirana cannot beat a dark store. Fifty kiranas in one pin code already are one.**

KiranaPulse is an offline-first digital storefront and hyperlocal inventory-pooling network that connects five neighbouring kirana stores within a 1 km radius into one virtual dark store (99.8% fill rate), powered by a zero-typing AI on-ramp and 0%-MDR UPI + digital khata rails.

## Tech Stack
- **Frontend PWA:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Serwist, IndexedDB
- **Backend API:** FastAPI (Python 3.12), Pydantic v2, asyncpg / Supabase client
- **Multimodal AI:** Tiered Gemini Pipeline (`gemini-3.5-flash-lite` for routine extraction, `gemini-3.8-flash` for low-confidence re-parse)
- **Database & Realtime:** Supabase (PostgreSQL + `pg_trgm` + PostGIS/geospatial), Upstash Redis
- **DPI & Messaging:** Meta WhatsApp Cloud API (Utility templates), Direct UPI Intent deep links, ONDC Beckn (sandbox)

## Prerequisites
- Node.js 20+ & pnpm
- Python 3.12+ & uv (or pip/venv)
- Supabase project (free tier) with `pg_trgm` enabled
- Upstash Redis instance (free tier)
- Google AI Studio API key (Gemini)
- Meta WhatsApp Cloud API sandbox credentials

## Local Setup

### 1. Clone & Configure Environment
```bash
git clone <repo-url> kiranapulse
cd kiranapulse
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env
```

### 2. Environment Variables

**Backend (`apps/api/.env`):**

```env
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
GEMINI_API_KEY=
GEMINI_FAST_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.8-flash
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_VERIFY_TOKEN=
ONDC_SANDBOX_ENABLED=false
```

**Frontend (`apps/web/.env.local`):**

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### 3. Run Locally

```bash
# Backend
cd apps/api
uv venv && source .venv/bin/activate
uv pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend
cd apps/web
pnpm install
pnpm dev
```

## Build & Deploy (₹0 MVP Free Tier)

* **Frontend:** Vercel (`pnpm build`)
* **Backend:** Render / Railway / Fly.io free tier (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`)
* **Database & Cache:** Supabase Free Tier + Upstash Redis Free Tier
