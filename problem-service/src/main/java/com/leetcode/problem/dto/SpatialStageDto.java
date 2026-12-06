package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.media.Schema;

@JsonIgnoreProperties(ignoreUnknown = true)
public class SpatialStageDto {
    private String phase;
    private String title;
    private String instruction;
    private String mentalCue;
    private int durationSeconds;
    private String actionHighlight;
    @Schema(implementation = SpatialVisualFrameSchema.class, description = "Polymorphic diagram frame keyed by kind")
    private JsonNode visualFrame;

    public SpatialStageDto() {}

    public SpatialStageDto(String phase, String instruction, int durationSeconds, String actionHighlight) {
        this.phase = phase;
        this.instruction = instruction;
        this.durationSeconds = durationSeconds;
        this.actionHighlight = actionHighlight;
    }

    public SpatialStageDto(
            String phase,
            String title,
            String instruction,
            String mentalCue,
            int durationSeconds,
            String actionHighlight,
            JsonNode visualFrame) {
        this.phase = phase;
        this.title = title;
        this.instruction = instruction;
        this.mentalCue = mentalCue;
        this.durationSeconds = durationSeconds;
        this.actionHighlight = actionHighlight;
        this.visualFrame = visualFrame;
    }

    public String getPhase() {
        return phase;
    }

    public void setPhase(String phase) {
        this.phase = phase;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getInstruction() {
        return instruction;
    }

    public void setInstruction(String instruction) {
        this.instruction = instruction;
    }

    public String getMentalCue() {
        return mentalCue;
    }

    public void setMentalCue(String mentalCue) {
        this.mentalCue = mentalCue;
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

    public JsonNode getVisualFrame() {
        return visualFrame;
    }

    public void setVisualFrame(JsonNode visualFrame) {
        this.visualFrame = visualFrame;
    }
}
