package com.leetcode.problem.model;

import jakarta.persistence.*;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Entity
@Table(name = "problems")
public class Problem {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "title", nullable = false)
    private String title;

    @Column(name = "slug", nullable = false)
    private String slug;

    @Enumerated(EnumType.STRING)
    @Column(name = "difficulty", nullable = false, length = 32)
    private Difficulty difficulty;

    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "course_id", length = 64)
    private String courseId;

    @Column(name = "document_id", length = 64)
    private String documentId;

    @Enumerated(EnumType.STRING)
    @Column(name = "track", length = 32, columnDefinition = "VARCHAR(32)")
    private TrackType track = TrackType.ALGORITHMS;

    @Column(name = "category", length = 64)
    private String category;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "problem_invariants", joinColumns = @JoinColumn(name = "problem_id"))
    @Column(name = "invariant_text", columnDefinition = "TEXT")
    private List<String> invariants = new ArrayList<>();

    @Column(name = "test_harness_code", columnDefinition = "TEXT")
    private String testHarnessCode;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "problem_constraints", joinColumns = @JoinColumn(name = "problem_id"))
    @Column(name = "constraint_text", columnDefinition = "TEXT")
    private List<String> constraints = new ArrayList<>();

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "problem_starter_templates", joinColumns = @JoinColumn(name = "problem_id"))
    @MapKeyColumn(name = "language", length = 32)
    @Column(name = "template_code", columnDefinition = "TEXT")
    private Map<String, String> starterTemplates = new HashMap<>();

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "problem_tags", joinColumns = @JoinColumn(name = "problem_id"))
    @Column(name = "tag_name", length = 64)
    private List<String> tags = new ArrayList<>();

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "problem_test_case_ids", joinColumns = @JoinColumn(name = "problem_id"))
    @Column(name = "test_case_id", length = 64)
    private List<String> testCaseIds = new ArrayList<>();

    @Column(name = "game_intuition", columnDefinition = "TEXT")
    private String gameIntuition;

    @Transient
    private Double acceptanceRate;

    @Transient
    private Integer totalSubmissions;

    @Transient
    private Integer acceptedSubmissions;

    public Problem() {
    }

    public List<String> getTags() {
        return tags;
    }

    public void setTags(List<String> tags) {
        this.tags = tags;
    }

    public Problem(String id, String title, String slug, Difficulty difficulty, String description) {
        this.id = id;
        this.title = title;
        this.slug = slug;
        this.difficulty = difficulty;
        this.description = description;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getSlug() {
        return slug;
    }

    public void setSlug(String slug) {
        this.slug = slug;
    }

    public Difficulty getDifficulty() {
        return difficulty;
    }

    public void setDifficulty(Difficulty difficulty) {
        this.difficulty = difficulty;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public List<String> getConstraints() {
        return constraints;
    }

    public void setConstraints(List<String> constraints) {
        this.constraints = constraints;
    }

    public Map<String, String> getStarterTemplates() {
        return starterTemplates;
    }

    public void setStarterTemplates(Map<String, String> starterTemplates) {
        this.starterTemplates = starterTemplates;
    }

    public List<String> getTestCaseIds() {
        return testCaseIds;
    }

    public void setTestCaseIds(List<String> testCaseIds) {
        this.testCaseIds = testCaseIds;
    }

    public Double getAcceptanceRate() {
        return acceptanceRate;
    }

    public void setAcceptanceRate(Double acceptanceRate) {
        this.acceptanceRate = acceptanceRate;
    }

    public Integer getTotalSubmissions() {
        return totalSubmissions;
    }

    public void setTotalSubmissions(Integer totalSubmissions) {
        this.totalSubmissions = totalSubmissions;
    }

    public Integer getAcceptedSubmissions() {
        return acceptedSubmissions;
    }

    public void setAcceptedSubmissions(Integer acceptedSubmissions) {
        this.acceptedSubmissions = acceptedSubmissions;
    }

    public String getCourseId() {
        return courseId;
    }

    public void setCourseId(String courseId) {
        this.courseId = courseId;
    }

    public String getDocumentId() {
        return documentId;
    }

    public void setDocumentId(String documentId) {
        this.documentId = documentId;
    }

    public TrackType getTrack() {
        return track;
    }

    public void setTrack(TrackType track) {
        this.track = track;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public List<String> getInvariants() {
        return invariants;
    }

    public void setInvariants(List<String> invariants) {
        this.invariants = invariants;
    }

    public String getTestHarnessCode() {
        return testHarnessCode;
    }

    public void setTestHarnessCode(String testHarnessCode) {
        this.testHarnessCode = testHarnessCode;
    }

    public String getGameIntuition() {
        return gameIntuition;
    }

    public void setGameIntuition(String gameIntuition) {
        this.gameIntuition = gameIntuition;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        Problem problem = (Problem) o;
        return Objects.equals(id, problem.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
