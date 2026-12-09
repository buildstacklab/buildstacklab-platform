package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Start and end timestamps (in milliseconds) for one spoken word")
public class VoiceWordTimingDto {

    private String word;
    private int startMs;
    private int endMs;

    public VoiceWordTimingDto() {}

    public VoiceWordTimingDto(String word, int startMs, int endMs) {
        this.word = word;
        this.startMs = startMs;
        this.endMs = endMs;
    }

    public String getWord() {
        return word;
    }

    public void setWord(String word) {
        this.word = word;
    }

    public int getStartMs() {
        return startMs;
    }

    public void setStartMs(int startMs) {
        this.startMs = startMs;
    }

    public int getEndMs() {
        return endMs;
    }

    public void setEndMs(int endMs) {
        this.endMs = endMs;
    }
}
