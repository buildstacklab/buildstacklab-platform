package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;

import java.util.ArrayList;
import java.util.List;

@Schema(description = "Single incremental SSE event emitted during live streaming whiteboard Q&A")
public class WhiteboardStreamBeatEvent {

    @Schema(description = "Event kind: heading | beat | done | error", example = "beat")
    private String eventType;

    @Schema(description = "Zero-based monotonic beat sequence index")
    private int beatIndex;

    @Schema(description = "Concise Q&A slide heading")
    private String heading;

    @Schema(description = "Single concise spoken sentence synced to this beat")
    private String speak;

    @Schema(description = "Visual primitive drawn onto the Q&A sheet during this beat")
    private TeachingBoardElementDto element;

    @Schema(description = "Base64-encoded sentence MP3 when studio TTS synthesized audio")
    private String audioBase64;

    @Schema(description = "Audio MIME type (e.g. audio/mpeg)")
    private String mimeType;

    @Schema(description = "Word-level alignment timings relative to this beat audio")
    private List<VoiceWordTimingDto> words = new ArrayList<>();

    @Schema(description = "Beat playback duration in milliseconds")
    private double durationMs;

    @Schema(description = "TTS provider used: kokoro | elevenlabs | browser")
    private String provider;

    @Schema(description = "Optional status or error detail")
    private String message;

    public WhiteboardStreamBeatEvent() {}

    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }

    public int getBeatIndex() { return beatIndex; }
    public void setBeatIndex(int beatIndex) { this.beatIndex = beatIndex; }

    public String getHeading() { return heading; }
    public void setHeading(String heading) { this.heading = heading; }

    public String getSpeak() { return speak; }
    public void setSpeak(String speak) { this.speak = speak; }

    public TeachingBoardElementDto getElement() { return element; }
    public void setElement(TeachingBoardElementDto element) { this.element = element; }

    public String getAudioBase64() { return audioBase64; }
    public void setAudioBase64(String audioBase64) { this.audioBase64 = audioBase64; }

    public String getMimeType() { return mimeType; }
    public void setMimeType(String mimeType) { this.mimeType = mimeType; }

    public List<VoiceWordTimingDto> getWords() { return words; }
    public void setWords(List<VoiceWordTimingDto> words) {
        this.words = words != null ? words : new ArrayList<>();
    }

    public double getDurationMs() { return durationMs; }
    public void setDurationMs(double durationMs) { this.durationMs = durationMs; }

    public String getProvider() { return provider; }
    public void setProvider(String provider) { this.provider = provider; }

    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }
}
