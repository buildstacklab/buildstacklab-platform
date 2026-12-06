package com.leetcode.problem.controller;

import com.leetcode.problem.dto.CodeDraftDto;
import com.leetcode.problem.dto.CodeDraftRequest;
import com.leetcode.problem.dto.GameIntuitionDto;
import com.leetcode.problem.dto.ProblemTagRequest;
import com.leetcode.problem.dto.ProblemWhiteboardDto;
import com.leetcode.problem.dto.ProblemWhiteboardRequest;
import com.leetcode.problem.dto.RunCodeRequest;
import com.leetcode.problem.dto.RunCodeResponse;
import com.leetcode.problem.dto.UserTagsSnapshotDto;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.service.CodeDraftService;
import com.leetcode.problem.service.ProblemService;
import com.leetcode.problem.service.ProblemWhiteboardService;
import com.leetcode.problem.service.UserProblemTagService;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/problems")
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
    public ResponseEntity<UserTagsSnapshotDto> getAllUserTags() {
        return ResponseEntity.ok(userProblemTagService.getAllUserTags());
    }

    @PutMapping("/{id}/tags")
    public ResponseEntity<UserTagsSnapshotDto> setProblemTag(
            @PathVariable String id,
            @RequestBody ProblemTagRequest body) {
        String tag = body != null && body.getTag() != null ? body.getTag() : "";
        boolean enabled = body == null || body.getEnabled() == null || Boolean.TRUE.equals(body.getEnabled());
        return ResponseEntity.ok(userProblemTagService.setTag(id, tag, enabled));
    }

    @PostMapping("/{id}/tags/toggle")
    public ResponseEntity<UserTagsSnapshotDto> toggleProblemTag(
            @PathVariable String id,
            @RequestBody ProblemTagRequest body) {
        String tag = body != null && body.getTag() != null ? body.getTag() : "";
        return ResponseEntity.ok(userProblemTagService.toggleTag(id, tag));
    }

    @DeleteMapping("/tags")
    public ResponseEntity<UserTagsSnapshotDto> deleteUserTagGlobally(@RequestParam String tag) {
        return ResponseEntity.ok(userProblemTagService.deleteUserTagGlobally(tag));
    }

    @GetMapping("/{id}")
    @PreAuthorize("@accessPolicy.canReadProblem(#id)")
    public ResponseEntity<Problem> getProblemById(@PathVariable String id) {
        return ResponseEntity.ok(problemService.getProblemById(id));
    }

    @GetMapping("/{id}/game-intuition")
    @PreAuthorize("@accessPolicy.canReadProblem(#id)")
    public ResponseEntity<GameIntuitionDto> getGameIntuition(@PathVariable String id) {
        return ResponseEntity.ok(problemService.getGameIntuitionDto(id));
    }

    @PostMapping("/{id}/game-intuition/regenerate")
    @PreAuthorize("@accessPolicy.canManageProblem(#id)")
    public ResponseEntity<GameIntuitionDto> regenerateGameIntuition(@PathVariable String id) {
        return ResponseEntity.ok(problemService.regenerateGameIntuitionDto(id));
    }

    @PostMapping
    @PreAuthorize("@accessPolicy.canCreateProblemInCourse(#problem?.courseId)")
    public ResponseEntity<Problem> createProblem(@RequestBody Problem problem) {
        Problem created = problemService.createProblem(problem);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/{id}")
    @PreAuthorize("@accessPolicy.canManageProblem(#id)")
    public ResponseEntity<Problem> updateProblem(@PathVariable String id, @RequestBody Problem problem) {
        return ResponseEntity.ok(problemService.updateProblem(id, problem));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("@accessPolicy.canManageProblem(#id)")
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
    @PreAuthorize("@accessPolicy.canReadProblem(#id)")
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

    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Saved code draft found"),
            @ApiResponse(responseCode = "204", description = "No draft saved yet", content = @Content)
    })
    @GetMapping("/{id}/draft")
    public ResponseEntity<CodeDraftDto> getDraft(
            @PathVariable String id,
            @RequestParam(required = false) String language) {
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

    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Saved whiteboard found"),
            @ApiResponse(responseCode = "204", description = "No whiteboard saved yet", content = @Content)
    })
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
