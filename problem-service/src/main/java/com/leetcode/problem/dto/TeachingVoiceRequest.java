package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "Text-to-speech synthesis request for a single whiteboard teaching step")
public class TeachingVoiceRequest {

    @NotBlank(message = "Narration text is required")
    @Size(max = 2500, message = "Narration text must be at most 2500 characters")
    private String text;

    @Schema(description = "Optional voice ID override (e.g., af_heart for Kokoro or an ElevenLabs voice ID)")
    @Size(max = 64, message = "Voice ID must be at most 64 characters")
    private String voiceId;

    @Schema(description = "Optional TTS provider override: auto, kokoro, or elevenlabs")
    @Size(max = 32, message = "Provider must be at most 32 characters")
    private String provider;

    @DecimalMin(value = "0.5", message = "Speed must be at least 0.5")
    @DecimalMax(value = "2.0", message = "Speed must be at most 2.0")
    @Schema(description = "Optional base synthesis speech speed multiplier (0.5 - 2.0, default 1.0)")
    private Double speed;

    public TeachingVoiceRequest() {}

    public TeachingVoiceRequest(String text, String voiceId) {
        this.text = text;
        this.voiceId = voiceId;
    }

    public TeachingVoiceRequest(String text, String voiceId, String provider, Double speed) {
        this.text = text;
        this.voiceId = voiceId;
        this.provider = provider;
        this.speed = speed;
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

    public String getProvider() {
        return provider;
    }

    public void setProvider(String provider) {
        this.provider = provider;
    }

    public Double getSpeed() {
        return speed;
    }

    public void setSpeed(Double speed) {
        this.speed = speed;
    }
}
