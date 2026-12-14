package com.leetcode.problem.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * Persisted AI whiteboard lesson storyboard scoped to a user (revisit without regenerating).
 */
@Entity
@Table(name = "saved_whiteboard_lessons", indexes = {
        @Index(name = "idx_saved_wb_user_updated", columnList = "user_id, updated_at"),
        @Index(name = "idx_saved_wb_user_doc", columnList = "user_id, document_id"),
        @Index(name = "idx_saved_wb_user_prob", columnList = "user_id, problem_id")
})
public class SavedWhiteboardLesson {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "course_id", length = 64)
    private String courseId;

    @Column(name = "document_id", length = 64)
    private String documentId;

    @Column(name = "problem_id", length = 64)
    private String problemId;

    @Column(name = "source_type", nullable = false, length = 32)
    private String sourceType;

    @Column(name = "title", nullable = false, length = 255)
    private String title;

    @Column(name = "topic", length = 255)
    private String topic;

    @Column(name = "step_count", nullable = false)
    private int stepCount;

    @Column(name = "estimated_minutes", nullable = false)
    private int estimatedMinutes;

    @Column(name = "lesson_json", nullable = false, columnDefinition = "TEXT")
    private String lessonJson;

    @Column(name = "thumbnail_data_url", columnDefinition = "TEXT")
    private String thumbnailDataUrl;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "share_token", length = 64)
    private String shareToken;

    @Column(name = "is_public", nullable = false)
    private boolean isPublic = false;

    public SavedWhiteboardLesson() {}

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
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

    public String getLessonJson() {
        return lessonJson;
    }

    public void setLessonJson(String lessonJson) {
        this.lessonJson = lessonJson;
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

    public String getShareToken() {
        return shareToken;
    }

    public void setShareToken(String shareToken) {
        this.shareToken = shareToken;
    }

    public boolean isPublic() {
        return isPublic;
    }

    public void setPublic(boolean isPublic) {
        this.isPublic = isPublic;
    }
}
