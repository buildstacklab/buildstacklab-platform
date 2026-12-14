package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.ProblemWhiteboard;
import com.leetcode.problem.model.SavedWhiteboardLesson;
import com.leetcode.problem.repository.ProblemWhiteboardRepository;
import com.leetcode.problem.repository.SavedWhiteboardLessonRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.time.Instant;
import java.util.NoSuchElementException;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

class BoardShareServiceTest {

    private SavedWhiteboardLessonRepository lessonRepo;
    private ProblemWhiteboardRepository canvasRepo;
    private BoardShareService shareService;

    @BeforeEach
    void setUp() {
        lessonRepo = Mockito.mock(SavedWhiteboardLessonRepository.class);
        canvasRepo = Mockito.mock(ProblemWhiteboardRepository.class);
        shareService = new BoardShareService(lessonRepo, canvasRepo, new ObjectMapper());
    }

    @Test
    void enablesAndRevokesShareForSavedLesson() {
        SavedWhiteboardLesson lesson = new SavedWhiteboardLesson();
        lesson.setId("swb_1");
        lesson.setUserId("u1");
        lesson.setTitle("Consistent Hashing");
        lesson.setTopic("System Design");
        lesson.setLessonJson("{\"title\":\"Consistent Hashing\",\"steps\":[]}");

        when(lessonRepo.findByIdAndUserId("swb_1", "u1")).thenReturn(Optional.of(lesson));
        when(lessonRepo.save(any(SavedWhiteboardLesson.class))).thenAnswer(inv -> inv.getArgument(0));

        BoardShareService.ShareStatusDto enabled = shareService.enableShare("lesson", "swb_1", "u1");
        assertTrue(enabled.isPublic());
        assertNotNull(enabled.shareToken());
        assertFalse(enabled.shareToken().isBlank());

        when(lessonRepo.findByShareTokenAndIsPublicTrue(enabled.shareToken())).thenReturn(Optional.of(lesson));
        BoardShareService.PublicSharedBoardDto pub = shareService.getPublicShare(enabled.shareToken());
        assertEquals("lesson", pub.type());
        assertEquals("Consistent Hashing", pub.title());
        assertNotNull(pub.lesson());

        BoardShareService.ShareStatusDto revoked = shareService.revokeShare("lesson", "swb_1", "u1");
        assertFalse(revoked.isPublic());
    }

    @Test
    void enablesAndFetchesShareForFreehandCanvas() {
        ProblemWhiteboard canvas = new ProblemWhiteboard(
                "pw_1", "u1", "wb_free_1", "{\"title\":\"Architecture Sketch\",\"strokes\":[]}", Instant.now()
        );
        when(canvasRepo.findByUserIdAndProblemId("u1", "wb_free_1")).thenReturn(Optional.of(canvas));
        when(canvasRepo.save(any(ProblemWhiteboard.class))).thenAnswer(inv -> inv.getArgument(0));

        BoardShareService.ShareStatusDto enabled = shareService.enableShare("canvas", "wb_free_1", "u1");
        assertTrue(enabled.isPublic());
        assertNotNull(enabled.shareToken());

        when(canvasRepo.findByShareTokenAndIsPublicTrue(enabled.shareToken())).thenReturn(Optional.of(canvas));
        BoardShareService.PublicSharedBoardDto pub = shareService.getPublicShare(enabled.shareToken());
        assertEquals("canvas", pub.type());
        assertEquals("Architecture Sketch", pub.title());
        assertEquals(canvas.getData(), pub.canvasData());
    }

    @Test
    void rejectsUnknownTokenAndInvalidBoardType() {
        assertThrows(NoSuchElementException.class, () -> shareService.getPublicShare("missing_token"));
        assertThrows(IllegalArgumentException.class, () -> shareService.enableShare("unknown", "1", "u1"));
    }
}
