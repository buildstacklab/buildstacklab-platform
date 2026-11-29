package com.leetcode.problem.service;

import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.TestCaseRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;

@Service
@Transactional
public class TestCaseService {
    private final TestCaseRepository testCaseRepository;
    private final ProblemRepository problemRepository;

    public TestCaseService(TestCaseRepository testCaseRepository, ProblemRepository problemRepository) {
        this.testCaseRepository = testCaseRepository;
        this.problemRepository = problemRepository;
    }

    @Transactional(readOnly = true)
    public List<TestCase> getTestCasesByProblemId(String problemId) {
        // Verify problem exists
        problemRepository.findById(problemId)
                .orElseThrow(() -> new NoSuchElementException("Problem not found with id: " + problemId));
        return testCaseRepository.findByProblemId(problemId);
    }

    @Transactional(readOnly = true)
    public List<TestCase> getSampleTestCases(String problemId) {
        return testCaseRepository.findByProblemIdAndIsSampleTrue(problemId);
    }

    @Transactional(readOnly = true)
    public TestCase getTestCaseById(String id) {
        return testCaseRepository.findById(id)
                .orElseThrow(() -> new NoSuchElementException("TestCase not found with id: " + id));
    }

    public TestCase addTestCase(String problemId, TestCase testCase) {
        Problem problem = problemRepository.findById(problemId)
                .orElseThrow(() -> new NoSuchElementException("Problem not found with id: " + problemId));

        testCase.setProblemId(problemId);
        if (testCase.getId() == null || testCase.getId().isBlank()) {
            testCase.setId("tc_" + problemId + "_" + (testCaseRepository.count() + 1));
        }
        TestCase saved = testCaseRepository.save(testCase);

        // Attach testcase ID to problem
        if (!problem.getTestCaseIds().contains(saved.getId())) {
            problem.getTestCaseIds().add(saved.getId());
            problemRepository.save(problem);
        }

        return saved;
    }

    public TestCase updateTestCase(String id, TestCase updated) {
        TestCase existing = getTestCaseById(id);
        if (updated.getInput() != null) existing.setInput(updated.getInput());
        if (updated.getExpectedOutput() != null) existing.setExpectedOutput(updated.getExpectedOutput());
        if (updated.getExplanation() != null) existing.setExplanation(updated.getExplanation());
        existing.setSample(updated.isSample());
        return testCaseRepository.save(existing);
    }

    public boolean deleteTestCase(String id) {
        TestCase tc = testCaseRepository.findById(id).orElse(null);
        if (tc != null) {
            Problem p = problemRepository.findById(tc.getProblemId()).orElse(null);
            if (p != null) {
                p.getTestCaseIds().remove(id);
                problemRepository.save(p);
            }
            testCaseRepository.deleteById(id);
            return true;
        }
        return false;
    }

    public void deleteAllTestCasesForProblem(String problemId) {
        testCaseRepository.deleteByProblemId(problemId);
        problemRepository.findById(problemId).ifPresent(p -> {
            p.getTestCaseIds().clear();
            problemRepository.save(p);
        });
    }
}
