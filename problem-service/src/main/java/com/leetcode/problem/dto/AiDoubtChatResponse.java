package com.leetcode.problem.dto;

public class AiDoubtChatResponse {
    private String reply;

    public AiDoubtChatResponse() {}

    public AiDoubtChatResponse(String reply) {
        this.reply = reply;
    }

    public String getReply() {
        return reply;
    }

    public void setReply(String reply) {
        this.reply = reply;
    }
}
