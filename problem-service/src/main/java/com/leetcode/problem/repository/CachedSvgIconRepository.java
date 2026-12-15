package com.leetcode.problem.repository;

import com.leetcode.problem.model.CachedSvgIcon;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/**
 * Spring Data JPA repository for {@link CachedSvgIcon}, backing the Tier-2
 * persistent SVG icon cache in PostgreSQL/H2.
 */
@Repository
public interface CachedSvgIconRepository extends JpaRepository<CachedSvgIcon, String> {

    Optional<CachedSvgIcon> findFirstByNormalizedQueryIgnoreCase(String normalizedQuery);

    List<CachedSvgIcon> findTop20ByKeywordsTextContainingIgnoreCase(String token);
}
