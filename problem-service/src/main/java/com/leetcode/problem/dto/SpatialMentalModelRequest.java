package com.leetcode.problem.dto;

public class SpatialMentalModelRequest {
    private String content;
    private String context;
    private String documentTitle;
    private boolean forceRegenerate;
    private String userFeedback;
    private String customInput;
    private String preferredVisualKind;
    private String focusMode;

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

    public String getUserFeedback() {
        return userFeedback;
    }

    public void setUserFeedback(String userFeedback) {
        this.userFeedback = userFeedback;
    }

    public String getCustomInput() {
        return customInput;
    }

    public void setCustomInput(String customInput) {
        this.customInput = customInput;
    }

    public String getPreferredVisualKind() {
        return preferredVisualKind;
    }

    public void setPreferredVisualKind(String preferredVisualKind) {
        this.preferredVisualKind = preferredVisualKind;
    }

    public String getFocusMode() {
        return focusMode;
    }

    public void setFocusMode(String focusMode) {
        this.focusMode = focusMode;
    }
}
