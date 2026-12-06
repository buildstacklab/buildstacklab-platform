package com.leetcode.problem.dto;

/** Request payload to set or toggle a problem tag for the authenticated user. */
public class ProblemTagRequest {
    private String tag;
    private Boolean enabled;

    public ProblemTagRequest() {}

    public ProblemTagRequest(String tag, Boolean enabled) {
        this.tag = tag;
        this.enabled = enabled;
    }

    public String getTag() {
        return tag;
    }

    public void setTag(String tag) {
        this.tag = tag;
    }

    public Boolean getEnabled() {
        return enabled;
    }

    public void setEnabled(Boolean enabled) {
        this.enabled = enabled;
    }
}
