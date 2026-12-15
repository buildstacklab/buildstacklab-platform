-- 3-layer deduplication: O(1) alias table + queue coalescing metadata (H2).
ALTER TABLE visual_assets ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS domain_tag VARCHAR(64) NOT NULL DEFAULT 'general';
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS embedding_json TEXT;
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS pending_aliases_json TEXT;

CREATE TABLE IF NOT EXISTS visual_asset_aliases (
    alias_key VARCHAR(255) PRIMARY KEY,
    canonical_key VARCHAR(255) NOT NULL,
    source VARCHAR(24) NOT NULL DEFAULT 'SEMANTIC_AUTO',
    similarity_score DOUBLE PRECISION,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_visual_asset_aliases_canonical
    ON visual_asset_aliases (canonical_key);
