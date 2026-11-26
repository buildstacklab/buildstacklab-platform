package com.leetcode.problem.dto;

import java.util.List;

public class AiDoubtChatRequest {
    private String word;
    private String context;
    private String documentTitle;
    private String question;
    private List<ChatMessageDto> history;

    public AiDoubtChatRequest() {}

    public AiDoubtChatRequest(String word, String context, String documentTitle, String question, List<ChatMessageDto> history) {
        this.word = word;
        this.context = context;
        this.documentTitle = documentTitle;
        this.question = question;
        this.history = history;
    }

    public String getWord() {
        return word;
    }

    public void setWord(String word) {
        this.word = word;
    }

    public String getContext() {
        return context;
    }

    public void setContext(String context) {
        this.context = context;
    }

    public String getDocumentTitle() {
        return documentTitle;
    }

    public void setDocumentTitle(String documentTitle) {
        this.documentTitle = documentTitle;
    }

    public String getQuestion() {
        return question;
    }

    public void setQuestion(String question) {
        this.question = question;
    }

    public List<ChatMessageDto> getHistory() {
        return history;
    }

    public void setHistory(List<ChatMessageDto> history) {
        this.history = history;
    }
}
