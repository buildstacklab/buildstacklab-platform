package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TrackType;
import org.junit.jupiter.api.Test;

import java.util.Iterator;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class FallbackProblemCatalogTest {

    @Test
    void allExternalizedTrackFallbackPresetsAndPromptsLoadCleanly() {
        FallbackProblemCatalog catalog = new FallbackProblemCatalog(new ObjectMapper(), null, null);
        int totalPresets = 0;

        for (TrackType track : List.of(TrackType.ALGORITHMS, TrackType.SYSTEMS, TrackType.DATABASE, TrackType.SYS_DESIGN)) {
            JsonNode tree = catalog.getCatalog(track);
            assertNotNull(tree, "Catalog missing for " + track);
            assertTrue(tree.isObject() && !tree.isEmpty(), "Catalog empty for " + track);

            Iterator<String> keys = tree.fieldNames();
            while (keys.hasNext()) {
                String key = keys.next();
                Problem p = catalog.instantiatePreset(track, key, "c1", "d1");
                assertNotNull(p.getTitle(), "Missing title for " + track + "/" + key);
                assertFalse(p.getTitle().isBlank(), "Blank title for " + track + "/" + key);
                assertNotNull(p.getStarterTemplates(), "Missing starterTemplates for " + track + "/" + key);
                assertFalse(p.getStarterTemplates().isEmpty(), "Empty starterTemplates for " + track + "/" + key);
                totalPresets++;
            }
        }
        assertEquals(38, totalPresets);

        AiProblemGeneratorService generator = new AiProblemGeneratorService(null, null);
        for (TrackType track : TrackType.values()) {
            String prompt = generator.buildPromptForTrack(track, "Course PDF", "Sample document text", 2000, 1, 2, 1);
            assertFalse(prompt.isBlank(), "Prompt blank for " + track);
            assertFalse(prompt.contains("{{"), "Unresolved placeholder in prompt for " + track);
            assertTrue(prompt.contains("Course PDF"));
        }

        for (String regenPrompt : List.of("/prompts/test-regen-algorithms.txt", "/prompts/test-regen-sdk.txt")) {
            String content = generator.loadPromptResource(regenPrompt);
            assertFalse(content.isBlank());
            assertTrue(content.contains("{{TITLE}}"));
        }
    }

    @Test
    void fallbackRoutingGeneratesExactCountsPerTrack() {
        FallbackProblemCatalog catalog = new FallbackProblemCatalog(new ObjectMapper(), null, null);

        List<Problem> algo = catalog.generateProblems(TrackType.ALGORITHMS, "c1", "d1", "Graph Algorithms", "dijkstra bfs", 1, 2, 1);
        assertEquals(4, algo.size());

        List<Problem> sys = catalog.generateProblems(TrackType.SYSTEMS, "c1", "d1", "Virtual Memory", "paging tlb", 1, 1, 1);
        assertEquals(3, sys.size());
        assertTrue(sys.stream().allMatch(p -> p.getTrack() == TrackType.SYSTEMS));

        List<Problem> db = catalog.generateProblems(TrackType.DATABASE, "c1", "d1", "LSM Storage", "memtable sstable compaction", 1, 1, 1);
        assertEquals(3, db.size());
        assertTrue(db.stream().allMatch(p -> p.getTrack() == TrackType.DATABASE));

        List<Problem> sysDesign = catalog.generateProblems(TrackType.SYS_DESIGN, "c1", "d1", "Payments", "idempotent webhook ledger", 1, 1, 1);
        assertEquals(3, sysDesign.size());
        assertTrue(sysDesign.stream().allMatch(p -> p.getTrack() == TrackType.SYS_DESIGN));

        for (TrackType track : TrackType.values()) {
            List<Problem> superHardOnly = catalog.generateProblems(track, "c1", "d1", "Advanced Spec", "consensus", 0, 0, 0, 1, java.util.Set.of());
            assertEquals(1, superHardOnly.size(), "Expected 1 SUPER_HARD preset for " + track);
            assertEquals(Difficulty.SUPER_HARD, superHardOnly.get(0).getDifficulty(), "Expected SUPER_HARD difficulty for " + track);
        }

        assertEquals(Difficulty.SUPER_HARD, Difficulty.fromString("SUPER_HARD"));
        assertEquals(Difficulty.SUPER_HARD, Difficulty.fromString("super hard"));
        assertEquals(Difficulty.SUPER_HARD, Difficulty.fromString("super-hard"));
        assertNull(Difficulty.fromString("invalid_tier"));
    }
}
