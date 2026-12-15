package com.leetcode.problem.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;

/**
 * Flat O(1) alias mapping ({@code aliasKey -> canonicalKey}) with provenance tracking
 * so confirmed phrasing variants resolve without duplicate asset generation.
 */
@Entity
@Table(name = "visual_asset_aliases")
public class VisualAssetAlias {

    @Id
    @Column(name = "alias_key", length = 255, nullable = false)
    private String aliasKey;

    @Column(name = "canonical_key", length = 255, nullable = false)
    private String canonicalKey;

    @Column(name = "source", length = 24, nullable = false)
    private String source = "SEMANTIC_AUTO";

    @Column(name = "similarity_score")
    private Double similarityScore;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt = OffsetDateTime.now();

    public VisualAssetAlias() {}

    public VisualAssetAlias(String aliasKey, String canonicalKey, String source, Double similarityScore) {
        this.aliasKey = aliasKey;
        this.canonicalKey = canonicalKey;
        this.source = source;
        this.similarityScore = similarityScore;
    }

    public String getAliasKey() { return aliasKey; }
    public void setAliasKey(String aliasKey) { this.aliasKey = aliasKey; }

    public String getCanonicalKey() { return canonicalKey; }
    public void setCanonicalKey(String canonicalKey) { this.canonicalKey = canonicalKey; }

    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }

    public Double getSimilarityScore() { return similarityScore; }
    public void setSimilarityScore(Double similarityScore) { this.similarityScore = similarityScore; }

    public OffsetDateTime getCreatedAt() { return createdAt; }
}
