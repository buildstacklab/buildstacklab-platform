package com.leetcode.problem.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "user_problem_tags", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"user_id", "problem_id", "tag"})
})
public class UserProblemTag {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "problem_id", nullable = false, length = 64)
    private String problemId;

    @Column(name = "tag", nullable = false, length = 32)
    private String tag;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public UserProblemTag() {}

    public UserProblemTag(String id, String userId, String problemId, String tag, Instant createdAt) {
        this.id = id;
        this.userId = userId;
        this.problemId = problemId;
        this.tag = tag;
        this.createdAt = createdAt;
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

    public String getTag() {
        return tag;
    }

    public void setTag(String tag) {
        this.tag = tag;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }
}
