package com.leetcode.problem.repository;

import com.leetcode.problem.model.AssetBackfillQueueItem;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.time.OffsetDateTime;
import java.util.List;

/**
 * Spring Data JPA repository for {@link AssetBackfillQueueItem}, ordered by highest demand.
 */
@Repository
public interface AssetBackfillQueueRepository extends JpaRepository<AssetBackfillQueueItem, String> {

    @Query("SELECT q FROM AssetBackfillQueueItem q WHERE q.status = 'PENDING' ORDER BY q.missCount DESC, q.lastRequestedAt DESC")
    List<AssetBackfillQueueItem> findTopPending(Pageable pageable);

    @Query("SELECT q FROM AssetBackfillQueueItem q WHERE (q.status = 'PENDING' OR (q.status = 'PROCESSING' AND q.leasedUntil < :now)) AND q.attemptCount < 3 ORDER BY q.missCount DESC, q.lastRequestedAt DESC")
    List<AssetBackfillQueueItem> findClaimable(@org.springframework.data.repository.query.Param("now") OffsetDateTime now, Pageable pageable);

    @Query("SELECT q FROM AssetBackfillQueueItem q WHERE q.renderType = :renderType AND (q.status = 'PENDING' OR (q.status = 'PROCESSING' AND q.leasedUntil < :now)) AND q.attemptCount < 3 ORDER BY q.missCount DESC, q.lastRequestedAt DESC")
    List<AssetBackfillQueueItem> findClaimableByRenderType(
            @org.springframework.data.repository.query.Param("renderType") String renderType,
            @org.springframework.data.repository.query.Param("now") OffsetDateTime now,
            Pageable pageable);
}
