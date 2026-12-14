package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.model.ProblemWhiteboard;
import com.leetcode.problem.model.SavedWhiteboardLesson;
import com.leetcode.problem.repository.ProblemWhiteboardRepository;
import com.leetcode.problem.repository.SavedWhiteboardLessonRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.NoSuchElementException;
import java.util.Optional;

/**
 * Manages public read-only share links for both AI Whiteboard lessons and Freehand Canvases.
 */
@Service
@Transactional
public class BoardShareService {

    private static final SecureRandom RANDOM = new SecureRandom();

    public record ShareStatusDto(String type, String id, String shareToken, boolean isPublic) {}

    public record PublicSharedBoardDto(
            String type,
            String title,
            String topic,
            TeachingBoardLessonDto lesson,
            String canvasData
    ) {}

    private final SavedWhiteboardLessonRepository lessonRepository;
    private final ProblemWhiteboardRepository canvasRepository;
    private final ObjectMapper objectMapper;

    public BoardShareService(
            SavedWhiteboardLessonRepository lessonRepository,
            ProblemWhiteboardRepository canvasRepository,
            ObjectMapper objectMapper) {
        this.lessonRepository = lessonRepository;
        this.canvasRepository = canvasRepository;
        this.objectMapper = objectMapper;
    }

    public ShareStatusDto enableShare(String type, String id, String userId) {
        return updateShareState(type, id, userId, true);
    }

    public ShareStatusDto revokeShare(String type, String id, String userId) {
        return updateShareState(type, id, userId, false);
    }

    @Transactional(readOnly = true)
    public ShareStatusDto getShareStatus(String type, String id, String userId) {
        if ("lesson".equalsIgnoreCase(type)) {
            SavedWhiteboardLesson lesson = lessonRepository.findByIdAndUserId(id, userId)
                    .orElseThrow(() -> new NoSuchElementException("Saved whiteboard lesson not found"));
            return new ShareStatusDto("lesson", id, lesson.getShareToken(), lesson.isPublic());
        }
        if ("canvas".equalsIgnoreCase(type)) {
            ProblemWhiteboard canvas = canvasRepository.findByUserIdAndProblemId(userId, id)
                    .orElseThrow(() -> new NoSuchElementException("Whiteboard canvas not found"));
            return new ShareStatusDto("canvas", id, canvas.getShareToken(), canvas.isPublic());
        }
        throw new IllegalArgumentException("Unsupported board type: " + type);
    }

    @Transactional(readOnly = true)
    public PublicSharedBoardDto getPublicShare(String token) {
        if (token == null || token.isBlank()) {
            throw new NoSuchElementException("Share token is required");
        }
        Optional<SavedWhiteboardLesson> lessonOpt = lessonRepository.findByShareTokenAndIsPublicTrue(token);
        if (lessonOpt.isPresent()) {
            SavedWhiteboardLesson saved = lessonOpt.get();
            TeachingBoardLessonDto dto = parseLesson(saved.getLessonJson());
            return new PublicSharedBoardDto("lesson", saved.getTitle(), saved.getTopic(), dto, null);
        }

        Optional<ProblemWhiteboard> canvasOpt = canvasRepository.findByShareTokenAndIsPublicTrue(token);
        if (canvasOpt.isPresent()) {
            ProblemWhiteboard canvas = canvasOpt.get();
            return new PublicSharedBoardDto("canvas", extractCanvasTitle(canvas.getData()), null, null, canvas.getData());
        }

        throw new NoSuchElementException("Shared whiteboard not found or is no longer public");
    }

    private ShareStatusDto updateShareState(String type, String id, String userId, boolean makePublic) {
        if ("lesson".equalsIgnoreCase(type)) {
            SavedWhiteboardLesson lesson = lessonRepository.findByIdAndUserId(id, userId)
                    .orElseThrow(() -> new NoSuchElementException("Saved whiteboard lesson not found"));
            if (makePublic && (lesson.getShareToken() == null || lesson.getShareToken().isBlank())) {
                lesson.setShareToken(generateToken());
            }
            lesson.setPublic(makePublic);
            lessonRepository.save(lesson);
            return new ShareStatusDto("lesson", id, lesson.getShareToken(), lesson.isPublic());
        }
        if ("canvas".equalsIgnoreCase(type)) {
            ProblemWhiteboard canvas = canvasRepository.findByUserIdAndProblemId(userId, id)
                    .orElseThrow(() -> new NoSuchElementException("Whiteboard canvas not found"));
            if (makePublic && (canvas.getShareToken() == null || canvas.getShareToken().isBlank())) {
                canvas.setShareToken(generateToken());
            }
            canvas.setPublic(makePublic);
            canvasRepository.save(canvas);
            return new ShareStatusDto("canvas", id, canvas.getShareToken(), canvas.isPublic());
        }
        throw new IllegalArgumentException("Unsupported board type: " + type);
    }

    private TeachingBoardLessonDto parseLesson(String json) {
        try {
            return objectMapper.readValue(json, TeachingBoardLessonDto.class);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to read shared whiteboard lesson", e);
        }
    }

    private String extractCanvasTitle(String data) {
        if (data == null || data.isBlank()) return "Shared Whiteboard";
        try {
            String title = objectMapper.readTree(data).path("title").asText("");
            return title.isBlank() ? "Shared Whiteboard" : title;
        } catch (Exception e) {
            return "Shared Whiteboard";
        }
    }

    private String generateToken() {
        byte[] bytes = new byte[16];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}
