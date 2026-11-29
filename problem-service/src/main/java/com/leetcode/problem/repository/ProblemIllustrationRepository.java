package com.leetcode.problem.repository;

import com.leetcode.problem.model.ProblemIllustration;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ProblemIllustrationRepository extends JpaRepository<ProblemIllustration, String> {
    List<ProblemIllustration> findByProblemIdOrderByCreatedAtDesc(String problemId);
    Optional<ProblemIllustration> findByIdAndProblemId(String id, String problemId);
    void deleteByProblemId(String problemId);
}
