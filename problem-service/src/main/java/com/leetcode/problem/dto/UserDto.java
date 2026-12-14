package com.leetcode.problem.dto;

public class UserDto {
    private String id;
    private String email;
    private String fullName;
    private String role;
    private String avatarUrl;
    private String plan;
    private int aiLessonsUsed;
    private int aiLessonsLimit;

    public UserDto() {}

    public UserDto(String id, String email, String fullName, String role, String avatarUrl) {
        this(id, email, fullName, role, avatarUrl, "FREE", 0, 20);
    }

    public UserDto(String id, String email, String fullName, String role, String avatarUrl,
                   String plan, int aiLessonsUsed, int aiLessonsLimit) {
        this.id = id;
        this.email = email;
        this.fullName = fullName;
        this.role = role;
        this.avatarUrl = avatarUrl;
        this.plan = plan;
        this.aiLessonsUsed = aiLessonsUsed;
        this.aiLessonsLimit = aiLessonsLimit;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
    }

    public String getRole() {
        return role;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public String getAvatarUrl() {
        return avatarUrl;
    }

    public void setAvatarUrl(String avatarUrl) {
        this.avatarUrl = avatarUrl;
    }

    public String getPlan() {
        return plan;
    }

    public void setPlan(String plan) {
        this.plan = plan;
    }

    public int getAiLessonsUsed() {
        return aiLessonsUsed;
    }

    public void setAiLessonsUsed(int aiLessonsUsed) {
        this.aiLessonsUsed = aiLessonsUsed;
    }

    public int getAiLessonsLimit() {
        return aiLessonsLimit;
    }

    public void setAiLessonsLimit(int aiLessonsLimit) {
        this.aiLessonsLimit = aiLessonsLimit;
    }
}
