package com.leetcode.problem.repository;

import com.leetcode.problem.model.VisualAsset;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/**
 * Spring Data JPA repository for {@link VisualAsset} in PostgreSQL/H2.
 */
@Repository
public interface VisualAssetRepository extends JpaRepository<VisualAsset, String> {

    @Modifying
    @Transactional
    @Query("UPDATE VisualAsset v SET v.usageCount = v.usageCount + 1 WHERE v.canonicalKey = :key")
    void incrementUsageCount(@Param("key") String key);
}
