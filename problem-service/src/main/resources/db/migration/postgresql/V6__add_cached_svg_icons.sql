-- Tier-2 persistent cache for SVG icons fetched from Iconify so they survive server/container restarts and load at 0 ms.
CREATE TABLE IF NOT EXISTS cached_svg_icons (
    query_key VARCHAR(128) PRIMARY KEY,
    normalized_query VARCHAR(255) NOT NULL,
    svg_xml TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
