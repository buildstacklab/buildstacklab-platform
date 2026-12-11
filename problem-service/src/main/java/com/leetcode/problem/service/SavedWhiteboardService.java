package com.leetcode.problem.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.SaveWhiteboardRequest;
import com.leetcode.problem.dto.SavedWhiteboardDetailDto;
import com.leetcode.problem.dto.SavedWhiteboardSummaryDto;
import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.model.SavedWhiteboardLesson;
import com.leetcode.problem.repository.SavedWhiteboardLessonRepository;
import com.leetcode.problem.security.SecurityUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

/**
 * Persists generated AI whiteboard lessons per user so learners can revisit without regenerating.
 */
@Service
@Transactional
public class SavedWhiteboardService {

    private static final Logger log = LoggerFactory.getLogger(SavedWhiteboardService.class);
    private static final Set<String> VALID_SOURCE_TYPES = Set.of("PDF_LESSON", "MINDS_EYE", "CUSTOM");
    private static final int MAX_TITLE_LEN = 255;
    private static final int MAX_ID_LEN = 64;

    private final SavedWhiteboardLessonRepository repository;
    private final ObjectMapper objectMapper;
    private final CloudStorageService cloudStorageService;

    public SavedWhiteboardService(
            SavedWhiteboardLessonRepository repository,
            ObjectMapper objectMapper,
            CloudStorageService cloudStorageService) {
        this.repository = repository;
        this.objectMapper = objectMapper;
        this.cloudStorageService = cloudStorageService;
    }

    @Transactional(readOnly = true)
    public List<SavedWhiteboardSummaryDto> listSaved(String documentId, String problemId, String sourceType) {
        String userId = SecurityUtils.getCurrentUserId();
        String normDoc = trimToNull(documentId, MAX_ID_LEN);
        String normProb = trimToNull(problemId, MAX_ID_LEN);
        String normSource = trimToNull(sourceType, 32);
        if (normSource != null) {
            normSource = normalizeSourceType(normSource);
        }
        return repository.findSummariesFiltered(
                userId,
                normDoc != null, normDoc != null ? normDoc : "",
                normProb != null, normProb != null ? normProb : "",
                normSource != null, normSource != null ? normSource : ""
        );
    }

