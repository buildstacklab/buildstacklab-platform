package com.leetcode.problem.controller;

import com.leetcode.problem.dto.CodeDraftDto;
import com.leetcode.problem.dto.CodeDraftRequest;
import com.leetcode.problem.dto.ProblemWhiteboardDto;
import com.leetcode.problem.dto.ProblemWhiteboardRequest;
import com.leetcode.problem.dto.RunCodeRequest;
import com.leetcode.problem.dto.RunCodeResponse;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.service.CodeDraftService;
import com.leetcode.problem.service.ProblemService;
import com.leetcode.problem.service.ProblemWhiteboardService;
import com.leetcode.problem.service.UserProblemTagService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/problems")
@CrossOrigin(origins = "*")
public class ProblemController {
    private final ProblemService problemService;
    private final CodeDraftService codeDraftService;
    private final ProblemWhiteboardService problemWhiteboardService;
    private final UserProblemTagService userProblemTagService;

    public ProblemController(
            ProblemService problemService,
            CodeDraftService codeDraftService,
            ProblemWhiteboardService problemWhiteboardService,
            UserProblemTagService userProblemTagService) {
        this.problemService = problemService;
        this.codeDraftService = codeDraftService;
        this.problemWhiteboardService = problemWhiteboardService;
        this.userProblemTagService = userProblemTagService;
    }

    @GetMapping
    public ResponseEntity<List<Problem>> getAllProblems(
            @RequestParam(required = false) String difficulty,
            @RequestParam(required = false) String tag,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String track,
            @RequestParam(required = false) String courseId) {
        return ResponseEntity.ok(problemService.getAllProblems(difficulty, tag, search, track, courseId));
    }

    @GetMapping("/track/{track}")
    public ResponseEntity<List<Problem>> getProblemsByTrack(@PathVariable String track) {
        return ResponseEntity.ok(problemService.getProblemsByTrack(track));
    }

    /**
     * Per-user System & Custom Problem Tag Endpoints (Persisted in SQL DB & Backblaze B2 Cloud)
     */
    @GetMapping("/tags")
    public ResponseEntity<Map<String, Object>> getAllUserTags() {
        return ResponseEntity.ok(userProblemTagService.getAllUserTags());
    }

    @PutMapping("/{id}/tags")
    public ResponseEntity<Map<String, Object>> setProblemTag(
            @PathVariable String id,
            @RequestBody Map<String, Object> body) {
        String tag = body != null && body.get("tag") != null ? body.get("tag").toString() : "";
        boolean enabled = body == null || !body.containsKey("enabled") || Boolean.TRUE.equals(body.get("enabled"));
        return ResponseEntity.ok(userProblemTagService.setTag(id, tag, enabled));
    }

    @PostMapping("/{id}/tags/toggle")
    public ResponseEntity<Map<String, Object>> toggleProblemTag(
            @PathVariable String id,
            @RequestBody Map<String, Object> body) {
        String tag = body != null && body.get("tag") != null ? body.get("tag").toString() : "";
        return ResponseEntity.ok(userProblemTagService.toggleTag(id, tag));
    }

    @DeleteMapping("/tags")
    public ResponseEntity<Map<String, Object>> deleteUserTagGlobally(@RequestParam String tag) {
        return ResponseEntity.ok(userProblemTagService.deleteUserTagGlobally(tag));
    }

    /**
     * Per-user Revisit Tag Endpoints (Persisted in SQL DB & Backblaze B2 Cloud)
     */
    @GetMapping("/revisit")
    public ResponseEntity<List<String>> getRevisitProblemIds() {
        return ResponseEntity.ok(userProblemTagService.getRevisitProblemIds());
    }

    @PutMapping("/{id}/revisit")
    public ResponseEntity<Map<String, Object>> setProblemRevisit(
            @PathVariable String id,
            @RequestBody Map<String, Object> body) {
        boolean revisit = body != null && Boolean.TRUE.equals(body.get("revisit"));
        return ResponseEntity.ok(userProblemTagService.setRevisit(id, revisit));
    }

