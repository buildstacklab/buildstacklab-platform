package com.leetcode.problem.controller;

import com.leetcode.problem.dto.SubmissionResponse;
import com.leetcode.problem.dto.SubmitCodeRequest;
import com.leetcode.problem.dto.UserStatsDto;
import com.leetcode.problem.model.Submission;
import com.leetcode.problem.service.SubmissionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@CrossOrigin(origins = "*")
public class SubmissionController {
    private final SubmissionService submissionService;

    public SubmissionController(SubmissionService submissionService) {
        this.submissionService = submissionService;
    }

    @PostMapping("/api/submissions")
    public ResponseEntity<SubmissionResponse> submitCode(@Valid @RequestBody SubmitCodeRequest request) {
        SubmissionResponse response = submissionService.submitCode(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping("/api/submissions/{id}")
    public ResponseEntity<Submission> getSubmissionById(@PathVariable String id) {
        return ResponseEntity.ok(submissionService.getSubmissionById(id));
    }

    @GetMapping("/api/submissions")
    public ResponseEntity<List<Submission>> getAllSubmissions() {
        return ResponseEntity.ok(submissionService.getAllSubmissions());
    }

    @GetMapping("/api/problems/{problemId}/submissions")
    public ResponseEntity<List<Submission>> getSubmissionsByProblemId(
            @PathVariable String problemId,
            @RequestParam(required = false) String userId) {
        return ResponseEntity.ok(submissionService.getSubmissionsByProblemId(problemId, userId));
    }

    @GetMapping("/api/users/stats")
    public ResponseEntity<UserStatsDto> getUserStats(
            @RequestParam(required = false) String userId) {
        return ResponseEntity.ok(submissionService.getUserStats(userId));
    }

    @GetMapping("/api/users/{userId}/stats")
    public ResponseEntity<UserStatsDto> getUserStatsByPath(@PathVariable String userId) {
        return ResponseEntity.ok(submissionService.getUserStats(userId));
    }
}
