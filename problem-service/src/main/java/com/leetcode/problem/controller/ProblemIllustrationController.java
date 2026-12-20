package com.leetcode.problem.controller;

import com.leetcode.problem.dto.ProblemIllustrationDto;
import com.leetcode.problem.dto.TitleUpdateRequest;
import com.leetcode.problem.service.ProblemIllustrationService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;

@RestController
@RequestMapping("/api/problems/{problemId}/illustrations")
@PreAuthorize("@accessPolicy.canReadProblem(#problemId)")
public class ProblemIllustrationController {

    private final ProblemIllustrationService illustrationService;

    public ProblemIllustrationController(ProblemIllustrationService illustrationService) {
        this.illustrationService = illustrationService;
    }

    @GetMapping
    public ResponseEntity<List<ProblemIllustrationDto>> getIllustrations(@PathVariable String problemId) {
        return ResponseEntity.ok(illustrationService.getIllustrations(problemId));
    }

    public record ImportUrlRequest(String url, String title) {}

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ProblemIllustrationDto> uploadIllustration(
            @PathVariable String problemId,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "title", required = false) String title) throws IOException {
        ProblemIllustrationDto uploaded = illustrationService.uploadIllustration(problemId, file, title);
        return ResponseEntity.status(HttpStatus.CREATED).body(uploaded);
    }

    @PostMapping(value = "/from-url", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<ProblemIllustrationDto> importIllustrationFromUrl(
            @PathVariable String problemId,
            @RequestBody ImportUrlRequest body) throws IOException {
        ProblemIllustrationDto uploaded = illustrationService.importPdfFromUrl(
                problemId,
                body != null ? body.url() : null,
                body != null ? body.title() : null
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(uploaded);
    }

    @GetMapping("/{illustrationId}/raw")
    public ResponseEntity<byte[]> getRawIllustration(
            @PathVariable String problemId,
            @PathVariable String illustrationId) {
        byte[] bytes = illustrationService.getIllustrationRawBytes(problemId, illustrationId);
        ProblemIllustrationDto dto = illustrationService.getIllustrationById(problemId, illustrationId).orElse(null);

        String contentType = (dto != null && dto.getContentType() != null)
                ? dto.getContentType()
                : MediaType.APPLICATION_OCTET_STREAM_VALUE;
        String safeName = (dto != null && dto.getFilename() != null && !dto.getFilename().isBlank())
                ? dto.getFilename().replaceAll("[^a-zA-Z0-9._-]", "_")
                : illustrationId;

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, contentType)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + safeName + "\"")
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "public, max-age=86400")
                .body(bytes);
    }

    @PatchMapping("/{illustrationId}")
    public ResponseEntity<ProblemIllustrationDto> updateTitle(
            @PathVariable String problemId,
            @PathVariable String illustrationId,
            @RequestBody TitleUpdateRequest body) {
        String newTitle = body != null ? body.getTitle() : null;
        ProblemIllustrationDto updated = illustrationService.updateTitle(problemId, illustrationId, newTitle);
        return ResponseEntity.ok(updated);
    }

    @DeleteMapping("/{illustrationId}")
    public ResponseEntity<Void> deleteIllustration(
            @PathVariable String problemId,
            @PathVariable String illustrationId) {
        illustrationService.deleteIllustration(problemId, illustrationId);
        return ResponseEntity.noContent().build();
    }
}
