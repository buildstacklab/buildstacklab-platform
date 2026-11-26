package com.leetcode.problem.dto;

import java.time.Instant;

public class ProblemWhiteboardDto {
    private String problemId;
    private String data;
    private Instant updatedAt;

    public ProblemWhiteboardDto() {}

    public ProblemWhiteboardDto(String problemId, String data, Instant updatedAt) {
        this.problemId = problemId;
        this.data = data;
        this.updatedAt = updatedAt;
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
}
