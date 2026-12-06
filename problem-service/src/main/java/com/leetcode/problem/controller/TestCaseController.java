package com.leetcode.problem.controller;

import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.service.AiProblemGeneratorService;
import com.leetcode.problem.service.TestCaseService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
public class TestCaseController {
    private final TestCaseService testCaseService;
    private final AiProblemGeneratorService aiProblemGeneratorService;

    public TestCaseController(TestCaseService testCaseService, AiProblemGeneratorService aiProblemGeneratorService) {
        this.testCaseService = testCaseService;
        this.aiProblemGeneratorService = aiProblemGeneratorService;
    }

    @GetMapping("/api/problems/{problemId}/testcases")
    @PreAuthorize("@accessPolicy.canReadProblem(#problemId)")
    public ResponseEntity<List<TestCase>> getTestCasesByProblemId(@PathVariable String problemId) {
        return ResponseEntity.ok(testCaseService.getTestCasesByProblemId(problemId));
    }

    @GetMapping("/api/problems/{problemId}/testcases/samples")
    @PreAuthorize("@accessPolicy.canReadProblem(#problemId)")
    public ResponseEntity<List<TestCase>> getSampleTestCases(@PathVariable String problemId) {
        return ResponseEntity.ok(testCaseService.getSampleTestCases(problemId));
    }

    @PostMapping("/api/problems/{problemId}/testcases")
    @PreAuthorize("@accessPolicy.canManageProblem(#problemId)")
    public ResponseEntity<TestCase> addTestCase(@PathVariable String problemId, @RequestBody TestCase testCase) {
        TestCase created = testCaseService.addTestCase(problemId, testCase);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/api/problems/{problemId}/testcases/regenerate")
    @PreAuthorize("@accessPolicy.canManageProblem(#problemId)")
    public ResponseEntity<List<TestCase>> regenerateTestCases(@PathVariable String problemId) {
        List<TestCase> regenerated = aiProblemGeneratorService.regenerateTestCasesForProblem(problemId);
        return ResponseEntity.ok(regenerated);
    }

    @GetMapping("/api/testcases/{id}")
    @PreAuthorize("@accessPolicy.canReadTestCase(#id)")
    public ResponseEntity<TestCase> getTestCaseById(@PathVariable String id) {
        return ResponseEntity.ok(testCaseService.getTestCaseById(id));
    }

    @PutMapping("/api/testcases/{id}")
    @PreAuthorize("@accessPolicy.canManageTestCase(#id)")
    public ResponseEntity<TestCase> updateTestCase(@PathVariable String id, @RequestBody TestCase testCase) {
        return ResponseEntity.ok(testCaseService.updateTestCase(id, testCase));
    }

    @DeleteMapping("/api/testcases/{id}")
    @PreAuthorize("@accessPolicy.canManageTestCase(#id)")
    public ResponseEntity<Void> deleteTestCase(@PathVariable String id) {
        testCaseService.deleteTestCase(id);
        return ResponseEntity.noContent().build();
    }
}
