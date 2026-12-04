package com.leetcode.problem.dto;

import com.leetcode.problem.model.SubmissionStatus;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

public class SubmissionResponse {
    private String submissionId;
    private String problemId;
    private String language;
    private SubmissionStatus status;
    private double runtimeMs;
    private double memoryMb;
    private double beatsRuntimePercentile;
    private double beatsMemoryPercentile;
    private int passedTestCases;
    private int totalTestCases;
    private Instant submittedAt;
    private String compileError;
    private String failedTestCaseInput;
    private String failedTestCaseOutput;
    private String failedTestCaseExpected;
    private List<TestCaseResultDto> testCaseResults = new ArrayList<>();
    private List<String> logs = new ArrayList<>();

    public SubmissionResponse() {
    }

    public String getCompileError() {
        return compileError;
    }

    public void setCompileError(String compileError) {
        this.compileError = compileError;
    }

    public String getSubmissionId() {
        return submissionId;
    }

    public void setSubmissionId(String submissionId) {
        this.submissionId = submissionId;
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

    public double getBeatsRuntimePercentile() {
        return beatsRuntimePercentile;
    }

    public void setBeatsRuntimePercentile(double beatsRuntimePercentile) {
        this.beatsRuntimePercentile = beatsRuntimePercentile;
    }

    public double getBeatsMemoryPercentile() {
        return beatsMemoryPercentile;
    }

    public void setBeatsMemoryPercentile(double beatsMemoryPercentile) {
        this.beatsMemoryPercentile = beatsMemoryPercentile;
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

    public Instant getSubmittedAt() {
        return submittedAt;
    }

    public void setSubmittedAt(Instant submittedAt) {
        this.submittedAt = submittedAt;
    }

    public List<TestCaseResultDto> getTestCaseResults() {
        return testCaseResults;
    }

    public void setTestCaseResults(List<TestCaseResultDto> testCaseResults) {
        this.testCaseResults = testCaseResults;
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

    public List<String> getLogs() {
        return logs;
    }

    public void setLogs(List<String> logs) {
        this.logs = logs != null ? logs : new ArrayList<>();
    }
}
