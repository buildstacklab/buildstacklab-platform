package com.leetcode.problem.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;

/**
 * Persistent PostgreSQL/H2 cache entry storing raw SVG XML fetched from Iconify
 * so resolved subject icons survive server/container restarts with zero repeat API calls.
 */
@Entity
@Table(name = "cached_svg_icons")
public class CachedSvgIcon {

    @Id
    @Column(name = "query_key", length = 128, nullable = false)
    private String queryKey;

    @Column(name = "normalized_query", length = 255, nullable = false)
    private String normalizedQuery;

    @Column(name = "svg_xml", nullable = false, columnDefinition = "TEXT")
    private String svgXml;

    @Column(name = "source_provider", length = 32, nullable = false)
    private String sourceProvider = "iconify";

    @Column(name = "render_mode", length = 16, nullable = false)
    private String renderMode = "STROKE_OPS";

    @Column(name = "color_mode", length = 16, nullable = false)
    private String colorMode = "MONOCHROME";

    @Column(name = "license_spdx", length = 32)
    private String licenseSpdx;

    @Column(name = "attribution_json", columnDefinition = "TEXT")
    private String attributionJson;

    @Column(name = "keywords_text", columnDefinition = "TEXT")
    private String keywordsText;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();

    public CachedSvgIcon() {}

    public CachedSvgIcon(String queryKey, String normalizedQuery, String svgXml) {
        this.queryKey = queryKey;
        this.normalizedQuery = normalizedQuery;
        this.svgXml = svgXml;
        this.createdAt = OffsetDateTime.now();
    }

    public String getQueryKey() { return queryKey; }
    public void setQueryKey(String queryKey) { this.queryKey = queryKey; }

    public String getNormalizedQuery() { return normalizedQuery; }
    public void setNormalizedQuery(String normalizedQuery) { this.normalizedQuery = normalizedQuery; }

    public String getSvgXml() { return svgXml; }
    public void setSvgXml(String svgXml) { this.svgXml = svgXml; }

    public String getSourceProvider() { return sourceProvider; }
    public void setSourceProvider(String sourceProvider) { this.sourceProvider = sourceProvider; }

    public String getRenderMode() { return renderMode; }
    public void setRenderMode(String renderMode) { this.renderMode = renderMode; }

    public String getColorMode() { return colorMode; }
    public void setColorMode(String colorMode) { this.colorMode = colorMode; }

    public String getLicenseSpdx() { return licenseSpdx; }
    public void setLicenseSpdx(String licenseSpdx) { this.licenseSpdx = licenseSpdx; }

    public String getAttributionJson() { return attributionJson; }
    public void setAttributionJson(String attributionJson) { this.attributionJson = attributionJson; }

    public String getKeywordsText() { return keywordsText; }
    public void setKeywordsText(String keywordsText) { this.keywordsText = keywordsText; }

    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
