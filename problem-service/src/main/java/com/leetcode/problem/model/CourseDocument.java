package com.leetcode.problem.model;

import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Entity
@Table(name = "course_documents", indexes = {
    @Index(name = "idx_doc_course_id", columnList = "course_id")
})
public class CourseDocument {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "course_id", nullable = false, length = 64)
    private String courseId;

    @Column(name = "user_id", length = 64)
    private String userId;

    @Column(name = "title", nullable = false)
    private String title;

    @Column(name = "filename", nullable = false)
    private String filename;

    @Column(name = "file_size")
    private Long fileSize = 0L;

    @Column(name = "extracted_summary", columnDefinition = "TEXT")
    private String extractedSummary;

    @Column(name = "extracted_text", columnDefinition = "TEXT")
    private String extractedText;

    @Column(name = "status", length = 32)
    private String status = "READY"; // UPLOADED, GENERATING, READY, FAILED

    @Column(name = "uploaded_at")
    private Instant uploadedAt = Instant.now();

    @JdbcTypeCode(SqlTypes.VARBINARY)
    @Basic(fetch = FetchType.LAZY)
    @Column(name = "file_data", length = 67108864)
    @com.fasterxml.jackson.annotation.JsonIgnore
    private byte[] fileData;

    @Column(name = "content_type", length = 128)
    private String contentType = "application/pdf";

    @Column(name = "track", length = 32)
    private String track = "ALGORITHMS";

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "course_document_problem_ids", joinColumns = @JoinColumn(name = "document_id"))
    @Column(name = "problem_id", length = 64)
    private List<String> problemIds = new ArrayList<>();

    @Transient
    private List<Problem> problems = new ArrayList<>();

    public CourseDocument() {
    }

    public CourseDocument(String id, String courseId, String title, String filename, Long fileSize) {
        this.id = id;
        this.courseId = courseId;
        this.title = title;
        this.filename = filename;
        this.fileSize = fileSize;
        this.uploadedAt = Instant.now();
        this.status = "READY";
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

    public Long getFileSize() {
        return fileSize;
    }

    public void setFileSize(Long fileSize) {
        this.fileSize = fileSize;
    }

    public String getExtractedSummary() {
        return extractedSummary;
    }

    public void setExtractedSummary(String extractedSummary) {
        this.extractedSummary = extractedSummary;
    }

    public String getExtractedText() {
        return extractedText;
    }

    public void setExtractedText(String extractedText) {
        this.extractedText = extractedText;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Instant getUploadedAt() {
        return uploadedAt;
    }

    public void setUploadedAt(Instant uploadedAt) {
        this.uploadedAt = uploadedAt;
    }

    public byte[] getFileData() {
        return fileData;
    }

    public void setFileData(byte[] fileData) {
        this.fileData = fileData;
    }

    public String getContentType() {
        return contentType;
    }

    public void setContentType(String contentType) {
        this.contentType = contentType;
    }

    public List<String> getProblemIds() {
        return problemIds;
    }

    public void setProblemIds(List<String> problemIds) {
        this.problemIds = problemIds;
    }

    public String getTrack() {
        return track;
    }

    public void setTrack(String track) {
        this.track = track;
    }

    public List<Problem> getProblems() {
        return problems;
    }

    public void setProblems(List<Problem> problems) {
        this.problems = problems;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        CourseDocument that = (CourseDocument) o;
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
