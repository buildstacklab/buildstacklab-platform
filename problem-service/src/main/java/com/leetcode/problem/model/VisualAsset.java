package com.leetcode.problem.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;

/**
 * Verified hero illustration metadata and 0..1000 grounded part anchor coordinates
 * served at $0 runtime generation cost.
 */
@Entity
@Table(name = "visual_assets")
public class VisualAsset {

    @Id
    @Column(name = "canonical_key", length = 255, nullable = false)
    private String canonicalKey;

    @Column(name = "domain_tag", length = 64, nullable = false)
    private String domainTag = "general";

    @Column(name = "source_type", length = 32, nullable = false)
    private String sourceType = "batch_lora_webp";

    @Column(name = "style_version", length = 32, nullable = false)
    private String styleVersion = "v1";

    @Column(name = "cdn_url", length = 512, nullable = false)
    private String cdnUrl;

    @Column(name = "anchors_json", nullable = false, columnDefinition = "TEXT")
    private String anchorsJson = "{}";

    @Column(name = "license_code", length = 32, nullable = false)
    private String licenseCode = "OWNED";

    @Column(name = "attribution_text", length = 255)
    private String attributionText;

    @Column(name = "embedding_json", columnDefinition = "TEXT")
    private String embeddingJson;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "usage_count", nullable = false)
    private long usageCount = 0;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();

    public VisualAsset() {}

    public VisualAsset(String canonicalKey, String cdnUrl, String anchorsJson) {
        this.canonicalKey = canonicalKey;
        this.cdnUrl = cdnUrl;
        this.anchorsJson = anchorsJson;
    }

    public String getCanonicalKey() { return canonicalKey; }
    public void setCanonicalKey(String canonicalKey) { this.canonicalKey = canonicalKey; }

    public String getDomainTag() { return domainTag; }
    public void setDomainTag(String domainTag) { this.domainTag = domainTag; }

    public String getSourceType() { return sourceType; }
    public void setSourceType(String sourceType) { this.sourceType = sourceType; }

    public String getStyleVersion() { return styleVersion; }
    public void setStyleVersion(String styleVersion) { this.styleVersion = styleVersion; }

    public String getCdnUrl() { return cdnUrl; }
    public void setCdnUrl(String cdnUrl) { this.cdnUrl = cdnUrl; }

    public String getAnchorsJson() { return anchorsJson; }
    public void setAnchorsJson(String anchorsJson) { this.anchorsJson = anchorsJson; }

    public String getLicenseCode() { return licenseCode; }
    public void setLicenseCode(String licenseCode) { this.licenseCode = licenseCode; }

    public String getAttributionText() { return attributionText; }
    public void setAttributionText(String attributionText) { this.attributionText = attributionText; }

    public String getEmbeddingJson() { return embeddingJson; }
    public void setEmbeddingJson(String embeddingJson) { this.embeddingJson = embeddingJson; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public long getUsageCount() { return usageCount; }
    public void setUsageCount(long usageCount) { this.usageCount = usageCount; }

    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
}
