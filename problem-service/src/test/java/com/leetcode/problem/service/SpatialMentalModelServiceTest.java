package com.leetcode.problem.service;

import com.leetcode.problem.dto.SpatialMentalModelDto;
import com.leetcode.problem.dto.SpatialMentalModelRequest;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class SpatialMentalModelServiceTest {

    private final SpatialMentalModelService service = new SpatialMentalModelService();

    @Test
    void testDirectFallbackGeneration() {
        SpatialMentalModelDto twoPointer = service.generateFallback("Two pointer left right sorted array", "");
        assertNotNull(twoPointer);
        assertEquals("ARRAY_TRACK", twoPointer.getArchetype());
        assertNotNull(twoPointer.getSpatialPrime());
        assertNotNull(twoPointer.getAudioScript());
        assertNotNull(twoPointer.getRealityProbe());
        assertNotNull(twoPointer.getCodeBridge());
        assertFalse(twoPointer.getRealityProbe().getOptions().isEmpty());
        assertEquals(0, twoPointer.getRealityProbe().getCorrectOptionIndex());
        assertTrue(twoPointer.getAudioScript().getStages().get(0).getVisualFrame().get("cells").get(0).hasNonNull("reason"));

        SpatialMentalModelDto stack = service.generateFallback("Monotonic stack next greater element", "");
        assertNotNull(stack);
        assertEquals("STACK_VERTICAL", stack.getArchetype());
        assertTrue(stack.getSpatialPrime().getVisualAnchor().toLowerCase().contains("cylinder"));

        SpatialMentalModelDto bst = service.generateFallback("Binary search tree lookup", "");
        assertNotNull(bst);
        assertEquals("TREE_HIERARCHY", bst.getArchetype());
        assertFalse(bst.getAudioScript().getFullNarrationText().isBlank());

        SpatialMentalModelDto slidingWindow = service.generateFallback("Sliding window dynamic frame", "");
        assertNotNull(slidingWindow);
        assertNotNull(slidingWindow.getCodeBridge().getStarterSnippet());

        SpatialMentalModelDto intervals = service.generateFallback("Merge overlapping intervals meeting schedule", "");
        assertNotNull(intervals);
        assertEquals(5, intervals.getAudioScript().getStages().size());
        assertEquals("TIMELINE", intervals.getAudioScript().getStages().get(0).getVisualFrame().get("kind").asText());
        assertFalse(intervals.getAudioScript().getStages().get(0).getVisualFrame().get("bars").isEmpty());

        SpatialMentalModelDto dijkstra = service.generateFallback("Dijkstra shortest path in weighted graph", "");
        assertNotNull(dijkstra);
        assertEquals(5, dijkstra.getAudioScript().getStages().size());
        assertEquals("COMPOSITE", dijkstra.getAudioScript().getStages().get(0).getVisualFrame().get("kind").asText());
        assertEquals(2, dijkstra.getAudioScript().getStages().get(0).getVisualFrame().get("frames").size());
    }

    @Test
    void testAllExternalizedFallbackPresetsAndPromptLoadCleanly() {
        String prompt = service.loadSystemPrompt();
        assertNotNull(prompt);
        assertTrue(prompt.contains("SUPPORTED `visualFrame` SCHEMAS"));

        for (String key : java.util.List.of(
                "unique-bst", "interval-timeline", "composite-graph-heap", "digit-dp",
                "coin-change", "knapsack", "graph", "grid-matrix",
                "stack", "tree", "balance-search", "sliding-window", "two-pointer")) {
            SpatialMentalModelDto preset = service.loadFallbackPreset(key);
            assertNotNull(preset, "Preset should load: " + key);
            assertNotNull(preset.getSpatialPrime(), "spatialPrime missing for " + key);
            assertNotNull(preset.getSpatialPrime().getSvgVisual(), "svgVisual missing for " + key);
            assertNotNull(preset.getAudioScript(), "audioScript missing for " + key);
            assertFalse(preset.getAudioScript().getStages().isEmpty(), "stages empty for " + key);
            assertFalse(preset.getAudioScript().getFullNarrationText().isBlank(), "narration blank for " + key);
            preset.getAudioScript().getStages().forEach(st ->
                    assertTrue(st.getVisualFrame() != null && st.getVisualFrame().hasNonNull("kind"),
                            "visualFrame missing kind for " + key));
            assertNotNull(preset.getRealityProbe(), "realityProbe missing for " + key);
            assertFalse(preset.getRealityProbe().getOptions().isEmpty(), "options empty for " + key);
            assertNotNull(preset.getCodeBridge(), "codeBridge missing for " + key);
        }
    }

    @Test
    void testEndToEndMentalModelGenerationWithNormalization() {
        SpatialMentalModelRequest request = new SpatialMentalModelRequest(
                "Two pointers converging from left and right in a sorted array to find target sum",
                "Array sorting algorithms",
                "Algorithms Masterclass"
        );

        SpatialMentalModelDto model = service.generateMentalModel(request);

        assertNotNull(model, "Model should not be null");
        assertNotNull(model.getSpatialPrime(), "Spatial prime should be present");
        assertNotNull(model.getAudioScript(), "Audio script should be present");
        assertNotNull(model.getRealityProbe(), "Reality probe should be present");
        assertNotNull(model.getCodeBridge(), "Code bridge should be present");

        assertFalse(model.getSpatialPrime().getComponents().isEmpty(), "Components should not be empty");
        assertNotNull(model.getAudioScript().getFullNarrationText(), "Full narration script must exist");
        assertFalse(model.getRealityProbe().getOptions().isEmpty(), "Reality probe must have multiple choice options");
        model.getAudioScript().getStages().forEach(st -> {
            assertNotNull(st.getVisualFrame(), "Each stage should include a visualFrame");
            assertTrue(st.getVisualFrame().hasNonNull("kind"), "Each visualFrame should include a kind");
        });
    }

    @Test
    void testRegenerationGuidanceAndCacheKeyIsolation() {
        SpatialMentalModelRequest baseReq = new SpatialMentalModelRequest("Distinct strings", "ctx", "Doc");
        SpatialMentalModelRequest guidedReq = new SpatialMentalModelRequest("Distinct strings", "ctx", "Doc", true);
        guidedReq.setUserFeedback("Show all 6 swap pairs and explain why duplicate adds +1");
        guidedReq.setCustomInput("s = \"aabb\"");
        guidedReq.setPreferredVisualKind("COMPOSITE");
        guidedReq.setFocusMode("STEP_BY_STEP_TRACE");

        assertEquals("", service.buildGuidanceBlock(baseReq));
        String guidance = service.buildGuidanceBlock(guidedReq);
        assertTrue(guidance.contains("LEARNER REGENERATION GUIDANCE"));
        assertTrue(guidance.contains("Show all 6 swap pairs"));
        assertTrue(guidance.contains("s = \"aabb\""));
        assertTrue(guidance.contains("COMPOSITE"));
        assertTrue(guidance.contains("step-by-step"));

        String baseKey = service.buildCacheKey("Distinct strings", "Doc", "ctx", baseReq);
        String guidedKey = service.buildCacheKey("Distinct strings", "Doc", "ctx", guidedReq);
        assertNotEquals(baseKey, guidedKey);

        SpatialMentalModelRequest autoReq = new SpatialMentalModelRequest("Distinct strings", "ctx", "Doc");
        autoReq.setPreferredVisualKind("AUTO");
        autoReq.setFocusMode("BALANCED");
        assertEquals("", service.buildGuidanceBlock(autoReq));
    }
}
