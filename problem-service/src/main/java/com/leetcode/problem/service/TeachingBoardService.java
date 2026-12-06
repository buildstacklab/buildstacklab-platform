package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.TeachingBoardElementDto;
import com.leetcode.problem.dto.TeachingBoardLessonDto;
import com.leetcode.problem.dto.TeachingBoardRequest;
import com.leetcode.problem.dto.TeachingBoardStepDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Synthesizes structured multi-step Khan Academy / NeetCode-style whiteboard teaching lessons
 * from extracted PDF text via Groq, with a deterministic multi-stage fallback storyboard.
 */
@Service
public class TeachingBoardService {

    private static final Logger log = LoggerFactory.getLogger(TeachingBoardService.class);
    private static final String SYSTEM_PROMPT_RESOURCE = "/prompts/teaching-board-system.txt";
    private static final int MAX_CACHED_LESSONS = 64;
    private static final int MAX_PROMPT_CHARS = 7000;
    private static final Set<String> ALLOWED_TYPES = Set.of("heading", "bullet", "box", "arrow", "code", "highlight");
    private static final Set<String> ALLOWED_COLORS = Set.of("slate", "blue", "green", "amber", "red", "violet");

    private final GroqChatClient groqChatClient;
    private final ObjectMapper objectMapper;
    private volatile String cachedSystemPrompt;

