ALTER TABLE cached_svg_icons ADD COLUMN IF NOT EXISTS source_provider VARCHAR(32) NOT NULL DEFAULT 'iconify';
ALTER TABLE cached_svg_icons ADD COLUMN IF NOT EXISTS render_mode VARCHAR(16) NOT NULL DEFAULT 'STROKE_OPS';
ALTER TABLE cached_svg_icons ADD COLUMN IF NOT EXISTS color_mode VARCHAR(16) NOT NULL DEFAULT 'MONOCHROME';
ALTER TABLE cached_svg_icons ADD COLUMN IF NOT EXISTS license_spdx VARCHAR(32);
ALTER TABLE cached_svg_icons ADD COLUMN IF NOT EXISTS attribution_json TEXT;
ALTER TABLE cached_svg_icons ADD COLUMN IF NOT EXISTS keywords_text TEXT;

CREATE INDEX IF NOT EXISTS idx_cached_svg_icons_provider ON cached_svg_icons (source_provider);
