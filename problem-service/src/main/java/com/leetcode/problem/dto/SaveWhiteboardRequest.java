package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@Schema(description = "Request payload to save or update a generated AI whiteboard lesson")
public class SaveWhiteboardRequest {

    @Size(max = 64)
    private String id;

    @Size(max = 64)
    private String courseId;

    @Size(max = 64)
    private String documentId;

    @Size(max = 64)
    private String problemId;

    @Size(max = 32)
    private String sourceType;

    @NotBlank(message = "title is required")
    @Size(max = 255)
    private String title;

    @Size(max = 255)
    private String topic;

    @Size(max = 350000)
    private String thumbnailDataUrl;

    @NotNull(message = "lesson is required")
    @Valid
    private TeachingBoardLessonDto lesson;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getCourseId() {
        return courseId;
    }

    public void setCourseId(String courseId) {
        this.courseId = courseId;
    }

    public String getDocumentId() {
        return documentId;
    }

    public void setDocumentId(String documentId) {
        this.documentId = documentId;
    }

    public String getProblemId() {
        return problemId;
    }

    public void setProblemId(String problemId) {
        this.problemId = problemId;
    }

    public String getSourceType() {
        return sourceType;
    }

    public void setSourceType(String sourceType) {
        this.sourceType = sourceType;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getTopic() {
        return topic;
    }

    public void setTopic(String topic) {
        this.topic = topic;
    }

    public String getThumbnailDataUrl() {
        return thumbnailDataUrl;
    }

    public void setThumbnailDataUrl(String thumbnailDataUrl) {
        this.thumbnailDataUrl = thumbnailDataUrl;
    }

    public TeachingBoardLessonDto getLesson() {
        return lesson;
    }

    public void setLesson(TeachingBoardLessonDto lesson) {
        this.lesson = lesson;
    }
}
