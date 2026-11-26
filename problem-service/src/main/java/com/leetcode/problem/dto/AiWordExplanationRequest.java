package com.leetcode.problem.dto;

public class AiWordExplanationRequest {
    private String word;
    private String context;
    private String documentTitle;

    public AiWordExplanationRequest() {}

    public AiWordExplanationRequest(String word, String context, String documentTitle) {
        this.word = word;
        this.context = context;
        this.documentTitle = documentTitle;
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
}