    private final Map<String, TeachingBoardLessonDto> lessonCache = Collections.synchronizedMap(
            new LinkedHashMap<>(32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, TeachingBoardLessonDto> eldest) {
                    return size() > MAX_CACHED_LESSONS;
                }
            }
    );

    @Autowired
    public TeachingBoardService(GroqChatClient groqChatClient, ObjectMapper objectMapper) {
        this.groqChatClient = groqChatClient;
        this.objectMapper = objectMapper;
    }

    public TeachingBoardLessonDto generateLesson(TeachingBoardRequest request) {
        String title = nonBlankOr(request.getTitle(), "Document Walkthrough");
        String topic = nonBlankOr(request.getTopic(), "Core Concepts & Architecture");
        int targetMinutes = Math.max(2, Math.min(10, request.getTargetMinutes() > 0 ? request.getTargetMinutes() : 6));
        String content = request.getContent() == null ? "" : request.getContent().trim();
        if (content.length() > MAX_PROMPT_CHARS) {
            content = content.substring(0, MAX_PROMPT_CHARS);
        }

        String cacheKey = title + "|" + topic + "|" + targetMinutes + "|" + content.hashCode();
        TeachingBoardLessonDto cached = lessonCache.get(cacheKey);
        if (cached != null) {
            return cached;
        }

        TeachingBoardLessonDto lesson = null;
        if (groqChatClient.isConfigured()) {
            lesson = tryGenerateViaGroq(title, topic, targetMinutes, content);
        }

        if (lesson == null || lesson.getSteps() == null || lesson.getSteps().isEmpty()) {
            lesson = buildDeterministicFallbackLesson(title, topic, targetMinutes, content);
        } else {
            normalizeLesson(lesson, title, topic, targetMinutes, "AI");
        }

        lessonCache.put(cacheKey, lesson);
        return lesson;
    }

    private TeachingBoardLessonDto tryGenerateViaGroq(String title, String topic, int targetMinutes, String content) {
        String systemPrompt = loadSystemPrompt();
        String userPrompt = "Document Title: " + title + "\n"
                + "Focus Topic: " + topic + "\n"
                + "Target Duration: " + targetMinutes + " minutes (~" + Math.max(5, Math.min(9, targetMinutes + 1)) + " steps)\n\n"
                + "Source Content:\n" + content;

        GroqChatClient.ChatOptions options = GroqChatClient.ChatOptions.ofJson(
                0.35, 3200, 35, "BuildStackLab-TeachingBoard/1.0");
        List<GroqChatClient.ChatMessage> messages = List.of(
                new GroqChatClient.ChatMessage("system", systemPrompt),
                new GroqChatClient.ChatMessage("user", userPrompt)
        );

        for (String model : groqChatClient.modelChain()) {
            try {
                String raw = groqChatClient.complete(model, messages, options);
                String json = GroqChatClient.extractJsonObject(GroqChatClient.stripJsonFences(raw));
                TeachingBoardLessonDto parsed = objectMapper.readValue(json, TeachingBoardLessonDto.class);
                if (parsed != null && parsed.getSteps() != null && !parsed.getSteps().isEmpty()) {
                    return parsed;
                }
            } catch (Exception e) {
                log.warn("TeachingBoardService model {} failed: {}", model, e.getMessage());
            }
        }
        return null;
    }

    void normalizeLesson(TeachingBoardLessonDto lesson, String title, String topic, int targetMinutes, String mode) {
        lesson.setTitle(nonBlankOr(lesson.getTitle(), title));
        lesson.setTopic(nonBlankOr(lesson.getTopic(), topic));
        lesson.setSummary(nonBlankOr(lesson.getSummary(), "Guided whiteboard walkthrough of " + lesson.getTitle()));
        lesson.setEstimatedMinutes(Math.max(2, Math.min(12, lesson.getEstimatedMinutes() > 0 ? lesson.getEstimatedMinutes() : targetMinutes)));
        lesson.setSourceMode(mode);

        List<TeachingBoardStepDto> cleaned = new ArrayList<>();
        int num = 1;
        for (TeachingBoardStepDto step : lesson.getSteps()) {
            if (step == null || step.getNarration() == null || step.getNarration().isBlank()) {
                continue;
            }
            step.setStepNumber(num++);
            step.setHeading(nonBlankOr(step.getHeading(), step.getStepNumber() + ". Key Concept"));
            int words = step.getNarration().trim().split("\\s+").length;
            int minDuration = Math.max(18, Math.round(words / 2.3f));
            step.setDurationSec(step.getDurationSec() > 0 ? Math.max(15, Math.min(150, step.getDurationSec())) : minDuration);
            normalizeElements(step);
            cleaned.add(step);
        }
        lesson.setSteps(cleaned);
    }

    private void normalizeElements(TeachingBoardStepDto step) {
        if (step.getElements() == null) {
            step.setElements(new ArrayList<>());
        }
        List<TeachingBoardElementDto> valid = new ArrayList<>();
        double fallbackY = 34;
        for (TeachingBoardElementDto el : step.getElements()) {
            if (el == null) continue;
            String t = el.getType() == null ? "bullet" : el.getType().trim().toLowerCase();
            if (!ALLOWED_TYPES.contains(t)) {
                t = "bullet";
            }
            el.setType(t);
            String c = el.getColor() == null ? "slate" : el.getColor().trim().toLowerCase();
            if (!ALLOWED_COLORS.contains(c)) {
                c = "blue";
            }
            el.setColor(c);
            el.setX(Math.max(36, Math.min(820, el.getX() > 0 ? el.getX() : 48)));
            el.setY(Math.max(22, Math.min(390, el.getY() > 0 ? el.getY() : fallbackY)));
            if ("box".equals(t) || "code".equals(t) || "highlight".equals(t)) {
                el.setWidth(Math.max(180, Math.min(960, el.getWidth() > 0 ? el.getWidth() : 320)));
                el.setHeight(Math.max(60, Math.min(200, el.getHeight() > 0 ? el.getHeight() : 100)));
            }
            if ("arrow".equals(t)) {
                el.setX2(Math.max(60, Math.min(980, el.getX2() > 0 ? el.getX2() : el.getX() + 120)));
                el.setY2(Math.max(24, Math.min(410, el.getY2() > 0 ? el.getY2() : el.getY())));
            }
            fallbackY = Math.min(370, fallbackY + 58);
            valid.add(el);
        }
        if (valid.isEmpty()) {
            valid.add(new TeachingBoardElementDto("heading", step.getHeading(), 48, 32, 0, 0, 0, 0, "amber", List.of()));
            valid.add(new TeachingBoardElementDto("bullet", abbreviate(step.getNarration(), 95), 48, 96, 0, 0, 0, 0, "slate", List.of()));
        }
        step.setElements(valid);
    }

    TeachingBoardLessonDto buildDeterministicFallbackLesson(String title, String topic, int targetMinutes, String content) {
        List<String> snippets = extractReadableChunks(content);
        String c1 = !snippets.isEmpty() ? snippets.get(0) : "Core definitions and problem motivation from " + title;
        String c2 = snippets.size() > 1 ? snippets.get(1) : "How data and control flow through the system step-by-step";
        String c3 = snippets.size() > 2 ? snippets.get(2) : "Edge cases, bottlenecks, and engineering tradeoffs";

        List<TeachingBoardStepDto> steps = List.of(
                new TeachingBoardStepDto(
                        1,
                        "1. Problem Framing: " + topic,
                        "Welcome to our whiteboard breakdown of " + title + ". Before jumping into syntax or details, let's zoom out and clarify what problem " + topic + " actually solves. Notice our starting notes emphasize: " + c1 + ". Let's map these building blocks onto the board cleanly.",
                        42,
                        List.of(
                                new TeachingBoardElementDto("heading", "Big Picture: " + topic, 48, 28, 0, 0, 0, 0, "amber", List.of()),
                                new TeachingBoardElementDto("box", "Core Focus", 48, 86, 360, 120, 0, 0, "blue", List.of(abbreviate(c1, 52), "Goal: build mental model first")),
                                new TeachingBoardElementDto("arrow", "Leads to", 424, 146, 0, 0, 520, 146, "green", List.of()),
                                new TeachingBoardElementDto("box", "Expected Outcome", 540, 86, 360, 120, 0, 0, "green", List.of("Clear invariants", "Predictable edge behavior"))
                        )
                ),
                new TeachingBoardStepDto(
                        2,
                        "2. Core Mechanism & Flow",
                        "Now look closely at how the core mechanism operates under the hood: " + c2 + ". Whenever you read complex material like this, trace the inputs on the left and the state transformation in the middle, rather than trying to memorize isolated facts.",
                        48,
                        List.of(
                                new TeachingBoardElementDto("heading", "Step-by-Step Mechanism", 48, 28, 0, 0, 0, 0, "blue", List.of()),
                                new TeachingBoardElementDto("box", "Input / State", 48, 90, 260, 110, 0, 0, "slate", List.of("Raw context", "Initial constraints")),
                                new TeachingBoardElementDto("arrow", "Transform", 320, 145, 0, 0, 410, 145, "amber", List.of()),
                                new TeachingBoardElementDto("box", "Key Rule", 425, 90, 380, 110, 0, 0, "violet", List.of(abbreviate(c2, 56))),
                                new TeachingBoardElementDto("bullet", "Watch boundaries carefully at every transition", 48, 240, 0, 0, 0, 0, "slate", List.of())
                        )
                ),
                new TeachingBoardStepDto(
                        3,
                        "3. Deep Dive & Edge Cases",
                        "Here is where most learners slip up. Look at this detail from the document: " + c3 + ". Think through what breaks under high load, empty inputs, or duplicate boundaries, and verify your invariant holds before shipping.",
                        45,
                        List.of(
                                new TeachingBoardElementDto("heading", "Critical Edge Cases", 48, 28, 0, 0, 0, 0, "red", List.of()),
                                new TeachingBoardElementDto("highlight", "Watch Out: Check boundary conditions & state consistency", 48, 88, 760, 56, 0, 0, "amber", List.of()),
                                new TeachingBoardElementDto("bullet", abbreviate(c3, 78), 48, 174, 0, 0, 0, 0, "slate", List.of()),
                                new TeachingBoardElementDto("code", "// Always validate preconditions cleanly before state mutation\nverifyInvariant(input, currentState);", 48, 232, 760, 100, 0, 0, "green", List.of())
                        )
                ),
                new TeachingBoardStepDto(
                        4,
                        "4. Summary & Practice Checklist",
                        "Let's wrap up with a quick mental checklist. You now have the framing, the internal mechanism, and the edge-case guardrails for " + title + ". Try pausing the board, sketching one example of your own right on this canvas, and then solving the coding lab.",
                        38,
                        List.of(
                                new TeachingBoardElementDto("heading", "Takeaway Checklist", 48, 28, 0, 0, 0, 0, "green", List.of()),
                                new TeachingBoardElementDto("box", "Mastery Checklist", 48, 86, 840, 180, 0, 0, "green", List.of(
                                        "1. State the invariant in one plain sentence",
                                        "2. Trace input -> state -> output on paper",
                                        "3. Test empty, boundary, and failure paths"
                                ))
                        )
                )
        );
        return new TeachingBoardLessonDto(title, topic, "Interactive whiteboard lesson for " + title, targetMinutes, "FALLBACK", steps);
    }

    private List<String> extractReadableChunks(String raw) {
        List<String> chunks = new ArrayList<>();
        if (raw == null || raw.isBlank()) {
            return chunks;
        }
        for (String part : raw.split("[\\n.!?]+")) {
            String trimmed = part.replaceAll("\\s+", " ").trim();
            if (trimmed.length() >= 30 && trimmed.length() <= 180) {
                chunks.add(trimmed);
                if (chunks.size() >= 6) break;
            }
        }
        return chunks;
    }

    private String loadSystemPrompt() {
        if (cachedSystemPrompt != null) {
            return cachedSystemPrompt;
        }
        try (InputStream in = TeachingBoardService.class.getResourceAsStream(SYSTEM_PROMPT_RESOURCE)) {
            if (in != null) {
                cachedSystemPrompt = new String(in.readAllBytes(), StandardCharsets.UTF_8);
                return cachedSystemPrompt;
            }
        } catch (IOException e) {
            log.warn("Unable to load teaching-board system prompt: {}", e.getMessage());
        }
        cachedSystemPrompt = "Return valid JSON with title, topic, summary, estimatedMinutes, and steps[].";
        return cachedSystemPrompt;
    }

    private static String nonBlankOr(String v, String fallback) {
        return (v != null && !v.isBlank()) ? v.trim() : fallback;
    }

    private static String abbreviate(String text, int maxLen) {
        if (text == null) return "";
        String clean = text.replaceAll("\\s+", " ").trim();
        return clean.length() <= maxLen ? clean : clean.substring(0, Math.max(0, maxLen - 3)) + "...";
    }
}
