# Security & Compliance Policy: KiranaPulse

## 1. Blind Customer Privacy (Mesh Isolation)
- Supplying partner shops MUST NEVER receive buyer PII (name, phone number, residential address, or full cart).
- Enforced at the FastAPI Pydantic response model layer (`SupplierRelayResponse` excludes all customer fields) and Supabase Row-Level Security (RLS) policies.

## 2. DPDP Act 2023 Compliance
- Explicit, granular consent toggles recorded in `dpdp_consents` before storing voice recordings, bill images, or khata transaction histories.
- Raw voice notes and bill photos are processed in-memory/ephemeral storage for Gemini extraction and purged after confirmation; only structured SKU/ledger data is persisted.

## 3. Financial & Ledger Integrity
- **Non-Custodial & Non-Lending:** KiranaPulse never holds funds or underwrites loans. UPI deep links settle directly between customer/merchant or merchant/merchant bank accounts.
- **ACID Khata Ledger:** `khata_ledger` is append-only (no `UPDATE`/`DELETE` permissions for application roles). Balances are reconciled inside database transactions with row-level locks (`SELECT ... FOR UPDATE`).

## 4. API & Webhook Security
- Validate `X-Hub-Signature-256` HMAC headers on all Meta WhatsApp Cloud API webhook POST requests.
- Rate-limit `/api/v1/ingest/*` endpoints via Upstash Redis (e.g., 20 requests/min per shop) to prevent Gemini token abuse.
- Never expose `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or `WHATSAPP_ACCESS_TOKEN` to `apps/web` client bundles.
