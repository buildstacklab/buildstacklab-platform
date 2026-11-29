package com.leetcode.problem.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.ArrayList;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public class SpatialAudioScriptDto {
    private String intro;
    private List<SpatialStageDto> stages = new ArrayList<>();
    private String fullNarrationText;

    public SpatialAudioScriptDto() {}

    public SpatialAudioScriptDto(String intro, List<SpatialStageDto> stages, String fullNarrationText) {
        this.intro = intro;
        this.stages = stages != null ? stages : new ArrayList<>();
        this.fullNarrationText = fullNarrationText;
    }

    public String getIntro() {
        return intro;
    }

    public void setIntro(String intro) {
        this.intro = intro;
    }

    public List<SpatialStageDto> getStages() {
        return stages;
    }

    public void setStages(List<SpatialStageDto> stages) {
        this.stages = stages;
    }

    public String getFullNarrationText() {
        return fullNarrationText;
    }

    public void setFullNarrationText(String fullNarrationText) {
        this.fullNarrationText = fullNarrationText;
    }
}
