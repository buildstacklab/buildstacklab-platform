package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Selectable TTS voice preset metadata")
public class TeachingVoiceOptionDto {

    private String id;
    private String label;
    private String provider;
    private String accent;
    private String tone;

    public TeachingVoiceOptionDto() {}

    public TeachingVoiceOptionDto(String id, String label, String provider, String accent, String tone) {
        this.id = id;
        this.label = label;
        this.provider = provider;
        this.accent = accent;
        this.tone = tone;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getLabel() {
        return label;
    }

    public void setLabel(String label) {
        this.label = label;
    }

    public String getProvider() {
        return provider;
    }

    public void setProvider(String provider) {
        this.provider = provider;
    }

    public String getAccent() {
        return accent;
    }

    public void setAccent(String accent) {
        this.accent = accent;
    }

    public String getTone() {
        return tone;
    }

    public void setTone(String tone) {
        this.tone = tone;
    }
}
