package com.leetcode.problem.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "problem_whiteboards", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"user_id", "problem_id"})
})
public class ProblemWhiteboard {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "problem_id", nullable = false, length = 64)
    private String problemId;

    @Column(name = "data", columnDefinition = "TEXT")
    private String data;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "share_token", length = 64)
    private String shareToken;

    @Column(name = "is_public", nullable = false)
    private boolean isPublic = false;

    public ProblemWhiteboard() {}

    public ProblemWhiteboard(String id, String userId, String problemId, String data, Instant updatedAt) {
        this.id = id;
        this.userId = userId;
        this.problemId = problemId;
        this.data = data;
        this.updatedAt = updatedAt;
    }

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

    public String getProblemId() {
        return problemId;
    }

    public void setProblemId(String problemId) {
        this.problemId = problemId;
    }

    public String getData() {
        return data;
    }

    public void setData(String data) {
        this.data = data;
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
