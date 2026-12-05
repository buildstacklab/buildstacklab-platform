package com.leetcode.problem.dto;

/** Request payload to update a resource title (e.g., problem illustration). */
public class TitleUpdateRequest {
    private String title;

    public TitleUpdateRequest() {}

    public TitleUpdateRequest(String title) {
        this.title = title;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }
}
