package com.leetcode.problem.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.OffsetDateTime;

/**
 * Demand-driven backfill queue item populated on runtime visual_assets cache misses
 * for capped offline GPU batch generation.
 */
@Entity
@Table(name = "asset_backfill_queue")
public class AssetBackfillQueueItem {

    @Id
    @Column(name = "canonical_key", length = 255, nullable = false)
    private String canonicalKey;

    @Column(name = "prompt_description", nullable = false, columnDefinition = "TEXT")
    private String promptDescription;

    @Column(name = "requested_anchors_json", nullable = false, columnDefinition = "TEXT")
    private String requestedAnchorsJson = "[]";

    @Column(name = "miss_count", nullable = false)
    private int missCount = 1;

    @Column(name = "status", length = 24, nullable = false)
    private String status = "PENDING";

    @Column(name = "last_requested_at", nullable = false)
    private OffsetDateTime lastRequestedAt = OffsetDateTime.now();

    @Column(name = "leased_until")
    private OffsetDateTime leasedUntil;

    @Column(name = "worker_id", length = 128)
    private String workerId;

    @Column(name = "attempt_count", nullable = false)
    private int attemptCount = 0;

    @Column(name = "last_error", columnDefinition = "TEXT")
    private String lastError;

    @Column(name = "render_type", length = 16, nullable = false)
    private String renderType = "RASTER";

    @Column(name = "domain_tag", length = 64, nullable = false)
    private String domainTag = "general";

    @Column(name = "embedding_json", columnDefinition = "TEXT")
    private String embeddingJson;

    @Column(name = "pending_aliases_json", columnDefinition = "TEXT")
    private String pendingAliasesJson;

    public AssetBackfillQueueItem() {}

    public AssetBackfillQueueItem(String canonicalKey, String promptDescription, String requestedAnchorsJson) {
        this.canonicalKey = canonicalKey;
        this.promptDescription = promptDescription;
        this.requestedAnchorsJson = requestedAnchorsJson;
    }

    public String getCanonicalKey() { return canonicalKey; }
    public void setCanonicalKey(String canonicalKey) { this.canonicalKey = canonicalKey; }

    public String getPromptDescription() { return promptDescription; }
    public void setPromptDescription(String promptDescription) { this.promptDescription = promptDescription; }

    public String getRequestedAnchorsJson() { return requestedAnchorsJson; }
    public void setRequestedAnchorsJson(String requestedAnchorsJson) { this.requestedAnchorsJson = requestedAnchorsJson; }

    public int getMissCount() { return missCount; }
    public void setMissCount(int missCount) { this.missCount = missCount; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public OffsetDateTime getLastRequestedAt() { return lastRequestedAt; }
    public void setLastRequestedAt(OffsetDateTime lastRequestedAt) { this.lastRequestedAt = lastRequestedAt; }

    public OffsetDateTime getLeasedUntil() { return leasedUntil; }
    public void setLeasedUntil(OffsetDateTime leasedUntil) { this.leasedUntil = leasedUntil; }

    public String getWorkerId() { return workerId; }
    public void setWorkerId(String workerId) { this.workerId = workerId; }

    public int getAttemptCount() { return attemptCount; }
    public void setAttemptCount(int attemptCount) { this.attemptCount = attemptCount; }

    public String getLastError() { return lastError; }
    public void setLastError(String lastError) { this.lastError = lastError; }

    public String getRenderType() { return renderType; }
    public void setRenderType(String renderType) { this.renderType = renderType; }

    public String getDomainTag() { return domainTag; }
    public void setDomainTag(String domainTag) { this.domainTag = domainTag; }

    public String getEmbeddingJson() { return embeddingJson; }
    public void setEmbeddingJson(String embeddingJson) { this.embeddingJson = embeddingJson; }

    public String getPendingAliasesJson() { return pendingAliasesJson; }
    public void setPendingAliasesJson(String pendingAliasesJson) { this.pendingAliasesJson = pendingAliasesJson; }
}
