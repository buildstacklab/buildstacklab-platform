ALTER TABLE asset_backfill_queue ADD COLUMN IF NOT EXISTS render_type VARCHAR(16) NOT NULL DEFAULT 'RASTER';
CREATE INDEX IF NOT EXISTS idx_asset_backfill_render_type_status ON asset_backfill_queue (render_type, status);
