package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

@Schema(description = "Request to stream a live interactive whiteboard Q&A answer anchored to the current lesson")
public class AskWhiteboardRequest {

    @NotBlank(message = "Question is required")
    @Schema(description = "Learner question asked live on the whiteboard", requiredMode = Schema.RequiredMode.REQUIRED)
    private String question;

    @Schema(description = "Current lesson or document title")
    private String title;

    @Schema(description = "Current topic focus")
    private String topic;

    @Schema(description = "Heading of the currently paused whiteboard scene")
    private String currentStepHeading;

    @Schema(description = "Narration excerpt of the currently paused scene for grounded context")
    private String currentStepNarration;

    @Schema(description = "Optional extra context from the PDF or problem description")
    private String contentContext;

    @Schema(description = "Optional studio TTS voice preset identifier (e.g. af_heart)")
    private String voiceId;

    @Schema(description = "Playback speed multiplier for generated audio alignment", defaultValue = "1.0")
    private double speed = 1.0;

    public AskWhiteboardRequest() {}

    public String getQuestion() { return question; }
    public void setQuestion(String question) { this.question = question; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getTopic() { return topic; }
    public void setTopic(String topic) { this.topic = topic; }

    public String getCurrentStepHeading() { return currentStepHeading; }
    public void setCurrentStepHeading(String currentStepHeading) { this.currentStepHeading = currentStepHeading; }

    public String getCurrentStepNarration() { return currentStepNarration; }
    public void setCurrentStepNarration(String currentStepNarration) { this.currentStepNarration = currentStepNarration; }

    public String getContentContext() { return contentContext; }
    public void setContentContext(String contentContext) { this.contentContext = contentContext; }

    public String getVoiceId() { return voiceId; }
    public void setVoiceId(String voiceId) { this.voiceId = voiceId; }

    public double getSpeed() { return speed; }
    public void setSpeed(double speed) { this.speed = speed; }
}
