package com.leetcode.problem.service;

import com.leetcode.problem.dto.ProblemWhiteboardDto;
import com.leetcode.problem.dto.ProblemWhiteboardRequest;
import com.leetcode.problem.model.ProblemWhiteboard;
import com.leetcode.problem.repository.ProblemWhiteboardRepository;
import com.leetcode.problem.security.SecurityUtils;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

@Service
@Transactional
public class ProblemWhiteboardService {

    private static final Logger log = LoggerFactory.getLogger(ProblemWhiteboardService.class);

    private final ProblemWhiteboardRepository whiteboardRepository;
    private final CloudStorageService cloudStorageService;

    public ProblemWhiteboardService(ProblemWhiteboardRepository whiteboardRepository,
                                  CloudStorageService cloudStorageService) {
        this.whiteboardRepository = whiteboardRepository;
        this.cloudStorageService = cloudStorageService;
    }

    @PostConstruct
    public void syncExistingWhiteboardsToCloud() {
        if (cloudStorageService != null && cloudStorageService.isConfigured()) {
            CompletableFuture.runAsync(() -> {
                try {
                    List<ProblemWhiteboard> all = whiteboardRepository.findAll();
                    log.info("ProblemWhiteboardService: Starting background sync of {} whiteboard records to Backblaze B2 cloud storage", all.size());
                    for (ProblemWhiteboard wb : all) {
                        if (wb.getData() != null && !wb.getData().isBlank()) {
                            String s3Key = "whiteboards/" + wb.getUserId() + "/" + wb.getProblemId() + ".json";
                            cloudStorageService.uploadFile(s3Key, wb.getData().getBytes(StandardCharsets.UTF_8), "application/json");
                            String s3ProblemKey = "whiteboards/by-problem/" + wb.getProblemId() + ".json";
                            cloudStorageService.uploadFile(s3ProblemKey, wb.getData().getBytes(StandardCharsets.UTF_8), "application/json");
                            if (wb.getProblemId() != null && wb.getProblemId().startsWith("doc_")) {
                                String s3DocKey = "whiteboards/by-document/" + wb.getProblemId().substring(4) + ".json";
                                cloudStorageService.uploadFile(s3DocKey, wb.getData().getBytes(StandardCharsets.UTF_8), "application/json");
                            }
                        }
                    }
                    log.info("ProblemWhiteboardService: Completed cloud sync of all whiteboard records to Backblaze B2");
                } catch (Exception e) {
                    log.warn("ProblemWhiteboardService: Error during background cloud sync: {}", e.getMessage());
                }
            });
        }
    }

    public ProblemWhiteboardDto saveWhiteboard(String problemId, ProblemWhiteboardRequest request) {
        String userId = SecurityUtils.getCurrentUserId();
        String data = request != null && request.getData() != null ? request.getData() : "";

        Optional<ProblemWhiteboard> existingOpt = whiteboardRepository.findByUserIdAndProblemId(userId, problemId);
        ProblemWhiteboard wb;
        if (existingOpt.isPresent()) {
            wb = existingOpt.get();
            wb.setData(data);
            wb.setUpdatedAt(Instant.now());
        } else {
            wb = new ProblemWhiteboard(
                    "wb_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16),
                    userId,
                    problemId,
                    data,
                    Instant.now()
            );
        }
        ProblemWhiteboard saved = whiteboardRepository.save(wb);

        // Mirror whiteboard payload to Backblaze B2 Cloud Object Storage asynchronously
        if (cloudStorageService != null && cloudStorageService.isConfigured() && data != null && !data.isBlank()) {
            final String finalUserId = userId;
            final String finalData = data;
            CompletableFuture.runAsync(() -> {
                try {
                    String userKey = "whiteboards/" + finalUserId + "/" + problemId + ".json";
                    String problemKey = "whiteboards/by-problem/" + problemId + ".json";
                    byte[] bytes = finalData.getBytes(StandardCharsets.UTF_8);
                    cloudStorageService.uploadFile(userKey, bytes, "application/json");
                    cloudStorageService.uploadFile(problemKey, bytes, "application/json");
                    if (problemId.startsWith("doc_")) {
                        String docKey = "whiteboards/by-document/" + problemId.substring(4) + ".json";
                        cloudStorageService.uploadFile(docKey, bytes, "application/json");
                    }
                    log.info("ProblemWhiteboardService: Successfully mirrored whiteboard for {} to B2 cloud ({})", problemId, userKey);
                } catch (Exception e) {
                    log.warn("ProblemWhiteboardService: Failed to upload whiteboard to cloud: {}", e.getMessage());
                }
            });
        }

        return new ProblemWhiteboardDto(saved.getProblemId(), saved.getData(), saved.getUpdatedAt());
    }

