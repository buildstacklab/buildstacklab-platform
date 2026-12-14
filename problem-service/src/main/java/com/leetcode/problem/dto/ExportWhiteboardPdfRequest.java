package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

@Schema(description = "Request payload to assemble a multi-page study PDF from a whiteboard lesson and rendered scene snapshots")
public class ExportWhiteboardPdfRequest {

    @Size(max = 255)
    private String title;

    @NotNull(message = "lesson is required")
    @Valid
    private TeachingBoardLessonDto lesson;

    @Size(max = 30)
    private List<String> sceneImages;

    @Schema(description = "Export mode: STUDY (default full study guide) or SCENES_ONLY (one landscape page per scene snapshot)")
    @Size(max = 32)
    private String mode;

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public TeachingBoardLessonDto getLesson() {
        return lesson;
    }

    public void setLesson(TeachingBoardLessonDto lesson) {
        this.lesson = lesson;
    }

    public List<String> getSceneImages() {
        return sceneImages;
    }

    public void setSceneImages(List<String> sceneImages) {
        this.sceneImages = sceneImages;
    }

    public String getMode() {
        return mode;
    }

    public void setMode(String mode) {
        this.mode = mode;
    }
}
