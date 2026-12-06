package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.ArrayList;
import java.util.List;

@Schema(description = "Complete narrated multi-step whiteboard lesson storyboard")
public class TeachingBoardLessonDto {

    private String title;
    private String topic;
    private String summary;
    private int estimatedMinutes;
    private String sourceMode;
    private String concreteExample;
    private String pedagogyMode;
    private List<TeachingBoardStepDto> steps = new ArrayList<>();

    public TeachingBoardLessonDto() {}

    public TeachingBoardLessonDto(String title, String topic, String summary,
                                  int estimatedMinutes, String sourceMode,
                                  List<TeachingBoardStepDto> steps) {
        this.title = title;
        this.topic = topic;
        this.summary = summary;
        this.estimatedMinutes = estimatedMinutes;
        this.sourceMode = sourceMode;
        this.steps = steps != null ? steps : new ArrayList<>();
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getTopic() {
        return topic;
    }

    public void setTopic(String topic) {
        this.topic = topic;
    }

    public String getSummary() {
        return summary;
    }

    public void setSummary(String summary) {
        this.summary = summary;
    }

    public int getEstimatedMinutes() {
        return estimatedMinutes;
    }

    public void setEstimatedMinutes(int estimatedMinutes) {
        this.estimatedMinutes = estimatedMinutes;
    }

    public String getSourceMode() {
        return sourceMode;
    }

    public void setSourceMode(String sourceMode) {
        this.sourceMode = sourceMode;
    }

    public List<TeachingBoardStepDto> getSteps() {
        return steps;
    }

    public void setSteps(List<TeachingBoardStepDto> steps) {
        this.steps = steps != null ? steps : new ArrayList<>();
    }

    public String getConcreteExample() {
        return concreteExample;
    }

    public void setConcreteExample(String concreteExample) {
        this.concreteExample = concreteExample;
    }

    public String getPedagogyMode() {
        return pedagogyMode;
    }

    public void setPedagogyMode(String pedagogyMode) {
        this.pedagogyMode = pedagogyMode;
    }
}
