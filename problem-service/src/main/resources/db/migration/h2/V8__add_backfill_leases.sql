-- H2 mirror of V8 backfill lease columns.
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS leased_until TIMESTAMP WITH TIME ZONE;
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS worker_id VARCHAR(128);
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS last_error TEXT;

CREATE INDEX IF NOT EXISTS idx_backfill_claimable
    ON asset_backfill_queue (status, attempt_count, miss_count DESC, last_requested_at DESC);
