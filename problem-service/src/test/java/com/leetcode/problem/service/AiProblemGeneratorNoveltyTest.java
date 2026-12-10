package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TrackType;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class AiProblemGeneratorNoveltyTest {

    private final AiProblemGeneratorService service = new AiProblemGeneratorService(null, null);
    private final FallbackProblemCatalog catalog = new FallbackProblemCatalog(new ObjectMapper(), null, null);

    @Test
    void excerptWindowAdvancesAcrossMultiBatchGeneration() {
        StringBuilder doc = new StringBuilder();
        doc.append("INTRODUCTION: Graph Algorithms & Dynamic Programming Overview.\n");
        for (int i = 0; i < 600; i++) {
            doc.append("Section ").append(i).append(": token ").append(i * 17).append(" traversal analysis.\n");
        }
        String content = doc.toString();
        assertTrue(content.length() > 16000);

        String batch1 = service.extractPromptExcerpt(content, TrackType.ALGORITHMS, 8000, 0);
        String batch2 = service.extractPromptExcerpt(content, TrackType.ALGORITHMS, 8000, 2);
        String batch3 = service.extractPromptExcerpt(content, TrackType.ALGORITHMS, 8000, 5);

        assertTrue(batch1.length() <= 8000);
        assertTrue(batch2.length() <= 8000);
        assertTrue(batch2.startsWith("INTRODUCTION:"));
        assertNotEquals(batch1, batch2);
        assertNotEquals(batch2, batch3);
    }

    @Test
    void noveltyPromptIncludesExistingTitlesAndSanitizedFocusHint() {
        Problem existing = new Problem();
        existing.setTitle("Subarray Sum Equals K");
        existing.setDifficulty(Difficulty.MEDIUM);
        existing.setTags(List.of("Prefix Sum", "HashMap"));

        String prompt = service.buildPromptForTrack(
                TrackType.ALGORITHMS,
                "Arrays & Trees",
                "Prefix sums, sliding window, binary trees.",
                4000,
                1, 1, 0,
                List.of(existing),
                "Focus on \"sliding window\"\nmonotonic deque"
        );

        assertTrue(prompt.contains("CRITICAL NOVELTY & NON-DUPLICATION REQUIREMENT"));
        assertTrue(prompt.contains("[MEDIUM] Subarray Sum Equals K (tags: Prefix Sum, HashMap)"));
        assertTrue(prompt.contains("Prioritize topics or concepts related to: \"Focus on 'sliding window' monotonic deque\""));
    }

    @Test
    void normalizeTitleKeyStripsNumberingAndPunctuation() {
        assertEquals("subarray sum equals k", FallbackProblemCatalog.normalizeTitleKey("1. Subarray Sum Equals K"));
        assertEquals("subarray sum equals k", FallbackProblemCatalog.normalizeTitleKey("Subarray Sum Equals K!"));
        assertEquals("", FallbackProblemCatalog.normalizeTitleKey("   "));
    }

    @Test
    void fallbackCatalogProducesDistinctProblemsAcrossBatches() {
        Set<String> excluded = new HashSet<>();
        List<Problem> batch1 = catalog.generateProblems(
                TrackType.ALGORITHMS, "c1", "d1", "Algorithms & Trees",
                "binary search tree traversal", 1, 1, 1, excluded);
        assertEquals(3, batch1.size());
        batch1.forEach(p -> excluded.add(FallbackProblemCatalog.normalizeTitleKey(p.getTitle())));

        List<Problem> batch2 = catalog.generateProblems(
                TrackType.ALGORITHMS, "c1", "d1", "Algorithms & Trees",
                "binary search tree traversal", 1, 1, 1, excluded);
        assertEquals(3, batch2.size());

        Set<String> allTitles = new HashSet<>();
        batch1.forEach(p -> assertTrue(allTitles.add(FallbackProblemCatalog.normalizeTitleKey(p.getTitle()))));
        batch2.forEach(p -> assertTrue(allTitles.add(FallbackProblemCatalog.normalizeTitleKey(p.getTitle())),
                "Expected distinct batch 2 title, got duplicate: " + p.getTitle()));
        assertEquals(6, allTitles.size());
    }

    @Test
    void sdkFallbackProducesDistinctProblemsAcrossBatches() {
        Set<String> excluded = new HashSet<>();
        List<Problem> batch1 = catalog.generateProblems(
                TrackType.SDK, "c1", "d1", "Payments API",
                "{\"openapi\":\"3.0.1\",\"paths\":{\"/v1/charges\":{\"get\":{}}}}",
                1, 1, 0, excluded);
        batch1.forEach(p -> excluded.add(FallbackProblemCatalog.normalizeTitleKey(p.getTitle())));

        List<Problem> batch2 = catalog.generateProblems(
                TrackType.SDK, "c1", "d1", "Payments API",
                "{\"openapi\":\"3.0.1\",\"paths\":{\"/v1/charges\":{\"get\":{}}}}",
                1, 1, 0, excluded);

        assertEquals(2, batch1.size());
        assertEquals(2, batch2.size());
        assertNotEquals(batch1.get(0).getTitle(), batch2.get(0).getTitle());
        assertNotEquals(batch1.get(1).getTitle(), batch2.get(1).getTitle());
    }

    @Test
    void superHardPromptAndFallbackAllocateSuperHardDifficulty() {
        String prompt = service.buildPromptForTrack(
                TrackType.ALGORITHMS,
                "Advanced Trees & Flows",
                "Heavy-light decomposition, convex hull trick, min-cost max-flow.",
                4000,
                0, 0, 0, 1,
                List.of(),
                "Convex hull optimization"
        );
        assertTrue(prompt.contains("EXACTLY 1"));
        assertTrue(prompt.contains("\"difficulty\": \"SUPER_HARD\""));

        List<Problem> superHardFallback = catalog.generateProblems(
                TrackType.ALGORITHMS, "c1", "d1", "Trees & DP",
                "divide and conquer", 0, 0, 1, 1, new HashSet<>());
        assertEquals(2, superHardFallback.size());
        assertEquals(1L, superHardFallback.stream().filter(p -> p.getDifficulty() == Difficulty.HARD).count());
        assertEquals(1L, superHardFallback.stream().filter(p -> p.getDifficulty() == Difficulty.SUPER_HARD).count());
    }
}
