package com.leetcode.problem.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Entity
@Table(name = "submissions", indexes = {
    @Index(name = "idx_sub_problem_id", columnList = "problem_id"),
    @Index(name = "idx_sub_submitted_at", columnList = "submitted_at")
})
public class Submission {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "problem_id", nullable = false, length = 64)
    private String problemId;

    @Column(name = "user_id", length = 64)
    private String userId = "guest_user";

    @Column(name = "language", length = 32)
    private String language;

    @Column(name = "code", columnDefinition = "TEXT")
    private String code;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", length = 32)
    private SubmissionStatus status;

    @Column(name = "runtime_ms")
    private double runtimeMs;

    @Column(name = "memory_mb")
    private double memoryMb;

    @Column(name = "passed_test_cases")
    private int passedTestCases;

    @Column(name = "total_test_cases")
    private int totalTestCases;

    @Column(name = "compile_error", columnDefinition = "TEXT")
    private String compileError;

    @Column(name = "failed_test_case_input", columnDefinition = "TEXT")
    private String failedTestCaseInput;

    @Column(name = "failed_test_case_output", columnDefinition = "TEXT")
    private String failedTestCaseOutput;

    @Column(name = "failed_test_case_expected", columnDefinition = "TEXT")
    private String failedTestCaseExpected;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "submission_execution_logs", joinColumns = @JoinColumn(name = "submission_id"))
    @Column(name = "log_line", columnDefinition = "TEXT")
    private List<String> executionLogs = new ArrayList<>();

    public Submission() {
        this.submittedAt = Instant.now();
    }

    public Submission(String id, String problemId, String language, String code) {
        this.id = id;
        this.problemId = problemId;
        this.language = language;
        this.code = code;
        this.status = SubmissionStatus.PENDING;
        this.submittedAt = Instant.now();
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

    public SubmissionStatus getStatus() {
        return status;
    }

    public void setStatus(SubmissionStatus status) {
        this.status = status;
    }

    public double getRuntimeMs() {
        return runtimeMs;
    }

    public void setRuntimeMs(double runtimeMs) {
        this.runtimeMs = runtimeMs;
    }

    public double getMemoryMb() {
        return memoryMb;
    }

    public void setMemoryMb(double memoryMb) {
        this.memoryMb = memoryMb;
    }

    public int getPassedTestCases() {
        return passedTestCases;
    }

    public void setPassedTestCases(int passedTestCases) {
        this.passedTestCases = passedTestCases;
    }

    public int getTotalTestCases() {
        return totalTestCases;
    }

    public void setTotalTestCases(int totalTestCases) {
        this.totalTestCases = totalTestCases;
    }

    public String getCompileError() {
        return compileError;
    }

    public void setCompileError(String compileError) {
        this.compileError = compileError;
    }

    public String getFailedTestCaseInput() {
        return failedTestCaseInput;
    }

    public void setFailedTestCaseInput(String failedTestCaseInput) {
        this.failedTestCaseInput = failedTestCaseInput;
    }

    public String getFailedTestCaseOutput() {
        return failedTestCaseOutput;
    }

    public void setFailedTestCaseOutput(String failedTestCaseOutput) {
        this.failedTestCaseOutput = failedTestCaseOutput;
    }

    public String getFailedTestCaseExpected() {
        return failedTestCaseExpected;
    }

    public void setFailedTestCaseExpected(String failedTestCaseExpected) {
        this.failedTestCaseExpected = failedTestCaseExpected;
    }

    public Instant getSubmittedAt() {
        return submittedAt;
    }

    public void setSubmittedAt(Instant submittedAt) {
        this.submittedAt = submittedAt;
    }

    public List<String> getExecutionLogs() {
        return executionLogs;
    }

    public void setExecutionLogs(List<String> executionLogs) {
        this.executionLogs = executionLogs;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        Submission that = (Submission) o;
        return Objects.equals(id, that.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
