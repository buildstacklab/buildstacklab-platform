package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public class SpatialStageDto {
    private String phase;
    private String instruction;
    private int durationSeconds;
    private String actionHighlight;

    public SpatialStageDto() {}

    public SpatialStageDto(String phase, String instruction, int durationSeconds, String actionHighlight) {
        this.phase = phase;
        this.instruction = instruction;
        this.durationSeconds = durationSeconds;
        this.actionHighlight = actionHighlight;
    }

    public String getPhase() {
        return phase;
    }

    public void setPhase(String phase) {
        this.phase = phase;
    }

    public String getInstruction() {
        return instruction;
    }

    public void setInstruction(String instruction) {
        this.instruction = instruction;
    }

    public int getDurationSeconds() {
        return durationSeconds;
    }

    public void setDurationSeconds(int durationSeconds) {
        this.durationSeconds = durationSeconds;
    }

    public String getActionHighlight() {
        return actionHighlight;
    }

    public void setActionHighlight(String actionHighlight) {
        this.actionHighlight = actionHighlight;
    }
}
