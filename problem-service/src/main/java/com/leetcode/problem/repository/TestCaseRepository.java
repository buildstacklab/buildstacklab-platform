package com.leetcode.problem.repository;

import com.leetcode.problem.model.TestCase;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface TestCaseRepository extends JpaRepository<TestCase, String> {
    List<TestCase> findByProblemId(String problemId);
    List<TestCase> findByProblemIdAndIsSampleTrue(String problemId);
    void deleteByProblemId(String problemId);
}
