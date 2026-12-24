package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.AskWhiteboardRequest;
import com.leetcode.problem.dto.TeachingBoardElementDto;
import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.dto.TeachingBoardRequest;
import com.leetcode.problem.dto.TeachingBoardStepDto;
import com.leetcode.problem.dto.TeachingVoiceAlignedDto;
import com.leetcode.problem.dto.TeachingVoiceRequest;
import com.leetcode.problem.dto.VectorOpDto;
import com.leetcode.problem.dto.VoiceWordTimingDto;
import com.leetcode.problem.dto.WhiteboardStreamBeatEvent;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;

class TeachingBoardServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void buildsIntuitionStudioFallbackWithSampleArrayAndInkCues() {
        GroqChatClient disabledGroq = Mockito.mock(GroqChatClient.class);
        when(disabledGroq.isConfigured()).thenReturn(false);

        TeachingBoardService service = new TeachingBoardService(disabledGroq, objectMapper);
        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "Two Sum & Hash Maps",
                "Given nums = [4, 11, 7, 15] and target = 11, naive nested loops scan pairs in quadratic time. Storing complements in a hash map yields O(n) lookup.",
                "Hash Table Lookup",
                5
        ));

        assertEquals("FALLBACK", lesson.getSourceMode());
        assertEquals("INTUITION_STUDIO", lesson.getPedagogyMode());
        assertTrue(lesson.getSteps().size() >= 4);

        TeachingBoardStepDto step1 = lesson.getSteps().get(0);
        assertNotNull(step1.getTakeaway());
        assertFalse(step1.getCueWords().isEmpty());
        assertTrue(step1.getElements().stream().anyMatch(e -> "worked_array".equals(e.getType()) && e.getItems().contains("4")));
        assertTrue(step1.getElements().stream().anyMatch(e -> "pen_circle".equals(e.getType()) && "circle".equals(e.getGesture())));
        assertTrue(lesson.getSteps().stream()
                .flatMap(s -> s.getElements().stream())
                .anyMatch(e -> "code_spotlight".equals(e.getType()) && !e.getActiveIndices().isEmpty()));
    }

    @Test
    void runsTwoPassPedagogyAndRecoversCleanlyWhenPass2Fails() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("primary-model"));

        String pass1Json = """
                {
                  "title": "Sliding Window Intuition",
                  "topic": "Fixed Window Sum",
                  "summary": "Slide one element out and one in instead of recounting.",
                  "concreteExample": "arr = [5, 1, 3, 2], k = 2",
                  "steps": [
                    {
                      "stepNumber": 1,
                      "heading": "Stop Re-adding the Middle",
                      "workedState": "window [5, 1] -> slide right by 1",
                      "traceItems": ["5", "1", "3", "2"],
                      "activeIndices": [1, 2],
                      "codeSnippet": "sum += arr[i] - arr[i - k];\\nbest = Math.max(best, sum);",
                      "pdfExcerpt": "Adjacent windows overlap by k - 1 elements.",
                      "narration": "Pause for a second. Look at [cue: emphasize] our array [5, 1, 3, 2]. When the window slides right, element one stays inside so why add it twice?",
                      "takeaway": "Subtract the leaving element and add the entering one.",
                      "cueWords": ["array", "slides", "twice"]
                    }
                  ]
                }
                """;

        // Pass 1 succeeds; Pass 2 throws rate limit -> must synthesize studio visuals from Pass 1 instead of failing
        when(mockGroq.complete(anyString(), any(), any()))
                .thenReturn(pass1Json)
                .thenThrow(new IllegalStateException("Groq HTTP 429"));

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);
        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "Sliding Window", "Sliding window sum optimization notes...", "Sliding Window", 4));

        assertEquals("AI", lesson.getSourceMode());
        assertEquals("arr = [5, 1, 3, 2], k = 2", lesson.getConcreteExample());
        TeachingBoardStepDto step = lesson.getSteps().get(0);
        assertFalse(step.getNarration().contains("[cue:"));
        assertTrue(step.getElements().stream().anyMatch(e -> "worked_array".equals(e.getType())));
        assertTrue(step.getElements().stream().anyMatch(e -> "code_spotlight".equals(e.getType()) && e.getActiveIndices().contains(1)));
        assertTrue(step.getElements().stream().anyMatch(e -> "pen_circle".equals(e.getType()) && !e.getTriggerWord().isBlank()));
    }

    @Test
    void usesPass2VisualDirectorElementsWhenBothPassesSucceed() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("primary-model"));

        String pass1Json = """
                {
                  "title": "Binary Search Intuition",
                  "topic": "Half-Interval Elimination",
                  "summary": "Discard half the search space on every probe.",
                  "concreteExample": "nums = [2, 5, 8, 12, 19], target = 12",
                  "steps": [
                    {
                      "stepNumber": 1,
                      "heading": "Why Midpoint Halving Works",
                      "workedState": "mid=8 < 12 -> drop left half",
                      "narration": "Look at our sorted probe eight. Since twelve is larger, everything to the left disappears.",
                      "takeaway": "Compare the middle element to halve the range.",
                      "cueWords": ["probe", "larger", "disappears"]
                    }
                  ]
                }
                """;
        String pass2Json = """
                {
                  "steps": [
                    {
                      "stepNumber": 1,
                      "elements": [
                        { "type": "heading", "text": "Halve the Sorted Range", "x": 48, "y": 28, "color": "amber", "triggerWord": "", "gesture": "reveal" },
                        { "type": "worked_array", "text": "sorted", "items": ["2", "5", "8", "12", "19"], "activeIndices": [2], "x": 48, "y": 96, "width": 520, "height": 148, "color": "blue", "triggerWord": "probe", "gesture": "trace" },
                        { "type": "pen_underline", "text": "", "x": 180, "y": 210, "width": 160, "height": 12, "color": "red", "triggerWord": "disappears", "gesture": "underline" }
                      ]
                    }
                  ]
                }
                """;

        when(mockGroq.complete(anyString(), any(), any()))
                .thenReturn(pass1Json)
                .thenReturn(pass2Json);

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);
        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "Binary Search", "Sorted midpoint binary search notes.", "Binary Search", 4));

        assertEquals("AI", lesson.getSourceMode());
        TeachingBoardStepDto step = lesson.getSteps().get(0);
        assertEquals(3, step.getElements().size());
        assertEquals("Halve the Sorted Range", step.getElements().get(0).getText());
        assertEquals("probe", step.getElements().get(1).getTriggerWord());
        assertEquals("disappears", step.getElements().get(2).getTriggerWord());
        assertEquals("underline", step.getElements().get(2).getGesture());

        org.mockito.ArgumentCaptor<GroqChatClient.ChatOptions> optsCaptor =
                org.mockito.ArgumentCaptor.forClass(GroqChatClient.ChatOptions.class);
        @SuppressWarnings("unchecked")
        org.mockito.ArgumentCaptor<List<GroqChatClient.ChatMessage>> msgCaptor =
                org.mockito.ArgumentCaptor.forClass(List.class);
        Mockito.verify(mockGroq, Mockito.times(2)).complete(anyString(), msgCaptor.capture(), optsCaptor.capture());
        List<GroqChatClient.ChatOptions> capturedOpts = optsCaptor.getAllValues();
        assertTrue(capturedOpts.get(0).temperature() >= 0.6, "Pass 1 must use warm conversational temperature");
        assertTrue(capturedOpts.get(0).maxTokens() >= 6000);
        assertEquals("low", capturedOpts.get(0).reasoningEffort());
        assertTrue(capturedOpts.get(1).maxTokens() >= 6000);
        assertEquals("low", capturedOpts.get(1).reasoningEffort());

        String pass2UserPrompt = msgCaptor.getAllValues().get(1).get(1).content();
        assertTrue(pass2UserPrompt.contains("sorted probe eight"), "Pass 2 must see spoken narration context for trigger sync");
    }

    @Test
    void supportsSemanticPlotNetworkHandwritingAndTargetIdSnappingValidation() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("primary-model"));

        String pass1Json = """
                {
                  "title": "Neural Network Intuition",
                  "topic": "ReLU Housing Price Model",
                  "summary": "Stack simple ReLU units to predict home prices.",
                  "concreteExample": "Size -> Price",
                  "steps": [
                    {
                      "stepNumber": 1,
                      "heading": "Why ReLU Bends at Zero",
                      "visualKind": "plot",
                      "xLabel": "Size",
                      "yLabel": "Price",
                      "curve": "relu",
                      "handwrittenNote": "Price never drops below zero",
                      "narration": "Notice home size against price. A straight line goes negative, so the ReLU curve bends flat at zero.",
                      "cueWords": ["negative", "bends", "zero"],
                      "keepPrevious": false
                    },
                    {
                      "stepNumber": 2,
                      "heading": "Stacking Multi-Feature Neurons",
                      "visualKind": "network",
                      "networkLayers": ["Size,Bedrooms,Zip", "h1,h2", "Price"],
                      "narration": "Keep that unit in mind as multiple inputs feed stacked neurons to predict price.",
                      "cueWords": ["inputs", "stacked"],
                      "keepPrevious": true
                    }
                  ]
                }
                """;
        String pass2Json = """
                {
                  "steps": [
                    {
                      "stepNumber": 1,
                      "keepPrevious": false,
                      "elements": [
                        { "id": "h1", "type": "heading", "text": "ReLU Neuron", "x": 48, "y": 26, "color": "slate", "triggerWord": "", "gesture": "reveal" },
                        { "id": "relu_plot", "type": "plot", "xLabel": "Size", "yLabel": "Price", "curve": "relu", "x": 56, "y": 100, "width": 440, "height": 260, "color": "blue", "triggerWord": "bends", "gesture": "sketch" },
                        { "id": "note1", "type": "handwrite", "text": "max(0, w*x + b)", "x": 540, "y": 140, "width": 320, "height": 64, "color": "blue", "triggerWord": "zero", "gesture": "write" },
                        { "type": "pen_circle", "targetId": "note1", "targetToken": "w*x + b", "text": "", "x": 540, "y": 140, "width": 160, "height": 48, "color": "red", "triggerWord": "zero", "gesture": "circle" },
                        { "type": "pen_underline", "targetId": "missing_id", "targetToken": "orphan", "text": "", "x": 100, "y": 200, "width": 120, "height": 12, "color": "amber", "triggerWord": "negative", "gesture": "underline" }
                      ]
                    },
                    {
                      "stepNumber": 2,
                      "keepPrevious": true,
                      "elements": [
                        { "id": "h2", "type": "heading", "text": "Layered Network", "x": 48, "y": 26, "color": "blue", "triggerWord": "", "gesture": "reveal" },
                        { "id": "net", "type": "network_graph", "layers": ["Size,Bedrooms,Zip", "h1,h2", "Price"], "x": 480, "y": 110, "width": 520, "height": 260, "color": "blue", "triggerWord": "stacked", "gesture": "sketch" }
                      ]
                    }
                  ]
                }
                """;

        when(mockGroq.complete(anyString(), any(), any()))
                .thenReturn(pass1Json)
                .thenReturn(pass2Json);

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);
        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "Neural Networks", "Neural network housing price intuition with ReLU.", "Neural Networks", 5));

        TeachingBoardStepDto s1 = lesson.getSteps().get(0);
        assertEquals("plot", s1.getElements().get(1).getType());
        assertEquals("Size", s1.getElements().get(1).getXLabel());
        assertEquals("relu", s1.getElements().get(1).getCurve());
        assertEquals("handwrite", s1.getElements().get(2).getType());
        assertEquals("note1", s1.getElements().get(3).getTargetId());
        assertEquals("w*x + b", s1.getElements().get(3).getTargetToken());
        assertEquals("", s1.getElements().get(4).getTargetId(), "Unknown targetId must sanitize cleanly to empty string");
        assertEquals("", s1.getElements().get(4).getTargetToken(), "Orphan targetToken must clear when targetId is invalid");

        TeachingBoardStepDto s2 = lesson.getSteps().get(1);
        assertTrue(s2.isKeepPrevious());
        assertEquals("network_graph", s2.getElements().get(1).getType());
        assertEquals(3, s2.getElements().get(1).getLayers().size());
    }

    @Test
    void convertsMisappliedNetworkAndPlotAndSplitsCollapsedArrayItems() {
        GroqChatClient disabledGroq = Mockito.mock(GroqChatClient.class);
        when(disabledGroq.isConfigured()).thenReturn(false);
        TeachingBoardService service = new TeachingBoardService(disabledGroq, objectMapper);

        TeachingBoardElementDto collapsed = new TeachingBoardElementDto(
                "worked_array", "DP Row", 56, 100, 460, 148, 0, 0, "blue",
                List.of("dp[0]=0, dp[1]=0, dp[2]=3, dp[3]=4"));
        TeachingBoardElementDto proseNet = new TeachingBoardElementDto(
                "network_graph", "Swap Pipeline", 56, 260, 460, 160, 0, 0, "green", List.of());
        proseNet.setLayers(List.of("Positions (i,j)", "Swap Operation", "Result String"));
        TeachingBoardElementDto wrongPlot = new TeachingBoardElementDto(
                "plot", "Item index vs Capacity table", 530, 100, 440, 240, 0, 0, "blue", List.of());
        wrongPlot.setXLabel("Capacity");
        wrongPlot.setYLabel("Value");
        wrongPlot.setCurve("relu");

        TeachingBoardStepDto step = new TeachingBoardStepDto(
                1, "DP Knapsack", "Watch the DP row and table cleanly.", 30,
                List.of(collapsed, proseNet, wrongPlot));
        step.setKeepPrevious(true);

        TeachingBoardLessonDto lesson = new TeachingBoardLessonDto(
                "DP Knapsack Optimization", "0/1 Knapsack", "Summary", 5, "AI", List.of(step));
        service.normalizeLesson(lesson, "DP Knapsack Optimization", "0/1 Knapsack", 5, "AI");

        TeachingBoardStepDto out = lesson.getSteps().get(0);
        assertFalse(out.isKeepPrevious(), "Step with left-half element must clear keepPrevious to prevent ghost overlap");
        assertEquals(4, out.getElements().get(0).getItems().size(), "Collapsed comma-separated array items must split cleanly");
        assertEquals("dp[0]=0", out.getElements().get(0).getItems().get(0));
        assertEquals("flow", out.getElements().get(1).getType(), "Single-node prose network must become horizontal flow");
        assertEquals(3, out.getElements().get(1).getItems().size());
        assertEquals("table", out.getElements().get(2).getType(), "Discrete DP/table plot must become hand-sketched table");
    }

    @Test
    void fallbackDoesNotLeakHardcodedArrayIntoProseOrDpDocuments() throws Exception {
        GroqChatClient disabledGroq = Mockito.mock(GroqChatClient.class);
        when(disabledGroq.isConfigured()).thenReturn(false);
        TeachingBoardService service = new TeachingBoardService(disabledGroq, objectMapper);

        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "0/1 Knapsack Dynamic Programming",
                "Dynamic programming chooses items under capacity constraints without greedy mistakes. Each state compares including or excluding an item across subproblems.",
                "Knapsack State Transition",
                5
        ));

        String json = objectMapper.writeValueAsString(lesson);
        assertFalse(json.contains("7, 11"), "Must not invent unrelated [2,7,11,15] array when PDF has no array");
        assertTrue(lesson.getSteps().stream()
                .flatMap(s -> s.getElements().stream())
                .noneMatch(e -> "worked_array".equals(e.getType())));
        assertTrue(lesson.getSteps().get(0).getElements().stream().anyMatch(e -> "table".equals(e.getType())));
        assertTrue(lesson.getSteps().get(1).getElements().stream().anyMatch(e -> "flow".equals(e.getType())));
    }

    @Test
    void separatesOverlappingContentBoxesWhilePreservingInkOverlays() {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(false);
        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);

        TeachingBoardElementDto b1 = new TeachingBoardElementDto("box", "First Box", 48, 100, 420, 140, 0, 0, "blue", List.of("A"));
        TeachingBoardElementDto b2 = new TeachingBoardElementDto("box", "Colliding Box", 48, 130, 420, 140, 0, 0, "green", List.of("B"));
        TeachingBoardElementDto overlay = new TeachingBoardElementDto("pen_circle", "", 90, 110, 100, 60, 0, 0, "red", List.of());

        TeachingBoardStepDto step = new TeachingBoardStepDto(1, "Overlap Check",
                "Watch the first box and highlight the colliding concept clearly.", 25, List.of(b1, b2, overlay));
        TeachingBoardLessonDto raw = new TeachingBoardLessonDto("Overlap", "Test", "Summary", 4, "AI", List.of(step));

        service.normalizeLesson(raw, "Overlap", "Test", 4, "AI");

        List<TeachingBoardElementDto> normalized = raw.getSteps().get(0).getElements();
        double y1End = normalized.get(0).getY() + normalized.get(0).getHeight();
        double y2Start = normalized.get(1).getY();
        assertTrue(y2Start >= y1End, "Overlapping non-overlay boxes should be separated vertically");
        assertEquals(110, normalized.get(2).getY(), 0.1, "pen_circle overlay coordinates must remain pinned on target");
    }

    @Test
    void synthesizesStackedMicroBoardLinesInsteadOfLongProseParagraphs() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("primary-model"));

        String pass1Json = """
                {
                  "title": "Distinct Strings via Swaps",
                  "topic": "Character Swap Counting",
                  "summary": "Count pairs with differing characters.",
                  "concreteExample": "s = abaa",
                  "steps": [
                    {
                      "stepNumber": 1,
                      "heading": "Why Differing Pairs Matter",
                      "visualKind": "array",
                      "workedState": "s = abaa",
                      "traceItems": ["a", "b", "a", "a"],
                      "activeIndices": [0, 1],
                      "boardLines": [
                        "s = abaa",
                        "i=0 ('a') != j=1 ('b')",
                        "-> new: baaa (valid)",
                        "pairs = 3 * 1 = 3"
                      ],
                      "narration": "Start with our example abaa. Compare zero and one which give a new string baaa, yielding three unique pairs total.",
                      "cueWords": ["example", "zero", "new", "unique"]
                    }
                  ]
                }
                """;

        when(mockGroq.complete(anyString(), any(), any()))
                .thenReturn(pass1Json)
                .thenReturn("{ invalid pass2 json");

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);
        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "Swap Strings", "Given s = abaa swap pairs...", "Swaps", 4));

        TeachingBoardStepDto step = lesson.getSteps().get(0);
        List<TeachingBoardElementDto> lines = step.getElements().stream()
                .filter(e -> "handwrite".equals(e.getType()))
                .toList();
        assertEquals(4, lines.size(), "All 4 Pass 1 boardLines must synthesize as compact micro-stroke elements");
        for (int i = 0; i < lines.size(); i++) {
            assertTrue(lines.get(i).getText().length() <= 46);
            if (i > 0) {
                assertTrue(lines.get(i).getY() > lines.get(i - 1).getY(), "Micro-lines must stack top-to-bottom cleanly");
            }
        }
        assertTrue(step.getElements().stream().anyMatch(e -> "pen_underline".equals(e.getType())
                && "line_4".equals(e.getTargetId())
                && "3".equals(e.getTargetToken())));
    }

    @Test
    void doesNotCacheFallbackOnTransientGroqFailureAndNormalizesInkAsciiAndNarration() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("primary-model"));

        String pass1Json = """
                {
                  "title": "Swap Counting",
                  "topic": "Distinct Swaps",
                  "summary": "Count distinct single-swap outcomes.",
                  "concreteExample": "s = abaa",
                  "steps": [
                    {
                      "stepNumber": 1,
                      "heading": "Swap Check",
                      "narration": "Ask yourself how many *different* strings come from 3*1 pairs!",
                      "cueWords": ["different", "pairs"]
                    }
                  ]
                }
                """;
        String pass2Json = """
                {
                  "steps": [
                    {
                      "stepNumber": 1,
                      "elements": [
                        { "id": "h1", "type": "heading", "text": "Swap Check", "x": 48, "y": 26, "color": "slate", "gesture": "reveal" },
                        { "id": "l1", "type": "handwrite", "text": "0↔1 a≠b → baaa", "x": 556, "y": 106, "width": 430, "height": 38, "color": "blue", "triggerWord": "different", "gesture": "write" },
                        { "id": "l2", "type": "handwrite", "text": "Ans = Σ f[x]’", "x": 556, "y": 154, "width": 430, "height": 38, "color": "green", "triggerWord": "pairs", "gesture": "write" },
                        { "type": "pen_underline", "targetId": "l1", "targetToken": "a≠b", "x": 556, "y": 138, "width": 120, "height": 12, "color": "amber", "triggerWord": "different", "gesture": "underline" }
                      ]
                    }
                  ]
                }
                """;

        when(mockGroq.complete(anyString(), any(), any()))
                .thenThrow(new RuntimeException("request timed out"))
                .thenReturn(pass1Json)
                .thenReturn(pass2Json);

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);
        TeachingBoardRequest req = new TeachingBoardRequest("Swap Counting", "Swap pairs in abaa...", "Distinct Swaps", 4);

        TeachingBoardLessonDto first = service.generateLesson(req);
        assertEquals("FALLBACK", first.getSourceMode());

        TeachingBoardLessonDto second = service.generateLesson(req);
        assertEquals("AI", second.getSourceMode(), "Transient FALLBACK must not poison lessonCache when Groq is configured");
        TeachingBoardStepDto step = second.getSteps().get(0);
        assertEquals("Ask yourself how many different strings come from 3*1 pairs!", step.getNarration());
        assertEquals("0<->1 a!=b -> baaa", step.getElements().get(1).getText());
        assertEquals("Ans = Sum f[x]'", step.getElements().get(2).getText());
        assertEquals("a!=b", step.getElements().get(3).getTargetToken());
    }

    @Test
    void supportsSemanticZoneActionAndMutationGesturesWithoutRawCoordinates() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("primary-model"));

        String pass1Json = """
                {
                  "title": "Two Pointer Slide",
                  "topic": "Sorted Pair Sum",
                  "summary": "Move right pointer down when sum exceeds target.",
                  "concreteExample": "nums = [2, 7, 11, 15], target = 9",
                  "steps": [
                    {
                      "stepNumber": 1,
                      "heading": "Trim Too-Large Pairs",
                      "narration": "Cross out seventeen and slide pointer left onto eleven.",
                      "cueWords": ["Cross", "slide", "eleven"]
                    }
                  ]
                }
                """;
        String pass2Json = """
                {
                  "steps": [
                    {
                      "stepNumber": 1,
                      "elements": [
                        { "id": "h1", "type": "heading", "text": "Trim Too-Large Pairs" },
                        { "id": "sk1", "type": "sketch", "zone": "left_visual", "icon": "balance", "text": "Pair Balance", "triggerWord": "Cross" },
                        { "id": "n1", "type": "handwrite", "zone": "right_notes", "text": "2 + 15 = 17 > 9", "triggerWord": "Cross" },
                        { "id": "st1", "type": "strike_out", "targetId": "n1", "targetToken": "17", "color": "red", "triggerWord": "Cross" },
                        { "id": "pm1", "type": "pointer_move", "text": "R", "x": 380, "y": 210, "x2": 280, "y2": 210, "color": "amber", "triggerWord": "slide" },
                        { "id": "c1", "type": "code_spotlight", "zone": "bottom_code", "text": "r--;", "activeIndices": [0], "triggerWord": "eleven" }
                      ]
                    }
                  ]
                }
                """;

        when(mockGroq.complete(anyString(), any(), any()))
                .thenReturn(pass1Json)
                .thenReturn(pass2Json);

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);
        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "Two Pointer", "Sorted array pair sum", "Two Pointers", 4));

        List<TeachingBoardElementDto> els = lesson.getSteps().get(0).getElements();
        TeachingBoardElementDto sketch = els.get(1);
        TeachingBoardElementDto note = els.get(2);
        TeachingBoardElementDto strike = els.get(3);
        TeachingBoardElementDto ptr = els.get(4);
        TeachingBoardElementDto code = els.get(5);

        assertEquals("sketch", sketch.getType());
        assertEquals("balance", sketch.getIcon());
        assertEquals("left_visual", sketch.getZone());

        assertEquals("right_notes", note.getZone());
        assertEquals("draw", note.getAction());
        assertTrue(note.getX() >= 550, "right_notes without raw x should default to right zone");

        assertEquals("overlay", strike.getZone());
        assertEquals("cross_out", strike.getAction());
        assertEquals("strike", strike.getGesture());
        assertEquals("17", strike.getTargetToken());

        assertEquals("move_pointer", ptr.getAction());
        assertEquals("move", ptr.getGesture());
        assertEquals(280.0, ptr.getX2());

        assertEquals("bottom_code", code.getZone());
        assertTrue(code.getY() >= 340.0 && code.getY() + code.getHeight() <= 500.0,
                "bottom_code must sit in lower band within safe bounds");
    }

    @Test
    void streamsLiveQaNdjsonBeatsWithSanitizedInkAndSentenceTts() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("openai/gpt-oss-120b"));

        doAnswer(inv -> {
            @SuppressWarnings("unchecked")
            Consumer<String> onLine = inv.getArgument(3);
            onLine.accept("{\"kind\":\"heading\",\"heading\":\"Why O(n) Swap Works → Proof\",\"speak\":\"Great question! Each pointer crosses once.\"}");
            onLine.accept("{\"kind\":\"beat\",\"speak\":\"Look at index zero first.\",\"element\":{\"id\":\"q1\",\"type\":\"worked_array\",\"items\":[\"a\",\"b\",\"a\"],\"activeIndices\":[0],\"color\":\"blue\",\"triggerWord\":\"index\"}}");
            onLine.accept("{\"kind\":\"beat\",\"speak\":\"We circle the matching entry.\",\"element\":{\"type\":\"pen_circle\",\"targetId\":\"q1\",\"targetToken\":\"a\"}}");
            onLine.accept("{\"kind\":\"done\",\"speak\":\"That bounds total work linearly.\"}");
            return null;
        }).when(mockGroq).streamLines(anyString(), any(), any(), any(), any());

        VoiceSynthesisService mockVoice = Mockito.mock(VoiceSynthesisService.class);
        TeachingVoiceAlignedDto aligned = new TeachingVoiceAlignedDto();
        aligned.setAudioBase64("UklGRg==");
        aligned.setMimeType("audio/mpeg");
        aligned.setProvider("kokoro");
        aligned.setDurationMs(1850);
        aligned.setWords(List.of(new VoiceWordTimingDto("Great", 0, 400)));
        when(mockVoice.synthesizeAlignedSpeech(any(TeachingVoiceRequest.class))).thenReturn(Optional.of(aligned));

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper, mockVoice);
        AskWhiteboardRequest req = new AskWhiteboardRequest();
        req.setQuestion("Why is two pointers O(n)?");
        req.setTitle("Two Pointers");
        req.setVoiceId("af_heart");

        List<WhiteboardStreamBeatEvent> events = new ArrayList<>();
        service.streamAskResponse(req, events::add, () -> false);

        assertEquals(4, events.size());
        assertEquals("heading", events.get(0).getEventType());
        assertEquals("Why O(n) Swap Works -> Proof", events.get(0).getHeading());
        assertEquals("kokoro", events.get(0).getProvider());
        assertEquals("UklGRg==", events.get(0).getAudioBase64());
        assertEquals(1850.0, events.get(0).getDurationMs());

        assertEquals("beat", events.get(1).getEventType());
        assertEquals("worked_array", events.get(1).getElement().getType());
        assertEquals("index", events.get(1).getElement().getTriggerWord());

        assertEquals("pen_circle", events.get(2).getElement().getType());
        assertEquals("q1", events.get(2).getElement().getTargetId());

        assertEquals("done", events.get(3).getEventType());
        assertEquals(3, events.get(3).getBeatIndex());
    }

    @Test
    void streamsDeterministicFallbackQaBeatsWhenGroqDisabled() {
        GroqChatClient disabledGroq = Mockito.mock(GroqChatClient.class);
        when(disabledGroq.isConfigured()).thenReturn(false);

        TeachingBoardService service = new TeachingBoardService(disabledGroq, objectMapper);
        AskWhiteboardRequest req = new AskWhiteboardRequest();
        req.setQuestion("Why does BFS use a queue?");
        req.setCurrentStepHeading("Level Order Traversal");

        List<WhiteboardStreamBeatEvent> events = new ArrayList<>();
        service.streamAskResponse(req, events::add, () -> false);

        assertEquals(4, events.size());
        assertEquals("heading", events.get(0).getEventType());
        assertEquals("browser", events.get(0).getProvider());
        assertEquals("done", events.get(events.size() - 1).getEventType());
    }

    @Test
    void streamsQaSafelyWhenContentContextExceedsExcerptLimit() {
        GroqChatClient disabledGroq = Mockito.mock(GroqChatClient.class);
        when(disabledGroq.isConfigured()).thenReturn(false);

        TeachingBoardService service = new TeachingBoardService(disabledGroq, objectMapper);
        for (int len : new int[]{1650, 2600, 6000}) {
            AskWhiteboardRequest req = new AskWhiteboardRequest();
            req.setQuestion("Why does this invariant hold?");
            req.setContentContext("Stage explanation line. ".repeat((len / 24) + 1).substring(0, len));

            List<WhiteboardStreamBeatEvent> events = new ArrayList<>();
            service.streamAskResponse(req, events::add, () -> false);

            assertEquals(4, events.size(), "Context length " + len + " must compact cleanly without StringIndexOutOfBounds");
            assertEquals("heading", events.get(0).getEventType());
            assertEquals("done", events.get(events.size() - 1).getEventType());
        }
    }

    @Test
    void sanitizesUniversalVectorSceneGridDiagramMathPlotAndFromIdArrows() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("openai/gpt-oss-120b"));

        doAnswer(inv -> {
            @SuppressWarnings("unchecked")
            Consumer<String> onLine = inv.getArgument(3);
            onLine.accept("{\"kind\":\"beat\",\"speak\":\"Watch this pulley and sine curve.\",\"element\":{\"id\":\"v1\",\"type\":\"vector_scene\",\"text\":\"Pulley Mechanics\",\"vectorOps\":[{\"op\":\"path\",\"d\":\"M 20 80 C 60 10 <script> 140 10 180 80 Z\",\"color\":\"blue\",\"fill\":true,\"phase\":0},{\"op\":\"rect\",\"x\":-999,\"y\":999,\"w\":800,\"h\":500,\"phase\":9},{\"op\":\"evil_op\",\"x\":10,\"y\":10}]}}");
            onLine.accept("{\"kind\":\"beat\",\"speak\":\"Plot any formula cleanly.\",\"element\":{\"id\":\"m1\",\"type\":\"math_plot\",\"curve\":\"sin(x); 0.5*x\",\"xLabel\":\"theta\"}}");
            onLine.accept("{\"kind\":\"beat\",\"speak\":\"Maze grid and connected system diagram.\",\"element\":{\"id\":\"g1\",\"type\":\"grid_matrix\",\"items\":[\"S:start | .:normal | #:wall\",\"E:goal | .:visited | .:path\"]}}");
            onLine.accept("{\"kind\":\"beat\",\"speak\":\"Connect components cleanly.\",\"element\":{\"id\":\"a1\",\"type\":\"arrow\",\"fromId\":\"v1\",\"targetId\":\"m1\",\"text\":\"drives\"}}");
            onLine.accept("{\"kind\":\"done\",\"speak\":\"Done.\"}");
            return null;
        }).when(mockGroq).streamLines(anyString(), any(), any(), any(), any());

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);
        AskWhiteboardRequest req = new AskWhiteboardRequest();
        req.setQuestion("Explain pulley wave and maze");

        List<WhiteboardStreamBeatEvent> events = new ArrayList<>();
        service.streamAskResponse(req, events::add, () -> false);

        assertEquals(5, events.size());
        var vecEl = events.get(0).getElement();
        assertEquals("vector_scene", vecEl.getType());
        assertEquals(2, vecEl.getVectorOps().size(), "Unknown op should be filtered cleanly");
        assertEquals("M 20 80 C 60 10 140 10 180 80 Z", vecEl.getVectorOps().get(0).getD());
        assertEquals(-20.0, vecEl.getVectorOps().get(1).getX());
        assertEquals(320.0, vecEl.getVectorOps().get(1).getY());
        assertEquals(2, vecEl.getVectorOps().get(1).getPhase());

        var mathEl = events.get(1).getElement();
        assertEquals("math_plot", mathEl.getType());
        assertEquals("sin(x); 0.5*x", mathEl.getCurve());

        var gridEl = events.get(2).getElement();
        assertEquals("grid_matrix", gridEl.getType());
        assertEquals(2, gridEl.getItems().size());

        var arrowEl = events.get(3).getElement();
        assertEquals("arrow", arrowEl.getType());
        assertEquals("v1", arrowEl.getFromId());
        assertEquals("m1", arrowEl.getTargetId());
    }

    @Test
    void synthesizesUniversalPrimitivesFromPedagogyPlanFallback() {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper);

        TeachingBoardService.PedagogyStepPlan step = new TeachingBoardService.PedagogyStepPlan();
        step.stepNumber = 1;
        step.heading = "Microservice Flow";
        step.visualKind = "diagram";
        step.workedState = "Request Lifecycle";
        step.xLabel = "LR";
        step.traceItems = List.of(
                "u|User|actor||normal", "cdn|Edge|cloud||active", "gw|API|box||active",
                "svc|Worker|box||normal", "q|Queue|queue||warn", "db|PG|cylinder||goal"
        );
        step.networkLayers = List.of("u->cdn|TLS", "cdn->gw|route", "gw->q|pub", "q->svc|consume", "svc->db|write");
        step.cueWords = List.of("route");
        step.narration = "Watch the route from user to database.";

        List<TeachingBoardElementDto> els = service.synthesizeStudioElementsFromPlan(step, "gateway");
        TeachingBoardElementDto dgm = els.stream().filter(e -> "diagram".equals(e.getType())).findFirst().orElse(null);
        assertNotNull(dgm);
        assertEquals(6, dgm.getItems().size());
        assertEquals(5, dgm.getLayers().size());
        assertTrue(dgm.getWidth() >= 900, "6+ node diagrams should receive full-width band layout");
    }

    @Test
    void buildsDomainAdaptiveFallbackAndNormalizesExtendedUnicodeForNonCodingTopics() throws Exception {
        GroqChatClient disabledGroq = Mockito.mock(GroqChatClient.class);
        when(disabledGroq.isConfigured()).thenReturn(false);

        TeachingBoardService service = new TeachingBoardService(disabledGroq, objectMapper);
        TeachingBoardLessonDto asm = service.generateLesson(new TeachingBoardRequest(
                "Attack Surface Management (ASM)",
                "Attack Surface Management continuously discovers EASM, CAASM, DRP, and IASM exposures across cloud and internet assets.",
                "EASM, CAASM, DRP, IASM",
                4
        ));

        assertEquals("FALLBACK", asm.getSourceMode());
        assertTrue(asm.getSteps().get(0).getElements().stream().anyMatch(e -> "diagram".equals(e.getType())),
                "non-coding concept fallback should start with a universal diagram");
        boolean hasFakeAlgo = asm.getSteps().stream()
                .flatMap(s -> s.getElements().stream())
                .anyMatch(e -> "worked_array".equals(e.getType()) || "code_spotlight".equals(e.getType())
                        || (e.getItems() != null && e.getItems().stream().anyMatch(it -> it.contains("O(N^2)"))));
        assertFalse(hasFakeAlgo, "cybersecurity/concept lessons must not emit fake DSA arrays or O(N^2) code");

        String cleaned = TeachingBoardService.toInkSafeAscii("Brute\u2011force \u2208 set\u2081 \u2227 ok\u2705 48\u202fh \u0394");
        assertEquals("Brute-force in set1 & ok[ok] 48 h Delta", cleaned);

        // Biology fallback must stay domain-neutral (no cybersecurity Discover/Remediate/stick-figure defaults)
        TeachingBoardLessonDto bio = service.generateLesson(new TeachingBoardRequest(
                "Why No Green Mammals",
                "All over the animal kingdom, animals evolved green camouflage except mammals.",
                "Biology & Evolution",
                4
        ));
        String bioJson = objectMapper.writeValueAsString(bio);
        assertFalse(bioJson.contains("Remediate"), "biology fallback must not emit cybersecurity labels");
        assertFalse(bioJson.contains("|actor|"), "biology fallback must not draw animals as stick-figure actors");
    }

    @Test
    void hydratesSubjectOpsInVectorSceneAndProtectsPass1IllustrationsFromPass2Downgrade() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("primary-model"));

        SvgStrokeLibraryService.RemoteHttp fakeHttp = url -> {
            if (url.contains("/search?query=frog")) return "{\"icons\":[\"iconoven:frog\"]}";
            if (url.contains("/search?query=deer")) return "{\"icons\":[\"tabler:deer\"]}";
            if (url.endsWith("/iconoven/frog.svg")) {
                return "<svg viewBox=\"0 0 24 24\"><g fill=\"none\"><path d=\"M4 12 C8 4 16 4 20 12 Z\"/></g></svg>";
            }
            if (url.endsWith("/tabler/deer.svg")) {
                return "<svg viewBox=\"0 0 24 24\"><g fill=\"none\"><path d=\"M6 18 L12 6 L18 18 Z\"/></g></svg>";
            }
            return "{\"icons\":[]}";
        };
        SvgStrokeLibraryService svgLib = new SvgStrokeLibraryService(fakeHttp, "", objectMapper);

        String pass1Json = """
                {
                  "title": "Why No Green Mammals",
                  "topic": "Mammal Camouflage",
                  "summary": "Fur limits green reflectance.",
                  "steps": [
                    {
                      "stepNumber": 1,
                      "heading": "Nature Camouflage",
                      "visualKind": "vector_scene",
                      "workedState": "Frog vs Mammal",
                      "vectorOps": [
                        { "op": "subject", "text": "frog", "x": 20, "y": 80, "w": 90, "h": 90, "color": "green", "phase": 0 },
                        { "op": "subject", "text": "deer", "x": 220, "y": 80, "w": 90, "h": 90, "color": "amber", "phase": 0 },
                        { "op": "subject", "text": "missingnoun", "x": 120, "y": 20, "w": 80, "h": 60, "color": "blue", "phase": 1 }
                      ],
                      "narration": "Compare the green frog with the woodland deer.",
                      "cueWords": ["frog", "deer"]
                    }
                  ]
                }
                """;
        // Simulate Pass 2 mistakenly downgrading vector_scene back into a plain actor diagram
        String pass2Downgrade = """
                {
                  "steps": [
                    {
                      "stepNumber": 1,
                      "elements": [
                        { "id": "h1", "type": "heading", "text": "Nature Camouflage" },
                        { "id": "vis1", "type": "diagram", "items": ["f|Frog|actor", "d|Deer|actor"], "triggerWord": "frog" }
                      ]
                    }
                  ]
                }
                """;
        when(mockGroq.complete(anyString(), any(), any()))
                .thenReturn(pass1Json)
                .thenReturn(pass2Downgrade);

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper, null, svgLib);
        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "Why No Green Mammals", "Green frogs vs brown mammals in forests.", "Biology", 4));

        TeachingBoardElementDto vec = lesson.getSteps().get(0).getElements().get(1);
        assertEquals("vector_scene", vec.getType(), "Pass 1 vector_scene must survive Pass 2 downgrade to diagram");
        assertTrue(vec.getVectorOps().stream().noneMatch(op -> "subject".equals(op.getOp())),
                "All subject ops must hydrate into concrete drawable paths or fallback badges");
        assertTrue(vec.getVectorOps().stream().anyMatch(op -> "path".equals(op.getOp()) && "green".equals(op.getColor())),
                "Frog SVG path must hydrate in green");
        assertTrue(vec.getVectorOps().stream().anyMatch(op -> "path".equals(op.getOp()) && "amber".equals(op.getColor())),
                "Deer SVG path must hydrate in amber");
        assertTrue(vec.getVectorOps().stream().anyMatch(op -> "text".equals(op.getOp()) && op.getText().contains("Missingnoun")),
                "Missing SVG noun must gracefully fall back to a labeled badge instead of vanishing");

        // Empty table elements emitted by Pass 2 must derive real rows from sibling notes instead of "State | Detail"
        TeachingBoardElementDto emptyTable = new TeachingBoardElementDto("table", "Trade-offs", 56, 102, 460, 210, 0, 0, "green", List.of());
        TeachingBoardElementDto n1 = new TeachingBoardElementDto("handwrite", "Green: traps heat", 554, 120, 420, 40, 0, 0, "green", List.of());
        TeachingBoardElementDto n2 = new TeachingBoardElementDto("handwrite", "Brown: sheds heat", 554, 170, 420, 40, 0, 0, "amber", List.of());
        TeachingBoardStepDto tblStep = new TeachingBoardStepDto(1, "Trade-offs", "Compare green vs brown fur.", 20, List.of(emptyTable, n1, n2));
        TeachingBoardLessonDto tblLesson = new TeachingBoardLessonDto("Trade-offs", "Heat", "Summary", 4, "AI", List.of(tblStep));
        service.normalizeLesson(tblLesson, "Trade-offs", "Heat", 4, "AI");
        List<String> tableItems = tblLesson.getSteps().get(0).getElements().get(0).getItems();
        assertTrue(tableItems.size() >= 3);
        assertEquals("Green | traps heat", tableItems.get(1));
        assertEquals("Brown | sheds heat", tableItems.get(2));
    }

    @Test
    void sanitizeVectorSceneTextStripsLatexAndCjkArtifacts() {
        assertEquals("v x i=Power", TeachingBoardService.toInkSafeAscii(
                TeachingBoardService.sanitizeVectorSceneText("$v\\times i=Power$")));
        assertEquals("AC -> bridge -> DC", TeachingBoardService.toInkSafeAscii(
                TeachingBoardService.sanitizeVectorSceneText("$AC\\rightarrow bridge\\rightarrow DC$")));
        assertEquals("eta=20-25% -> usable", TeachingBoardService.toInkSafeAscii(
                TeachingBoardService.sanitizeVectorSceneText("$\\eta=20-25\\%\\rightarrow usable$")));
        assertEquals("", TeachingBoardService.sanitizeVectorSceneText("本"));
    }

    @Test
    void deduplicatesNearbyCaseInsensitiveVectorTextLabels() {
        VectorOpDto first = new VectorOpDto();
        first.setOp("text");
        first.setX(100);
        first.setY(120);
        first.setText("P-type");

        VectorOpDto dup = new VectorOpDto();
        dup.setOp("text");
        dup.setX(120);
        dup.setY(132);
        dup.setText("p-type");

        TeachingBoardElementDto vec = new TeachingBoardElementDto("vector_scene", "Solar Cell", 56, 102, 460, 260, 0, 0, "blue", List.of());
        vec.setVectorOps(List.of(first, dup));
        TeachingBoardStepDto step = new TeachingBoardStepDto(1, "Solar", "P-type and N-type layers.", 20, List.of(vec));
        TeachingBoardLessonDto lesson = new TeachingBoardLessonDto("Solar", "Solar", "Summary", 4, "Physics", List.of(step));

        TeachingBoardService service = new TeachingBoardService(Mockito.mock(GroqChatClient.class), objectMapper, null, null);
        service.normalizeLesson(lesson, "Solar", "Solar", 4, "Physics");

        List<VectorOpDto> ops = lesson.getSteps().get(0).getElements().get(0).getVectorOps();
        assertEquals(1, ops.size(), "Nearby duplicate 'p-type' label must be dropped");
        assertEquals("P-type", ops.get(0).getText());
    }

    @Test
    void hydratesCachedHeroAssetAndStripsHallucinatedHeroUrls() throws Exception {
        GroqChatClient mockGroq = Mockito.mock(GroqChatClient.class);
        when(mockGroq.isConfigured()).thenReturn(true);
        when(mockGroq.modelChain()).thenReturn(List.of("llama-3.3-70b-versatile"));

        VisualAssetService mockAssets = Mockito.mock(VisualAssetService.class);
        when(mockAssets.resolveOrQueue(eq("heat_pump_loop"), anyString(), any()))
                .thenReturn(Optional.of(new VisualAssetService.ResolvedHeroAsset(
                        "heat_pump_loop",
                        "/api/teaching-board/assets/heat_pump_loop.webp",
                        Map.of("compressor", new VisualAssetService.AnchorPoint(500, 250))
                )));

        String pass1Json = """
                {
                  "title": "Heat Pump",
                  "topic": "Thermodynamics",
                  "summary": "Moves heat using a closed loop.",
                  "concreteExample": "Refrigerator loop",
                  "steps": [
                    {
                      "stepNumber": 1,
                      "heading": "Vapor Compression",
                      "visualKind": "vector_scene",
                      "workedState": "Loop",
                      "heroAsset": {
                        "canonicalKey": "heat_pump_loop",
                        "promptDescription": "cutaway of heat pump loop",
                        "requestedAnchors": ["compressor"]
                      },
                      "vectorOps": [
                        { "op": "curve", "x": 100, "y": 200, "x2": 200, "y2": 82, "color": "blue", "text": "flow", "phase": 1 }
                      ],
                      "narration": "Look at the compressor at the top of the loop.",
                      "takeaway": "Loop moves heat.",
                      "cueWords": ["compressor"]
                    },
                    {
                      "stepNumber": 2,
                      "heading": "Uncached Topic",
                      "visualKind": "vector_scene",
                      "workedState": "Fallback",
                      "vectorOps": [
                        { "op": "circle", "x": 150, "y": 150, "w": 60, "h": 60, "color": "amber", "phase": 0 }
                      ],
                      "narration": "This step has no hero asset.",
                      "takeaway": "Fallback vector scene.",
                      "cueWords": ["step"]
                    }
                  ]
                }
                """;
        String pass2Json = """
                {
                  "steps": [
                    {
                      "stepNumber": 1,
                      "keepPrevious": false,
                      "elements": [
                        { "id": "h1", "type": "heading", "zone": "header", "action": "draw", "text": "Vapor Compression", "x": 48, "y": 26, "color": "slate", "triggerWord": "", "gesture": "reveal" },
                        {
                          "id": "vis1", "type": "vector_scene", "zone": "left_visual", "action": "draw", "text": "Loop", "color": "blue", "triggerWord": "compressor", "gesture": "sketch",
                          "vectorOps": [
                            { "op": "hero_image", "text": "/api/teaching-board/assets/heat_pump_loop.webp", "x": 56, "y": 28, "w": 288, "h": 216, "phase": 0 },
                            { "op": "curve", "x": 100, "y": 200, "x2": 200, "y2": 82, "color": "blue", "text": "flow", "phase": 1 }
                          ]
                        }
                      ]
                    },
                    {
                      "stepNumber": 2,
                      "keepPrevious": false,
                      "elements": [
                        { "id": "h2", "type": "heading", "zone": "header", "action": "draw", "text": "Uncached Topic", "x": 48, "y": 26, "color": "slate", "triggerWord": "", "gesture": "reveal" },
                        {
                          "id": "vis2", "type": "vector_scene", "zone": "left_visual", "action": "draw", "text": "Fallback", "color": "amber", "triggerWord": "step", "gesture": "sketch",
                          "vectorOps": [
                            { "op": "hero_image", "text": "https://evil.example.com/hallucinated.png", "x": 56, "y": 28, "w": 288, "h": 216, "phase": 0 },
                            { "op": "circle", "x": 150, "y": 150, "w": 60, "h": 60, "color": "amber", "phase": 0 }
                          ]
                        }
                      ]
                    }
                  ]
                }
                """;
        when(mockGroq.complete(anyString(), any(), any()))
                .thenReturn(pass1Json)
                .thenReturn(pass2Json);

        TeachingBoardService service = new TeachingBoardService(mockGroq, objectMapper, null, null, mockAssets);
        service.setHeroLlmGenerationEnabled(true);
        TeachingBoardLessonDto lesson = service.generateLesson(new TeachingBoardRequest(
                "Heat Pump", "How a heat pump works", "Physics", 4));

        List<VectorOpDto> step1Ops = lesson.getSteps().get(0).getElements().get(1).getVectorOps();
        assertTrue(step1Ops.stream().anyMatch(op -> "hero_image".equals(op.getOp())
                && "/api/teaching-board/assets/heat_pump_loop.webp".equals(op.getText())),
                "Step 1 must keep the verified resolved hero_image URL");

        List<VectorOpDto> step2Ops = lesson.getSteps().get(1).getElements().get(1).getVectorOps();
        assertTrue(step2Ops.stream().noneMatch(op -> "hero_image".equals(op.getOp())),
                "Hallucinated hero_image URL on uncached step must be stripped");
    }
}
