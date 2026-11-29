package com.leetcode.problem.dto;

import java.time.Instant;

public class ProblemIllustrationDto {
    private String id;
    private String problemId;
    private String userId;
    private String title;
    private String filename;
    private String contentType;
    private Long fileSize;
    private String s3Key;
    private Instant createdAt;
    private String url;

    public ProblemIllustrationDto() {}

    public ProblemIllustrationDto(String id, String problemId, String userId, String title, String filename,
                                  String contentType, Long fileSize, String s3Key, Instant createdAt, String url) {
        this.id = id;
        this.problemId = problemId;
        this.userId = userId;
        this.title = title;
        this.filename = filename;
        this.contentType = contentType;
        this.fileSize = fileSize;
        this.s3Key = s3Key;
        this.createdAt = createdAt;
        this.url = url;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getProblemId() {
        return problemId;
    }

    public void setProblemId(String problemId) {
        this.problemId = problemId;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getFilename() {
        return filename;
    }

    public void setFilename(String filename) {
        this.filename = filename;
    }

    public String getContentType() {
        return contentType;
    }

    public void setContentType(String contentType) {
        this.contentType = contentType;
    }

    public Long getFileSize() {
        return fileSize;
    }

    public void setFileSize(Long fileSize) {
        this.fileSize = fileSize;
    }

    public String getS3Key() {
        return s3Key;
    }

    public void setS3Key(String s3Key) {
        this.s3Key = s3Key;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public String getUrl() {
        return url;
    }

    public void setUrl(String url) {
        this.url = url;
    }
}
