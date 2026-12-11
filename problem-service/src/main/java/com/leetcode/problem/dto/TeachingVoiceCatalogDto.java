package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.ArrayList;
import java.util.List;

@Schema(description = "Available backend TTS providers and curated voice presets for whiteboard narration")
public class TeachingVoiceCatalogDto {

    private boolean available;
    private String activeProvider;
    private String defaultVoiceId;
    private List<TeachingVoiceOptionDto> voices = new ArrayList<>();

    public TeachingVoiceCatalogDto() {}

    public TeachingVoiceCatalogDto(boolean available, String activeProvider, String defaultVoiceId,
                                 List<TeachingVoiceOptionDto> voices) {
        this.available = available;
        this.activeProvider = activeProvider;
        this.defaultVoiceId = defaultVoiceId;
        this.voices = voices != null ? voices : new ArrayList<>();
    }

    public boolean isAvailable() {
        return available;
    }

    public void setAvailable(boolean available) {
        this.available = available;
    }

    public String getActiveProvider() {
        return activeProvider;
    }

    public void setActiveProvider(String activeProvider) {
        this.activeProvider = activeProvider;
    }

    public String getDefaultVoiceId() {
        return defaultVoiceId;
    }

    public void setDefaultVoiceId(String defaultVoiceId) {
        this.defaultVoiceId = defaultVoiceId;
    }

    public List<TeachingVoiceOptionDto> getVoices() {
        return voices;
    }

    public void setVoices(List<TeachingVoiceOptionDto> voices) {
        this.voices = voices != null ? voices : new ArrayList<>();
    }
}
