package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/** Request payload to append new, non-duplicate problems generated from an already-ingested document. */
@Schema(description = "Request payload to generate additional distinct problems from an ingested document")
public class GenerateMoreProblemsRequest {

    @Schema(description = "Target learning track (defaults to document's existing track)", example = "ALGORITHMS")
    private String track;

    @Schema(description = "Number of additional EASY problems to generate", example = "1", minimum = "0", maximum = "5")
    private Integer easyCount;

    @Schema(description = "Number of additional MEDIUM problems to generate", example = "1", minimum = "0", maximum = "5")
    private Integer mediumCount;

    @Schema(description = "Number of additional HARD problems to generate", example = "0", minimum = "0", maximum = "5")
    private Integer hardCount;

    @Schema(description = "Number of additional SUPER_HARD problems to generate", example = "0", minimum = "0", maximum = "5")
    private Integer superHardCount;

    @Schema(description = "Optional topic or section focus hint to guide new problems", example = "Focus on B+ tree splits")
    private String focusHint;

    public GenerateMoreProblemsRequest() {
    }

    public GenerateMoreProblemsRequest(String track, Integer easyCount, Integer mediumCount, Integer hardCount, String focusHint) {
        this(track, easyCount, mediumCount, hardCount, 0, focusHint);
    }

    public GenerateMoreProblemsRequest(String track, Integer easyCount, Integer mediumCount, Integer hardCount, Integer superHardCount, String focusHint) {
        this.track = track;
        this.easyCount = easyCount;
        this.mediumCount = mediumCount;
        this.hardCount = hardCount;
        this.superHardCount = superHardCount;
        this.focusHint = focusHint;
    }

    public String getTrack() {
        return track;
    }

    public void setTrack(String track) {
        this.track = track;
    }

    public Integer getEasyCount() {
        return easyCount;
    }

    public void setEasyCount(Integer easyCount) {
        this.easyCount = easyCount;
    }

    public Integer getMediumCount() {
        return mediumCount;
    }

    public void setMediumCount(Integer mediumCount) {
        this.mediumCount = mediumCount;
    }

    public Integer getHardCount() {
        return hardCount;
    }

    public void setHardCount(Integer hardCount) {
        this.hardCount = hardCount;
    }

    public Integer getSuperHardCount() {
        return superHardCount;
    }

    public void setSuperHardCount(Integer superHardCount) {
        this.superHardCount = superHardCount;
    }

    public String getFocusHint() {
        return focusHint;
    }

    public void setFocusHint(String focusHint) {
        this.focusHint = focusHint;
    }
}
