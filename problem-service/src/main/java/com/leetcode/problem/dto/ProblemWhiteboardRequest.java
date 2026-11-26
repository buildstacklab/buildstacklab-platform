package com.leetcode.problem.dto;

public class ProblemWhiteboardRequest {
    private String data;

    public ProblemWhiteboardRequest() {}

    public ProblemWhiteboardRequest(String data) {
        this.data = data;
    }

    public String getData() {
        return data;
    }

    public void setData(String data) {
        this.data = data;
    }
}
