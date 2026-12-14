package com.leetcode.problem.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.Objects;

@Entity
@Table(name = "users", indexes = {
    @Index(name = "idx_user_email", columnList = "email", unique = true)
})
public class User {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "email", nullable = false, unique = true, length = 128)
    private String email;

    @Column(name = "password_hash", nullable = false, length = 256)
    private String passwordHash;

    @Column(name = "full_name", length = 128)
    private String fullName;

    @Column(name = "avatar_url", length = 256)
    private String avatarUrl;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 32)
    private UserRole role = UserRole.LEARNER;

    @Column(name = "token_version", nullable = false, columnDefinition = "INT DEFAULT 0")
    private int tokenVersion = 0;

    @Column(name = "plan", nullable = false, length = 16)
    private String plan = "FREE";

    @Column(name = "stripe_customer_id", length = 128)
    private String billingCustomerId;

    @Column(name = "stripe_subscription_id", length = 128)
    private String billingSubscriptionId;

    @Column(name = "ai_lessons_used", nullable = false)
    private int aiLessonsUsed = 0;

    @Column(name = "usage_reset_at")
    private Instant usageResetAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at")
    private Instant updatedAt = Instant.now();

    public User() {}

    public User(String id, String email, String passwordHash, String fullName, UserRole role) {
        this.id = id;
        this.email = email != null ? email.trim().toLowerCase() : null;
        this.passwordHash = passwordHash;
        this.fullName = fullName;
        this.role = role != null ? role : UserRole.LEARNER;
        this.createdAt = Instant.now();
        this.updatedAt = Instant.now();
    }

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
        this.updatedAt = Instant.now();
        if (this.email != null) {
            this.email = this.email.trim().toLowerCase();
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
        if (this.email != null) {
            this.email = this.email.trim().toLowerCase();
        }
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
        this.email = email != null ? email.trim().toLowerCase() : null;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
    }

    public String getAvatarUrl() {
        return avatarUrl;
    }

    public void setAvatarUrl(String avatarUrl) {
        this.avatarUrl = avatarUrl;
    }

    public UserRole getRole() {
        return role;
    }

    public void setRole(UserRole role) {
        this.role = role;
    }

    public int getTokenVersion() {
        return tokenVersion;
    }

    public void setTokenVersion(int tokenVersion) {
        this.tokenVersion = tokenVersion;
    }

    public void incrementTokenVersion() {
        this.tokenVersion++;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public String getPlan() {
        return plan;
    }

    public void setPlan(String plan) {
        this.plan = plan != null ? plan : "FREE";
    }

    public String getBillingCustomerId() {
        return billingCustomerId;
    }

    public void setBillingCustomerId(String billingCustomerId) {
        this.billingCustomerId = billingCustomerId;
    }

    public String getBillingSubscriptionId() {
        return billingSubscriptionId;
    }

    public void setBillingSubscriptionId(String billingSubscriptionId) {
        this.billingSubscriptionId = billingSubscriptionId;
    }

    public int getAiLessonsUsed() {
        return aiLessonsUsed;
    }

    public void setAiLessonsUsed(int aiLessonsUsed) {
        this.aiLessonsUsed = aiLessonsUsed;
    }

    public Instant getUsageResetAt() {
        return usageResetAt;
    }

    public void setUsageResetAt(Instant usageResetAt) {
        this.usageResetAt = usageResetAt;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof User user)) return false;
        return Objects.equals(id, user.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
