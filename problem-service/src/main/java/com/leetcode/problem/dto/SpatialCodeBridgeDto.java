package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public class SpatialCodeBridgeDto {
    private String invariantSummary;
    private String timeComplexity;
    private String spaceComplexity;
    private String starterSnippet;

    public SpatialCodeBridgeDto() {}

    public SpatialCodeBridgeDto(String invariantSummary, String timeComplexity, String spaceComplexity, String starterSnippet) {
        this.invariantSummary = invariantSummary;
        this.timeComplexity = timeComplexity;
        this.spaceComplexity = spaceComplexity;
        this.starterSnippet = starterSnippet;
    }

    public String getInvariantSummary() {
        return invariantSummary;
    }

    public void setInvariantSummary(String invariantSummary) {
        this.invariantSummary = invariantSummary;
    }

    public String getTimeComplexity() {
        return timeComplexity;
    }

    public void setTimeComplexity(String timeComplexity) {
        this.timeComplexity = timeComplexity;
    }

    public String getSpaceComplexity() {
        return spaceComplexity;
    }

    public void setSpaceComplexity(String spaceComplexity) {
        this.spaceComplexity = spaceComplexity;
    }

    public String getStarterSnippet() {
        return starterSnippet;
    }

    public void setStarterSnippet(String starterSnippet) {
        this.starterSnippet = starterSnippet;
    }
}
