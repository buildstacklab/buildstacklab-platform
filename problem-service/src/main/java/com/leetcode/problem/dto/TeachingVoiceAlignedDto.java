package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.ArrayList;
import java.util.List;

@Schema(description = "Synthesized voice audio payload with per-word alignment timestamps and cache metadata")
public class TeachingVoiceAlignedDto {

    private String audioBase64;
    private String mimeType = "audio/mpeg";
    private int durationMs;
    private boolean cached;
    private List<VoiceWordTimingDto> words = new ArrayList<>();

    public TeachingVoiceAlignedDto() {}

    public TeachingVoiceAlignedDto(String audioBase64, String mimeType, int durationMs,
                                   boolean cached, List<VoiceWordTimingDto> words) {
        this.audioBase64 = audioBase64;
        this.mimeType = mimeType;
        this.durationMs = durationMs;
        this.cached = cached;
        this.words = words != null ? words : new ArrayList<>();
    }

    public String getAudioBase64() {
        return audioBase64;
    }

    public void setAudioBase64(String audioBase64) {
        this.audioBase64 = audioBase64;
    }

    public String getMimeType() {
        return mimeType;
    }

    public void setMimeType(String mimeType) {
        this.mimeType = mimeType;
    }

    public int getDurationMs() {
        return durationMs;
    }

    public void setDurationMs(int durationMs) {
        this.durationMs = durationMs;
    }

    public boolean isCached() {
        return cached;
    }

    public void setCached(boolean cached) {
        this.cached = cached;
    }

    public List<VoiceWordTimingDto> getWords() {
        return words;
    }

    public void setWords(List<VoiceWordTimingDto> words) {
        this.words = words != null ? words : new ArrayList<>();
    }
}