    @PostMapping("/{id}/revisit/toggle")
    public ResponseEntity<Map<String, Object>> toggleProblemRevisit(@PathVariable String id) {
        return ResponseEntity.ok(userProblemTagService.toggleRevisit(id));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Problem> getProblemById(@PathVariable String id) {
        return ResponseEntity.ok(problemService.getProblemById(id));
    }

    @GetMapping("/{id}/game-intuition")
    public ResponseEntity<String> getGameIntuition(@PathVariable String id) {
        Problem problem = problemService.getProblemById(id);
        String intuition = problem.getGameIntuition();
        if (intuition == null || intuition.isBlank()) {
            intuition = problemService.regenerateGameIntuition(id);
        }
        return ResponseEntity.ok()
                .header(org.springframework.http.HttpHeaders.CONTENT_TYPE, org.springframework.http.MediaType.APPLICATION_JSON_VALUE)
                .body(intuition != null ? intuition : "{}");
    }

    @PostMapping("/{id}/game-intuition/regenerate")
    public ResponseEntity<String> regenerateGameIntuition(@PathVariable String id) {
        String intuition = problemService.regenerateGameIntuition(id);
        return ResponseEntity.ok()
                .header(org.springframework.http.HttpHeaders.CONTENT_TYPE, org.springframework.http.MediaType.APPLICATION_JSON_VALUE)
                .body(intuition != null ? intuition : "{}");
    }

    @PostMapping
    public ResponseEntity<Problem> createProblem(@RequestBody Problem problem) {
        Problem created = problemService.createProblem(problem);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/{id}")
    public ResponseEntity<Problem> updateProblem(@PathVariable String id, @RequestBody Problem problem) {
        return ResponseEntity.ok(problemService.updateProblem(id, problem));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteProblem(@PathVariable String id) {
        problemService.deleteProblem(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * Run Code Endpoint:
     * Evaluates code ONLY against sample test cases.
     * Does NOT write to the submissions table in SQL.
     */
    @PostMapping("/{id}/run")
    public ResponseEntity<RunCodeResponse> runCode(
            @PathVariable String id,
            @Valid @RequestBody RunCodeRequest request) {
        RunCodeResponse response = problemService.runCode(id, request);
        return ResponseEntity.ok(response);
    }

    /**
     * Cloud Code Draft Endpoints (Multi-device / Incognito persistence)
     */
    @PutMapping("/{id}/draft")
    public ResponseEntity<CodeDraftDto> saveDraft(
            @PathVariable String id,
            @RequestBody CodeDraftRequest request) {
        CodeDraftDto saved = codeDraftService.saveDraft(id, request);
        return ResponseEntity.ok(saved);
    }

    @GetMapping("/{id}/draft")
    public ResponseEntity<CodeDraftDto> getDraft(
            @PathVariable String id,
            @RequestParam(required = false, defaultValue = "Java") String language) {
        return codeDraftService.getDraft(id, language)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.noContent().build());
    }

    @DeleteMapping("/{id}/draft")
    public ResponseEntity<Void> deleteDraft(
            @PathVariable String id,
            @RequestParam(required = false, defaultValue = "Java") String language) {
        codeDraftService.deleteDraft(id, language);
        return ResponseEntity.noContent().build();
    }

    /**
     * Touchpad / Handwritten Notes Whiteboard Endpoints (Persisted in DB per user/problem)
     */
    @PutMapping("/{id}/whiteboard")
    public ResponseEntity<ProblemWhiteboardDto> saveWhiteboard(
            @PathVariable String id,
            @RequestBody ProblemWhiteboardRequest request) {
        ProblemWhiteboardDto saved = problemWhiteboardService.saveWhiteboard(id, request);
        return ResponseEntity.ok(saved);
    }

    @GetMapping("/{id}/whiteboard")
    public ResponseEntity<ProblemWhiteboardDto> getWhiteboard(@PathVariable String id) {
        return problemWhiteboardService.getWhiteboard(id)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.noContent().build());
    }

    @GetMapping("/whiteboard/all")
    public ResponseEntity<List<ProblemWhiteboardDto>> getAllWhiteboards() {
        return ResponseEntity.ok(problemWhiteboardService.getAllWhiteboards());
    }

    @DeleteMapping("/{id}/whiteboard")
    public ResponseEntity<Void> deleteWhiteboard(@PathVariable String id) {
        problemWhiteboardService.deleteWhiteboard(id);
        return ResponseEntity.noContent().build();
    }
}
