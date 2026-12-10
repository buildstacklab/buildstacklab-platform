package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;

import java.util.*;

/**
 * Pluggable extension point for adding new specialized engineering lab types (e.g. ML/PyTorch, Frontend, Rust)
 * with minimal code: each track defines only its prompt/problem synthesis, test generation, and validation judge.
 */
public interface LabTrackPlugin {

    record RegeneratedSuite(List<TestCase> testCases, String updatedHarnessCode) {}

    TrackType track();

    /** Extracts a track-relevant excerpt from uploaded document text. */
    default String extractPromptExcerpt(String content, int maxChars) {
        if (content == null || content.isBlank()) return "";
        String trimmed = content.trim();
        return trimmed.length() > maxChars ? trimmed.substring(0, maxChars) : trimmed;
    }

    /** 1. Problem Description & Generation prompt. */
    String buildGenerationPrompt(String documentTitle, String excerpt, int easyCount, int mediumCount, int hardCount);

    default String buildGenerationPrompt(String documentTitle, String excerpt,
                                         int easyCount, int mediumCount, int hardCount, int superHardCount) {
        return buildGenerationPrompt(documentTitle, excerpt, easyCount, mediumCount, hardCount);
    }

    /** Offline fallback generator when no remote LLM or CLI is available. */
    List<Problem> generateFallbackProblems(String courseId, String documentId, String documentTitle,
                                           String content, int easyCount, int mediumCount, int hardCount);

    default List<Problem> generateFallbackProblems(String courseId, String documentId, String documentTitle,
                                                   String content, int easyCount, int mediumCount,
                                                   int hardCount, int superHardCount) {
        return generateFallbackProblems(courseId, documentId, documentTitle, content, easyCount, mediumCount, hardCount);
    }

    default String defaultTitlePrefix() {
        return "Lab ";
    }

    default String defaultCategory() {
        return "Engineering";
    }

    default List<String> defaultInvariants() {
        return List.of();
    }

    default List<String> defaultConstraints() {
        return List.of("Handle edge cases and invalid inputs cleanly");
    }

    default List<String> defaultTags() {
        return List.of(track().name());
    }

    default boolean allowAllStarterLanguages() {
        return true;
    }

    default String sanitizeTestHarness(String rawHarness, String problemTitle) {
        return rawHarness;
    }

    /** 2. Test Generation & Regeneration. */
    List<TestCase> createDefaultTestCases(Problem problem);

    default String buildTestRegenerationPrompt(Problem problem) {
        return null;
    }

    default List<TestCase> regenerateTestCasesOffline(Problem problem) {
        return createDefaultTestCases(problem);
    }

    /** 3. Validation / Execution. */
    CodeExecutionJudge.JudgeResult evaluate(Problem problem, String language, String userCode, List<TestCase> testCases);

    static RegeneratedSuite parseJsonTestSuite(Problem problem, String jsonStr,
                                               ObjectMapper mapper, boolean sanitizeTsHarness,
                                               NodeHarnessRunner runner) throws Exception {
        JsonNode root = mapper.readTree(jsonStr);
        JsonNode tcArray = root.path("testCases");
        if (!tcArray.isArray() || tcArray.isEmpty()) {
            if (root.isArray() && !root.isEmpty()) {
                tcArray = root;
            } else {
                throw new RuntimeException("No testCases array found in regeneration response");
            }
        }

        List<TestCase> cases = new ArrayList<>();
        int idx = 1;
        String problemId = problem.getId();
        for (JsonNode node : tcArray) {
            String input = node.path("input").asText("").trim();
            String expected = node.path("expectedOutput").asText("").trim();
            if (expected.isBlank()) {
                expected = node.path("output").asText("").trim();
            }
            boolean isSample = node.path("isSample").asBoolean(idx <= 2);
            String explanation = node.path("explanation").asText("").trim();
            if (!input.isBlank() && !expected.isBlank()) {
                cases.add(new TestCase(
                        "tc_" + problemId + "_" + idx,
                        problemId,
                        input,
                        expected,
                        isSample,
                        explanation.isBlank() ? "Validation scenario " + idx : explanation
                ));
                idx++;
            }
        }

        String updatedHarness = null;
        if (sanitizeTsHarness && root.hasNonNull("testHarnessCode")) {
            String raw = root.get("testHarnessCode").asText().trim();
            if (runner == null || runner.isValidTypeScriptModule(raw)) {
                updatedHarness = raw;
            }
        }
        return new RegeneratedSuite(cases, updatedHarness);
    }
}
