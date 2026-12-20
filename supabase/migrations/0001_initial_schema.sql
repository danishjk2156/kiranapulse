-- KiranaPulse: Initial PostgreSQL Schema (Supabase)
-- Task T1.2: Core tables, pg_trgm fuzzy matching, ACID Khata ledger, DPDP consents

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Shops (1 km cluster nodes)
CREATE TABLE IF NOT EXISTS shops (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text UNIQUE NOT NULL,
    name text NOT NULL,
    owner_name text NOT NULL,
    phone text UNIQUE NOT NULL,
    upi_vpa text NOT NULL,
    lat double precision NOT NULL,
    lng double precision NOT NULL,
    cluster_id uuid NOT NULL,
    trust_score integer NOT NULL DEFAULT 600 CHECK (trust_score BETWEEN 300 AND 900),
    reciprocity_ratio numeric(6,4) NOT NULL DEFAULT 1.0000,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shops_cluster_active ON shops (cluster_id, is_active);

-- 2. Master Indian FMCG SKU Catalogue
CREATE TABLE IF NOT EXISTS master_skus (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    canonical_name text NOT NULL,
    brand text NOT NULL DEFAULT '',
    category text NOT NULL,
    unit_size text NOT NULL,
    mrp numeric(10,2) NOT NULL CHECK (mrp >= 0),
    wholesale_est numeric(10,2) NOT NULL CHECK (wholesale_est >= 0),
    aliases text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_master_skus_canonical_trgm
    ON master_skus USING gin (canonical_name gin_trgm_ops);

-- 3. Shop Inventory
CREATE TABLE IF NOT EXISTS shop_inventory (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    sku_id uuid NOT NULL REFERENCES master_skus(id) ON DELETE CASCADE,
    stock_qty numeric(10,2) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    selling_price numeric(10,2) NOT NULL CHECK (selling_price >= 0),
    wholesale_cost numeric(10,2) NOT NULL CHECK (wholesale_cost >= 0),
    clear_slow_stock boolean NOT NULL DEFAULT false,
    is_published boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (shop_id, sku_id)
);

CREATE INDEX IF NOT EXISTS idx_shop_inventory_lookup
    ON shop_inventory (sku_id, is_published, stock_qty)
    WHERE is_published = true;

-- 4. Customers (Households)
CREATE TABLE IF NOT EXISTS customers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    phone text UNIQUE NOT NULL,
    address text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Orders
CREATE TABLE IF NOT EXISTS orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    selling_shop_id uuid NOT NULL REFERENCES shops(id),
    customer_id uuid NOT NULL REFERENCES customers(id),
    total_amount numeric(10,2) NOT NULL CHECK (total_amount >= 0),
    payment_mode text NOT NULL CHECK (payment_mode IN ('UPI', 'KHATA')),
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'RELAY_PENDING', 'CONFIRMED', 'DELIVERED')),
    whatsapp_receipt_sent boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_shop_created ON orders (selling_shop_id, created_at DESC);

-- 6. Order Items
CREATE TABLE IF NOT EXISTS order_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    sku_id uuid NOT NULL REFERENCES master_skus(id),
    qty numeric(10,2) NOT NULL CHECK (qty > 0),
    unit_price numeric(10,2) NOT NULL CHECK (unit_price >= 0),
    is_relayed boolean NOT NULL DEFAULT false
);

-- 7. Mesh Relays (80/20 Margin Split, Blind Customer Privacy)
CREATE TABLE IF NOT EXISTS mesh_relays (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_item_id uuid NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
    selling_shop_id uuid NOT NULL REFERENCES shops(id),
    supplying_shop_id uuid NOT NULL REFERENCES shops(id),
    sku_id uuid NOT NULL REFERENCES master_skus(id),
    qty numeric(10,2) NOT NULL CHECK (qty > 0),
    wholesale_cost numeric(10,2) NOT NULL CHECK (wholesale_cost >= 0),
    retail_margin numeric(10,2) NOT NULL,
    supplier_payout numeric(10,2) NOT NULL,
    seller_share numeric(10,2) NOT NULL,
    status text NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'ACCEPTED', 'PICKED_UP', 'SETTLED')),
    settlement_week date NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (selling_shop_id <> supplying_shop_id)
);

CREATE INDEX IF NOT EXISTS idx_mesh_relays_settlement
    ON mesh_relays (settlement_week, selling_shop_id, supplying_shop_id);
CREATE INDEX IF NOT EXISTS idx_mesh_relays_supplying
    ON mesh_relays (supplying_shop_id, status);

-- 8. Digital Khata Accounts
CREATE TABLE IF NOT EXISTS khata_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id uuid NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    credit_limit numeric(10,2) NOT NULL DEFAULT 2000.00 CHECK (credit_limit >= 0),
    current_balance numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (current_balance >= 0 AND current_balance <= credit_limit),
    UNIQUE (shop_id, customer_id)
);

-- 9. Append-Only ACID Khata Ledger
CREATE TABLE IF NOT EXISTS khata_ledger (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL REFERENCES khata_accounts(id) ON DELETE RESTRICT,
    order_id uuid REFERENCES orders(id) ON DELETE RESTRICT,
    entry_type text NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
    amount numeric(10,2) NOT NULL CHECK (amount > 0),
    upi_ref text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_khata_ledger_account
    ON khata_ledger (account_id, created_at DESC);

-- Enforce immutability of khata_ledger (append-only)
CREATE OR REPLACE FUNCTION prevent_khata_ledger_mutation()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'khata_ledger is append-only; UPDATE and DELETE are forbidden';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_khata_ledger_immutable ON khata_ledger;
CREATE TRIGGER trg_khata_ledger_immutable
    BEFORE UPDATE OR DELETE ON khata_ledger
    FOR EACH ROW EXECUTE FUNCTION prevent_khata_ledger_mutation();

-- 10. DPDP Act 2023 Consent Log
CREATE TABLE IF NOT EXISTS dpdp_consents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id uuid NOT NULL,
    subject_type text NOT NULL CHECK (subject_type IN ('MERCHANT', 'CUSTOMER')),
    purpose text NOT NULL,
    granted boolean NOT NULL,
    timestamp timestamptz NOT NULL DEFAULT now()
);

-- 11. Helper RPC for pg_trgm fuzzy SKU matching
CREATE OR REPLACE FUNCTION match_master_skus(query_text text, match_limit integer DEFAULT 5)
RETURNS TABLE (
    id uuid,
    canonical_name text,
    brand text,
    category text,
    unit_size text,
    mrp numeric,
    wholesale_est numeric,
    sim real
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        m.id,
        m.canonical_name,
        m.brand,
        m.category,
        m.unit_size,
        m.mrp,
        m.wholesale_est,
        similarity(m.canonical_name, query_text) AS sim
    FROM master_skus m
    WHERE similarity(m.canonical_name, query_text) > 0.35
       OR query_text ILIKE ANY (m.aliases)
    ORDER BY sim DESC
    LIMIT match_limit;
END;
$$ LANGUAGE plpgsql STABLE;