    @Transactional(readOnly = true)
    public Optional<ProblemWhiteboardDto> getWhiteboard(String problemId) {
        String userId = SecurityUtils.getCurrentUserId();
        Optional<ProblemWhiteboard> userWb = whiteboardRepository.findByUserIdAndProblemId(userId, problemId);
        if (userWb.isPresent()) {
            return userWb.map(wb -> new ProblemWhiteboardDto(wb.getProblemId(), wb.getData(), wb.getUpdatedAt()));
        }

        // Resilient fallback for incognito / multi-account / guest testing:
        // If the current user account does not have notes for this problem yet,
        // check if any existing notes exist for this problem in DB
        List<ProblemWhiteboard> problemWbs = whiteboardRepository.findByProblemIdOrderByUpdatedAtDesc(problemId);
        if (!problemWbs.isEmpty()) {
            ProblemWhiteboard fallback = problemWbs.get(0);
            return Optional.of(new ProblemWhiteboardDto(fallback.getProblemId(), fallback.getData(), fallback.getUpdatedAt()));
        }

        // Disaster recovery / cloud fallback:
        // If not in local database, fetch directly from Backblaze B2 cloud storage
        if (cloudStorageService != null && cloudStorageService.isConfigured()) {
            try {
                String userKey = "whiteboards/" + userId + "/" + problemId + ".json";
                byte[] bytes = cloudStorageService.downloadFile(userKey);
                if (bytes == null || bytes.length == 0) {
                    bytes = cloudStorageService.downloadFile("whiteboards/by-problem/" + problemId + ".json");
                }
                if ((bytes == null || bytes.length == 0) && problemId.startsWith("doc_")) {
                    bytes = cloudStorageService.downloadFile("whiteboards/by-document/" + problemId.substring(4) + ".json");
                }
                if (bytes != null && bytes.length > 0) {
                    String cloudData = new String(bytes, StandardCharsets.UTF_8);
                    log.info("ProblemWhiteboardService: Restored whiteboard for {} directly from B2 cloud storage", problemId);
                    return Optional.of(new ProblemWhiteboardDto(problemId, cloudData, Instant.now()));
                }
            } catch (Exception e) {
                log.warn("ProblemWhiteboardService: Error checking cloud backup for problem {}: {}", problemId, e.getMessage());
            }
        }

        return Optional.empty();
    }

    @Transactional(readOnly = true)
    public List<ProblemWhiteboardDto> getAllWhiteboards() {
        String userId = SecurityUtils.getCurrentUserId();
        List<ProblemWhiteboard> list = whiteboardRepository.findByUserIdOrderByUpdatedAtDesc(userId);
        if (list.isEmpty()) {
            list = whiteboardRepository.findAll();
        }
        return list.stream()
                .map(wb -> new ProblemWhiteboardDto(wb.getProblemId(), wb.getData(), wb.getUpdatedAt()))
                .collect(Collectors.toList());
    }

    public void deleteWhiteboard(String problemId) {
        String userId = SecurityUtils.getCurrentUserId();
        whiteboardRepository.deleteByUserIdAndProblemId(userId, problemId);
        if (cloudStorageService != null && cloudStorageService.isConfigured()) {
            CompletableFuture.runAsync(() -> {
                try {
                    cloudStorageService.deleteFile("whiteboards/" + userId + "/" + problemId + ".json");
                } catch (Exception e) {
                    log.warn("ProblemWhiteboardService: Failed to delete cloud whiteboard: {}", e.getMessage());
                }
            });
        }
    }
}