    @Transactional(readOnly = true)
    public SavedWhiteboardDetailDto getSavedById(String id) {
        String userId = SecurityUtils.getCurrentUserId();
        SavedWhiteboardLesson entity = repository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new NoSuchElementException("Saved whiteboard not found"));
        TeachingBoardLessonDto lesson = deserializeLesson(entity.getLessonJson());
        return new SavedWhiteboardDetailDto(
                entity.getId(),
                entity.getCourseId(),
                entity.getDocumentId(),
                entity.getProblemId(),
                entity.getSourceType(),
                entity.getTitle(),
                entity.getTopic(),
                entity.getStepCount(),
                entity.getEstimatedMinutes(),
                entity.getThumbnailDataUrl(),
                entity.getCreatedAt(),
                entity.getUpdatedAt(),
                lesson
        );
    }

    public SavedWhiteboardSummaryDto saveLesson(SaveWhiteboardRequest request) {
        if (request == null || request.getLesson() == null) {
            throw new IllegalArgumentException("Lesson payload is required");
        }
        TeachingBoardLessonDto lesson = request.getLesson();
        if (lesson.getSteps() == null || lesson.getSteps().isEmpty()) {
            throw new IllegalArgumentException("Lesson must contain at least one whiteboard step");
        }

        String userId = SecurityUtils.getCurrentUserId();
        Instant now = Instant.now();
        String requestedId = trimToNull(request.getId(), MAX_ID_LEN);

        SavedWhiteboardLesson entity = null;
        if (requestedId != null) {
            Optional<SavedWhiteboardLesson> existing = repository.findByIdAndUserId(requestedId, userId);
            if (existing.isPresent()) {
                entity = existing.get();
            }
        }
        if (entity == null) {
            entity = new SavedWhiteboardLesson();
            entity.setId("swb_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16));
            entity.setUserId(userId);
            entity.setCreatedAt(now);
        }

        entity.setCourseId(trimToNull(request.getCourseId(), MAX_ID_LEN));
        entity.setDocumentId(trimToNull(request.getDocumentId(), MAX_ID_LEN));
        entity.setProblemId(trimToNull(request.getProblemId(), MAX_ID_LEN));
        entity.setSourceType(normalizeSourceType(request.getSourceType()));
        entity.setTitle(truncate(request.getTitle().trim(), MAX_TITLE_LEN));
        String topic = trimToNull(request.getTopic(), MAX_TITLE_LEN);
        if (topic == null && lesson.getTopic() != null) {
            topic = trimToNull(lesson.getTopic(), MAX_TITLE_LEN);
        }
        entity.setTopic(topic);
        entity.setStepCount(lesson.getSteps().size());
        entity.setEstimatedMinutes(Math.max(1, lesson.getEstimatedMinutes()));
        String serialized = serializeLesson(lesson);
        entity.setLessonJson(serialized);
        String thumb = sanitizeThumbnail(request.getThumbnailDataUrl());
        if (thumb != null || entity.getThumbnailDataUrl() == null) {
            entity.setThumbnailDataUrl(thumb);
        }
        entity.setUpdatedAt(now);

        SavedWhiteboardLesson saved = repository.save(entity);
        mirrorToCloudAsync(userId, saved.getId(), serialized);

        return new SavedWhiteboardSummaryDto(
                saved.getId(),
                saved.getCourseId(),
                saved.getDocumentId(),
                saved.getProblemId(),
                saved.getSourceType(),
                saved.getTitle(),
                saved.getTopic(),
                saved.getStepCount(),
                saved.getEstimatedMinutes(),
                saved.getThumbnailDataUrl(),
                saved.getCreatedAt(),
                saved.getUpdatedAt()
        );
    }

    public void deleteSaved(String id) {
        String userId = SecurityUtils.getCurrentUserId();
        long deleted = repository.deleteByIdAndUserId(id, userId);
        if (deleted == 0) {
            throw new NoSuchElementException("Saved whiteboard not found");
        }
        if (cloudStorageService != null && cloudStorageService.isConfigured()) {
            CompletableFuture.runAsync(() -> {
                try {
                    cloudStorageService.deleteFile("saved-whiteboards/" + userId + "/" + id + ".json");
                } catch (Exception e) {
                    log.warn("SavedWhiteboardService: Failed to delete cloud backup for {}: {}", id, e.getMessage());
                }
            });
        }
    }

    private void mirrorToCloudAsync(String userId, String id, String lessonJson) {
        if (cloudStorageService == null || !cloudStorageService.isConfigured()) {
            return;
        }
        CompletableFuture.runAsync(() -> {
            try {
                cloudStorageService.uploadFile(
                        "saved-whiteboards/" + userId + "/" + id + ".json",
                        lessonJson.getBytes(StandardCharsets.UTF_8),
                        "application/json"
                );
            } catch (Exception e) {
                log.warn("SavedWhiteboardService: Cloud backup failed for {}: {}", id, e.getMessage());
            }
        });
    }

    private String serializeLesson(TeachingBoardLessonDto lesson) {
        try {
            return objectMapper.writeValueAsString(lesson);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Could not serialize whiteboard lesson");
        }
    }

    private TeachingBoardLessonDto deserializeLesson(String json) {
        try {
            return objectMapper.readValue(json, TeachingBoardLessonDto.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Corrupted saved whiteboard payload", e);
        }
    }

    private static String normalizeSourceType(String raw) {
        if (raw == null || raw.isBlank()) {
            return "CUSTOM";
        }
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        return VALID_SOURCE_TYPES.contains(upper) ? upper : "CUSTOM";
    }

    private static String sanitizeThumbnail(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        if (!(trimmed.startsWith("data:image/jpeg;base64,")
                || trimmed.startsWith("data:image/png;base64,")
                || trimmed.startsWith("data:image/webp;base64,"))) {
            return null;
        }
        return trimmed.length() <= 350_000 ? trimmed : null;
    }

    private static String trimToNull(String val, int maxLen) {
        if (val == null) {
            return null;
        }
        String t = val.trim();
        if (t.isEmpty()) {
            return null;
        }
        return t.length() > maxLen ? t.substring(0, maxLen) : t;
    }

    private static String truncate(String val, int maxLen) {
        return val.length() > maxLen ? val.substring(0, maxLen) : val;
    }
}
