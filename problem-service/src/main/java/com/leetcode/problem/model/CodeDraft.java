package com.leetcode.problem.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "code_drafts", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"user_id", "problem_id", "language"})
})
public class CodeDraft {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "problem_id", nullable = false, length = 64)
    private String problemId;

    @Column(name = "language", nullable = false, length = 32)
    private String language;

    @Column(name = "code", columnDefinition = "TEXT")
    private String code;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public CodeDraft() {}

    public CodeDraft(String id, String userId, String problemId, String language, String code, Instant updatedAt) {
        this.id = id;
        this.userId = userId;
        this.problemId = problemId;
        this.language = language;
        this.code = code;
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

    public String getLanguage() {
        return language;
    }

    public void setLanguage(String language) {
        this.language = language;
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
