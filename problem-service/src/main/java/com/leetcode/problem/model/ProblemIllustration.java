package com.leetcode.problem.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.Instant;

@Entity
@Table(name = "problem_illustrations", indexes = {
    @Index(name = "idx_prob_ill_prob_id", columnList = "problem_id"),
    @Index(name = "idx_prob_ill_created_at", columnList = "created_at")
})
public class ProblemIllustration {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "problem_id", nullable = false, length = 64)
    private String problemId;

    @Column(name = "user_id", length = 64)
    private String userId;

    @Column(name = "title", nullable = false, length = 255)
    private String title;

    @Column(name = "filename", nullable = false, length = 255)
    private String filename;

    @Column(name = "content_type", nullable = false, length = 128)
    private String contentType;

    @Column(name = "file_size")
    private Long fileSize = 0L;

    @Column(name = "s3_key", length = 512)
    private String s3Key;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @JdbcTypeCode(SqlTypes.VARBINARY)
    @Basic(fetch = FetchType.LAZY)
    @Column(name = "file_data", length = 67108864)
    @JsonIgnore
    private byte[] fileData;

    public ProblemIllustration() {}

    public ProblemIllustration(String id, String problemId, String userId, String title, String filename,
                               String contentType, Long fileSize, String s3Key, byte[] fileData) {
        this.id = id;
        this.problemId = problemId;
        this.userId = userId;
        this.title = title;
        this.filename = filename;
        this.contentType = contentType;
        this.fileSize = fileSize;
        this.s3Key = s3Key;
        this.fileData = fileData;
        this.createdAt = Instant.now();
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

    public byte[] getFileData() {
        return fileData;
    }

    public void setFileData(byte[] fileData) {
        this.fileData = fileData;
    }
}
