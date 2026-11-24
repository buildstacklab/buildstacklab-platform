package com.leetcode.problem.dto;

import jakarta.validation.constraints.NotBlank;

public class SubmitCodeRequest {
    @NotBlank(message = "problemId is required")
    private String problemId;

    @NotBlank(message = "language is required")
    private String language;

    @NotBlank(message = "code is required")
    private String code;

    private String userId = "guest_user";

    public SubmitCodeRequest() {
    }

    public SubmitCodeRequest(String problemId, String language, String code) {
        this.problemId = problemId;
        this.language = language;
        this.code = code;
        this.userId = "guest_user";
    }

    public SubmitCodeRequest(String problemId, String language, String code, String userId) {
        this.problemId = problemId;
        this.language = language;
        this.code = code;
        this.userId = userId != null && !userId.isBlank() ? userId : "guest_user";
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
}
