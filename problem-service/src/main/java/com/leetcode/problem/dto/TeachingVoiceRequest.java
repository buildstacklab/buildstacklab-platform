package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "Text-to-speech synthesis request for a single whiteboard teaching step")
public class TeachingVoiceRequest {

    @NotBlank(message = "Narration text is required")
    @Size(max = 2500, message = "Narration text must be at most 2500 characters")
    private String text;

    @Schema(description = "Optional ElevenLabs voice ID override")
    private String voiceId;

    public TeachingVoiceRequest() {}

    public TeachingVoiceRequest(String text, String voiceId) {
        this.text = text;
        this.voiceId = voiceId;
    }

    public String getText() {
        return text;
    }

    public void setText(String text) {
        this.text = text;
    }

    public String getVoiceId() {
        return voiceId;
    }

    public void setVoiceId(String voiceId) {
        this.voiceId = voiceId;
    }
}
