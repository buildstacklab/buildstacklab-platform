package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;
import java.util.Map;

/** Per-user problem tags snapshot returned by read and mutation tag endpoints. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class UserTagsSnapshotDto {
    private Map<String, List<String>> tagsByProblem;
    private List<String> availableTags;
    private List<String> systemTags;
    private String problemId;
    private String tag;
    private Boolean enabled;
    private String deletedTag;

    public UserTagsSnapshotDto() {}

    public UserTagsSnapshotDto(
            Map<String, List<String>> tagsByProblem,
            List<String> availableTags,
            List<String> systemTags) {
        this.tagsByProblem = tagsByProblem;
        this.availableTags = availableTags;
        this.systemTags = systemTags;
    }

    public Map<String, List<String>> getTagsByProblem() {
        return tagsByProblem;
    }

    public void setTagsByProblem(Map<String, List<String>> tagsByProblem) {
        this.tagsByProblem = tagsByProblem;
    }

    public List<String> getAvailableTags() {
        return availableTags;
    }

    public void setAvailableTags(List<String> availableTags) {
        this.availableTags = availableTags;
    }

    public List<String> getSystemTags() {
        return systemTags;
    }

    public void setSystemTags(List<String> systemTags) {
        this.systemTags = systemTags;
    }

    public String getProblemId() {
        return problemId;
    }

    public void setProblemId(String problemId) {
        this.problemId = problemId;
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

    public String getDeletedTag() {
        return deletedTag;
    }

    public void setDeletedTag(String deletedTag) {
        this.deletedTag = deletedTag;
    }
}
