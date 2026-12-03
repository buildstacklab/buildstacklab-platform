package com.leetcode.problem.dto;

public class SpatialMentalModelRequest {
    private String content;
    private String context;
    private String documentTitle;
    private boolean forceRegenerate;

    public SpatialMentalModelRequest() {}

    public SpatialMentalModelRequest(String content, String context, String documentTitle) {
        this.content = content;
        this.context = context;
        this.documentTitle = documentTitle;
    }

    public SpatialMentalModelRequest(String content, String context, String documentTitle, boolean forceRegenerate) {
        this.content = content;
        this.context = context;
        this.documentTitle = documentTitle;
        this.forceRegenerate = forceRegenerate;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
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

    public boolean isForceRegenerate() {
        return forceRegenerate;
    }

    public void setForceRegenerate(boolean forceRegenerate) {
        this.forceRegenerate = forceRegenerate;
    }
}
