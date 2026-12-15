-- Lease-based concurrent claiming for offline GPU backfill workers.
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS leased_until TIMESTAMP WITH TIME ZONE;
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS worker_id VARCHAR(128);
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS last_error TEXT;

CREATE INDEX IF NOT EXISTS idx_backfill_claimable
    ON asset_backfill_queue (miss_count DESC, last_requested_at DESC)
    WHERE status IN ('PENDING', 'PROCESSING') AND attempt_count < 3;
