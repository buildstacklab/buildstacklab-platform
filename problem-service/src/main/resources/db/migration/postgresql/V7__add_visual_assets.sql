-- Scalable Visual Asset Vault: stores pre-generated / open-license hero illustrations + grounded 0..1000 anchor coordinates,
-- plus a demand-driven backfill queue so runtime lesson generation never pays per-request image API fees.
CREATE TABLE IF NOT EXISTS visual_assets (
    canonical_key VARCHAR(255) PRIMARY KEY,
    domain_tag VARCHAR(64) NOT NULL DEFAULT 'general',
    source_type VARCHAR(32) NOT NULL DEFAULT 'batch_lora_webp',
    style_version VARCHAR(32) NOT NULL DEFAULT 'v1',
    cdn_url VARCHAR(512) NOT NULL,
    anchors_json TEXT NOT NULL,
    license_code VARCHAR(32) NOT NULL DEFAULT 'OWNED',
    attribution_text VARCHAR(255),
    embedding_json TEXT,
    usage_count BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS asset_backfill_queue (
    canonical_key VARCHAR(255) PRIMARY KEY,
    prompt_description TEXT NOT NULL,
    requested_anchors_json TEXT NOT NULL DEFAULT '[]',
    miss_count INTEGER NOT NULL DEFAULT 1,
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
    last_requested_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_asset_backfill_pending
    ON asset_backfill_queue (status, miss_count DESC, last_requested_at DESC);
