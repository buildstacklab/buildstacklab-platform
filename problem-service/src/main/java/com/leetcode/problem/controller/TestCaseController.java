package com.leetcode.problem.controller;

import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.service.TestCaseService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@CrossOrigin(origins = "*")
public class TestCaseController {
    private final TestCaseService testCaseService;

    public TestCaseController(TestCaseService testCaseService) {
        this.testCaseService = testCaseService;
    }

    @GetMapping("/api/problems/{problemId}/testcases")
    public ResponseEntity<List<TestCase>> getTestCasesByProblemId(@PathVariable String problemId) {
        return ResponseEntity.ok(testCaseService.getTestCasesByProblemId(problemId));
    }

    @GetMapping("/api/problems/{problemId}/testcases/samples")
    public ResponseEntity<List<TestCase>> getSampleTestCases(@PathVariable String problemId) {
        return ResponseEntity.ok(testCaseService.getSampleTestCases(problemId));
    }

    @PostMapping("/api/problems/{problemId}/testcases")
    public ResponseEntity<TestCase> addTestCase(@PathVariable String problemId, @RequestBody TestCase testCase) {
        TestCase created = testCaseService.addTestCase(problemId, testCase);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping("/api/testcases/{id}")
    public ResponseEntity<TestCase> getTestCaseById(@PathVariable String id) {
        return ResponseEntity.ok(testCaseService.getTestCaseById(id));
    }

    @PutMapping("/api/testcases/{id}")
    public ResponseEntity<TestCase> updateTestCase(@PathVariable String id, @RequestBody TestCase testCase) {
        return ResponseEntity.ok(testCaseService.updateTestCase(id, testCase));
    }

    @DeleteMapping("/api/testcases/{id}")
    public ResponseEntity<Void> deleteTestCase(@PathVariable String id) {
        testCaseService.deleteTestCase(id);
        return ResponseEntity.noContent().build();
    }
}
