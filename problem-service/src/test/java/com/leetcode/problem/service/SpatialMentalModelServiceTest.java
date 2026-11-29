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
    }
}
