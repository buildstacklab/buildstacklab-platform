package com.leetcode.problem.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.service.SvgStrokeLibraryService;
import com.leetcode.problem.service.VisualAssetService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.Map;

/**
 * Internal GPU batch worker endpoints protected by {@link com.leetcode.problem.security.AssetWorkerAuthFilter}
 * under {@code /api/internal/asset-worker/**}.
 */
@RestController
@RequestMapping("/api/internal/asset-worker")
public class AssetWorkerController {

    public record ClaimRequest(String workerId, Integer limit, Integer leaseSeconds, String renderType) {}

    public record FailRequest(String error) {}

    private final VisualAssetService visualAssetService;
    private final SvgStrokeLibraryService svgStrokeLibraryService;
    private final ObjectMapper objectMapper;

    public AssetWorkerController(VisualAssetService visualAssetService, ObjectMapper objectMapper) {
        this(visualAssetService, null, objectMapper);
    }

    @Autowired
    public AssetWorkerController(
            VisualAssetService visualAssetService,
            @Autowired(required = false) SvgStrokeLibraryService svgStrokeLibraryService,
            ObjectMapper objectMapper) {
        this.visualAssetService = visualAssetService;
        this.svgStrokeLibraryService = svgStrokeLibraryService;
        this.objectMapper = objectMapper;
    }

    @PostMapping(value = "/backfill-queue/claim", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<List<VisualAssetService.ClaimedBackfillJob>> claimBackfillJobs(
            @RequestBody(required = false) ClaimRequest request) {
        String workerId = request != null ? request.workerId() : "worker";
        int limit = request != null && request.limit() != null ? request.limit() : 100;
        int leaseSeconds = request != null && request.leaseSeconds() != null ? request.leaseSeconds() : 1800;
        String renderType = request != null ? request.renderType() : null;
        return ResponseEntity.ok(visualAssetService.claimPendingBackfill(workerId, limit, leaseSeconds, renderType));
    }

    @PostMapping(value = "/backfill-queue/{canonicalKey}/fail", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, String>> failBackfillJob(
            @PathVariable String canonicalKey,
            @RequestBody(required = false) FailRequest request) {
        visualAssetService.markBackfillFailed(canonicalKey, request != null ? request.error() : "worker_failed");
        return ResponseEntity.ok(Map.of("status", "recorded"));
    }

    @PostMapping(value = "/register", consumes = MediaType.MULTIPART_FORM_DATA_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<VisualAssetService.ResolvedHeroAsset> registerAsset(
            @RequestPart("file") MultipartFile file,
            @RequestPart("metadata") String metadataJson) throws IOException {
        VisualAssetService.RegisterAssetMetadata meta =
                objectMapper.readValue(metadataJson, VisualAssetService.RegisterAssetMetadata.class);
        VisualAssetService.ResolvedHeroAsset saved = visualAssetService.registerUploadedAsset(file.getBytes(), meta);
        return ResponseEntity.ok(saved);
    }

    @PostMapping(value = "/stamps/import", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Integer>> importStamps(
            @RequestBody List<SvgStrokeLibraryService.StampImportRequest> stamps) {
        int count = svgStrokeLibraryService != null ? svgStrokeLibraryService.importStamps(stamps) : 0;
        return ResponseEntity.ok(Map.of("imported", count));
    }
}
