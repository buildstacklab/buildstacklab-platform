package com.leetcode.problem.dto;

import com.leetcode.problem.model.SubmissionStatus;
import java.util.ArrayList;
import java.util.List;

public class RunCodeResponse {
    private String problemId;
    private String language;
    private SubmissionStatus status;
    private double runtimeMs;
    private int passedTestCases;
    private int totalTestCases;
    private String compileError;
    private List<TestCaseResultDto> testCaseResults = new ArrayList<>();
    private List<String> logs = new ArrayList<>();

    public RunCodeResponse() {
    }

    public RunCodeResponse(String problemId, String language, SubmissionStatus status, double runtimeMs, int passedTestCases, int totalTestCases, List<TestCaseResultDto> testCaseResults) {
        this.problemId = problemId;
        this.language = language;
        this.status = status;
        this.runtimeMs = runtimeMs;
        this.passedTestCases = passedTestCases;
        this.totalTestCases = totalTestCases;
        this.testCaseResults = testCaseResults;
    }

    public String getCompileError() {
        return compileError;
    }

    public void setCompileError(String compileError) {
        this.compileError = compileError;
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

    public List<TestCaseResultDto> getTestCaseResults() {
        return testCaseResults;
    }

    public void setTestCaseResults(List<TestCaseResultDto> testCaseResults) {
        this.testCaseResults = testCaseResults;
    }

    public List<String> getLogs() {
        return logs;
    }

    public void setLogs(List<String> logs) {
        this.logs = logs != null ? logs : new ArrayList<>();
    }
}
