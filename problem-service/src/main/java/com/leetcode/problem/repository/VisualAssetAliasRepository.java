package com.leetcode.problem.repository;

import com.leetcode.problem.model.VisualAssetAlias;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface VisualAssetAliasRepository extends JpaRepository<VisualAssetAlias, String> {
}
