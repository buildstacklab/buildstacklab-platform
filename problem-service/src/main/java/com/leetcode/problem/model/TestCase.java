package com.leetcode.problem.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import java.util.Objects;

@Entity
@Table(name = "test_cases", indexes = {
    @Index(name = "idx_tc_problem_id", columnList = "problem_id")
})
public class TestCase {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "problem_id", nullable = false, length = 64)
    private String problemId;

    @Column(name = "input", columnDefinition = "TEXT")
    private String input;          // e.g. "nums = [2,7,11,15], target = 9"

    @Column(name = "expected_output", columnDefinition = "TEXT")
    private String expectedOutput; // e.g. "[0,1]"

    @Column(name = "is_sample", nullable = false)
    private boolean isSample;      // true if visible in problem description

    @Column(name = "explanation", columnDefinition = "TEXT")
    private String explanation;

    public TestCase() {
    }

    public TestCase(String id, String problemId, String input, String expectedOutput, boolean isSample, String explanation) {
        this.id = id;
        this.problemId = problemId;
        this.input = input;
        this.expectedOutput = expectedOutput;
        this.isSample = isSample;
        this.explanation = explanation;
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getProblemId() {
        return problemId;
    }

    public void setProblemId(String problemId) {
        this.problemId = problemId;
    }

    public String getInput() {
        return input;
    }

    public void setInput(String input) {
        this.input = input;
    }

    public String getExpectedOutput() {
        return expectedOutput;
    }

    public void setExpectedOutput(String expectedOutput) {
        this.expectedOutput = expectedOutput;
    }

    @JsonProperty("isSample")
    public boolean isSample() {
        return isSample;
    }

    @JsonProperty("isSample")
    public void setSample(boolean sample) {
        isSample = sample;
    }

    @JsonProperty("sample")
    public boolean getSample() {
        return isSample;
    }

    @JsonProperty("sample")
    public void setSampleAlias(boolean sample) {
        this.isSample = sample;
    }

    public String getExplanation() {
        return explanation;
    }

    public void setExplanation(String explanation) {
        this.explanation = explanation;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        TestCase testCase = (TestCase) o;
        return Objects.equals(id, testCase.id);
    }

    @Override
    public int hashCode() {
        return Objects.hash(id);
    }
}
