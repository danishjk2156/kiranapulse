-- Fix P0 QA finding: allow creating standalone Mesh relay requests before order_item linkage
ALTER TABLE mesh_relays
    ALTER COLUMN order_item_id DROP NOT NULL;
