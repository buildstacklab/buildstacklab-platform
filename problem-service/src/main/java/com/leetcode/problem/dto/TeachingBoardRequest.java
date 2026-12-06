package com.leetcode.problem.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

@Schema(description = "Request to generate a narrated interactive whiteboard teaching lesson from PDF content or a topic")
public class TeachingBoardRequest {

    @Schema(description = "Document or lesson title")
    private String title;

    @NotBlank(message = "Content is required")
    @Schema(description = "Extracted PDF text or study notes to teach", requiredMode = Schema.RequiredMode.REQUIRED)
    private String content;

    @Schema(description = "Optional specific topic or chapter focus within the PDF")
    private String topic;

    @Min(2)
    @Max(10)
    @Schema(description = "Target lesson length in minutes (2 to 10)", defaultValue = "6")
    private int targetMinutes = 6;

    public TeachingBoardRequest() {}

    public TeachingBoardRequest(String title, String content, String topic, int targetMinutes) {
        this.title = title;
        this.content = content;
        this.topic = topic;
        this.targetMinutes = targetMinutes;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public String getTopic() {
        return topic;
    }

    public void setTopic(String topic) {
        this.topic = topic;
    }

    public int getTargetMinutes() {
        return targetMinutes;
    }

    public void setTargetMinutes(int targetMinutes) {
        this.targetMinutes = targetMinutes;
    }
}
