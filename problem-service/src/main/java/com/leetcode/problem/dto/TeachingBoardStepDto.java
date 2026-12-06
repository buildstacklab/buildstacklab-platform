package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.ArrayList;
import java.util.List;

@Schema(description = "One timed step inside a narrated whiteboard lesson")
public class TeachingBoardStepDto {

    private int stepNumber;
    private String heading;
    private String narration;
    private int durationSec;
    private String takeaway;
    private String workedExample;
    private boolean keepPrevious;
    private String sceneGroup;
    private List<String> cueWords = new ArrayList<>();
    private List<TeachingBoardElementDto> elements = new ArrayList<>();

    public TeachingBoardStepDto() {}

    public TeachingBoardStepDto(int stepNumber, String heading, String narration,
                                int durationSec, List<TeachingBoardElementDto> elements) {
        this.stepNumber = stepNumber;
        this.heading = heading;
        this.narration = narration;
        this.durationSec = durationSec;
        this.elements = elements != null ? elements : new ArrayList<>();
    }

    public int getStepNumber() {
        return stepNumber;
    }

    public void setStepNumber(int stepNumber) {
        this.stepNumber = stepNumber;
    }

    public String getHeading() {
        return heading;
    }

    public void setHeading(String heading) {
        this.heading = heading;
    }

    public String getNarration() {
        return narration;
    }

    public void setNarration(String narration) {
        this.narration = narration;
    }

    public int getDurationSec() {
        return durationSec;
    }

    public void setDurationSec(int durationSec) {
        this.durationSec = durationSec;
    }

    public List<TeachingBoardElementDto> getElements() {
        return elements;
    }

    public void setElements(List<TeachingBoardElementDto> elements) {
        this.elements = elements != null ? elements : new ArrayList<>();
    }

    public String getTakeaway() {
        return takeaway;
    }

    public void setTakeaway(String takeaway) {
        this.takeaway = takeaway;
    }

    public String getWorkedExample() {
        return workedExample;
    }

    public void setWorkedExample(String workedExample) {
        this.workedExample = workedExample;
    }

    public List<String> getCueWords() {
        return cueWords;
    }

    public void setCueWords(List<String> cueWords) {
        this.cueWords = cueWords != null ? cueWords : new ArrayList<>();
    }

    public boolean isKeepPrevious() {
        return keepPrevious;
    }

    public void setKeepPrevious(boolean keepPrevious) {
        this.keepPrevious = keepPrevious;
    }

    public String getSceneGroup() {
        return sceneGroup;
    }

    public void setSceneGroup(String sceneGroup) {
        this.sceneGroup = sceneGroup;
    }
}
