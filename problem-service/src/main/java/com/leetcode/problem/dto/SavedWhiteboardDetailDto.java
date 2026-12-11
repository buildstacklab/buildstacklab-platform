package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.time.Instant;

@Schema(description = "Full saved whiteboard record including complete storyboard lesson JSON")
public class SavedWhiteboardDetailDto {

    private String id;
    private String courseId;
    private String documentId;
    private String problemId;
    private String sourceType;
    private String title;
    private String topic;
    private int stepCount;
    private int estimatedMinutes;
    private String thumbnailDataUrl;
    private Instant createdAt;
    private Instant updatedAt;
    private TeachingBoardLessonDto lesson;

    public SavedWhiteboardDetailDto() {}

    public SavedWhiteboardDetailDto(
            String id,
            String courseId,
            String documentId,
            String problemId,
            String sourceType,
            String title,
            String topic,
            int stepCount,
            int estimatedMinutes,
            String thumbnailDataUrl,
            Instant createdAt,
            Instant updatedAt,
            TeachingBoardLessonDto lesson) {
        this.id = id;
        this.courseId = courseId;
        this.documentId = documentId;
        this.problemId = problemId;
        this.sourceType = sourceType;
        this.title = title;
        this.topic = topic;
        this.stepCount = stepCount;
        this.estimatedMinutes = estimatedMinutes;
        this.thumbnailDataUrl = thumbnailDataUrl;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
        this.lesson = lesson;
    }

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

    public int getStepCount() {
        return stepCount;
    }

    public void setStepCount(int stepCount) {
        this.stepCount = stepCount;
    }

    public int getEstimatedMinutes() {
        return estimatedMinutes;
    }

    public void setEstimatedMinutes(int estimatedMinutes) {
        this.estimatedMinutes = estimatedMinutes;
    }

    public String getThumbnailDataUrl() {
        return thumbnailDataUrl;
    }

    public void setThumbnailDataUrl(String thumbnailDataUrl) {
        this.thumbnailDataUrl = thumbnailDataUrl;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public TeachingBoardLessonDto getLesson() {
        return lesson;
    }

    public void setLesson(TeachingBoardLessonDto lesson) {
        this.lesson = lesson;
    }
}
