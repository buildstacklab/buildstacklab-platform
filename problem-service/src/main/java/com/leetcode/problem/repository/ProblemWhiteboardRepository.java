package com.leetcode.problem.repository;

import com.leetcode.problem.model.ProblemWhiteboard;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ProblemWhiteboardRepository extends JpaRepository<ProblemWhiteboard, String> {
    Optional<ProblemWhiteboard> findByUserIdAndProblemId(String userId, String problemId);
    Optional<ProblemWhiteboard> findByShareTokenAndIsPublicTrue(String shareToken);
    List<ProblemWhiteboard> findByProblemIdOrderByUpdatedAtDesc(String problemId);
    List<ProblemWhiteboard> findByUserIdOrderByUpdatedAtDesc(String userId);
    void deleteByUserIdAndProblemId(String userId, String problemId);
    void deleteByProblemId(String problemId);
}
