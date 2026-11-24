package com.leetcode.problem.repository;

import com.leetcode.problem.model.Submission;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface SubmissionRepository extends JpaRepository<Submission, String> {
    List<Submission> findByProblemIdOrderBySubmittedAtDesc(String problemId);
    List<Submission> findByProblemIdAndUserIdOrderBySubmittedAtDesc(String problemId, String userId);
    List<Submission> findAllByOrderBySubmittedAtDesc();
    List<Submission> findByUserIdOrderBySubmittedAtDesc(String userId);
    void deleteByProblemId(String problemId);
}
