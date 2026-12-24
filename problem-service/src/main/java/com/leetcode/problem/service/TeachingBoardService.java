package com.leetcode.problem.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.JsonNode;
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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Two-pass DeepLearning.AI Studio pedagogy generator:
 * Pass 1 crafts an intuition-first concrete worked example & conversational script;
 * Pass 2 directs synchronized 16:9 canvas primitives, word triggers, and tablet ink gestures.
 */
@Service
public class TeachingBoardService {

    private static final Logger log = LoggerFactory.getLogger(TeachingBoardService.class);
    private static final String PASS1_PROMPT_RESOURCE = "/prompts/teaching-pedagogy-plan.txt";
    private static final String PASS2_PROMPT_RESOURCE = "/prompts/teaching-visual-director.txt";
    private static final String LEGACY_PROMPT_RESOURCE = "/prompts/teaching-board-system.txt";
    private static final String ASK_STREAM_PROMPT_RESOURCE = "/prompts/teaching-ask-stream.txt";

    private static final int MAX_CACHED_LESSONS = 64;
    private static final int MAX_PROMPT_CHARS = 3800;
    private static final int MAX_VECTOR_OPS = 72;
    private static final Pattern BRACKET_CUE = Pattern.compile("\\[(?:cue|pause|emphasis)\\s*:?[^\\]]*\\]", Pattern.CASE_INSENSITIVE);
    private static final Pattern ITALIC_ASTERISKS = Pattern.compile("(^|\\s)\\*([A-Za-z][^*\\n]{0,60}?)\\*(?=\\s|[.,!?;:\")]|$)");
    private static final Pattern ARRAY_LITERAL = Pattern.compile("\\[\\s*[-\\w\"']+(?:\\s*,\\s*[-\\w\"']+){1,6}\\s*\\]");
    private static final Pattern HTML_TAG_PATTERN = Pattern.compile("<[^>]*>");
    private static final Pattern WHITESPACE_RUN = Pattern.compile("\\s+");
    private static final Pattern SVG_PATH_DISALLOWED = Pattern.compile("[^MmLlHhVvCcSsQqTtAaZzEe0-9.,\\s+-]");
    private static final String[][] INK_UNICODE_REPLACEMENTS = {
            {"\u2194", "<->"}, {"\u21d4", "<->"},
            {"\u2192", "->"}, {"\u21d2", "->"}, {"\u2190", "<-"},
            {"\u2260", "!="}, {"\u2264", "<="}, {"\u2265", ">="}, {"\u2248", "~="},
            {"\u226b", ">>"}, {"\u226a", "<<"},
            {"\u2208", " in "}, {"\u2227", " & "}, {"\u2228", " or "}, {"\u2295", " XOR "},
            {"\u2212", "-"}, {"\u2011", "-"}, {"\u2013", "-"}, {"\u2014", "-"},
            {"\u00d7", "x"}, {"\u03a3", "Sum "}, {"\u0394", "Delta"},
            {"\u2080", "0"}, {"\u2081", "1"}, {"\u2082", "2"}, {"\u2083", "3"}, {"\u2084", "4"},
            {"\u2085", "5"}, {"\u2086", "6"}, {"\u2087", "7"}, {"\u2088", "8"}, {"\u2089", "9"},
            {"\u2022", "-"}, {"\u2713", "ok"}, {"\u2705", "[ok]"},
            {"\u202f", " "}, {"\u00a0", " "}, {"\u200b", ""},
            {"\u2019", "'"}, {"\u2018", "'"}, {"\u201c", "\""}, {"\u201d", "\""}, {"\u2026", "..."}
    };

    private static final Set<String> ALLOWED_TYPES = Set.of(
            "heading", "sketch", "bullet", "box", "arrow", "code", "highlight",
            "worked_array", "code_spotlight", "pdf_excerpt", "pen_circle", "pen_underline",
            "strike_out", "erase_rect", "pointer_move", "callout",
            "handwrite", "table", "flow", "plot", "network_graph", "brace",
            "tree_graph", "balance_scale", "timeline_bars",
            "vector_scene", "grid_matrix", "diagram", "math_plot"
    );
    private static final Set<String> ALLOWED_VECTOR_OPS = Set.of(
            "subject", "hero_image", "pulse", "path", "curve", "poly", "line", "rect", "ellipse", "circle", "arrow", "text"
    );
    private static final Set<String> CONCEPT_STOP_WORDS = Set.of(
            "about", "after", "all", "also", "and", "another", "any", "are", "because", "been",
            "before", "being", "between", "both", "but", "come", "could", "does", "dont", "even",
            "every", "find", "from", "have", "here", "into", "just", "like", "live", "many",
            "more", "most", "much", "over", "places", "pretty", "really", "seem", "seems", "should",
            "some", "such", "than", "that", "their", "them", "then", "there", "these", "they",
            "this", "those", "through", "very", "what", "when", "where", "which", "while", "why",
            "with", "wont", "would", "your"
    );
    private static final Set<String> ALLOWED_SKETCH_ICONS = Set.of(
            "lightbulb", "warning", "balance", "stack", "pointer", "tree", "pipeline", "cache", "cpu", "lock"
    );
    private static final Set<String> ALLOWED_COLORS = Set.of("slate", "blue", "green", "amber", "red", "violet");
    private static final Set<String> ALLOWED_GESTURES = Set.of(
            "reveal", "write", "sketch", "circle", "underline", "strike", "erase", "move", "spotlight", "trace"
    );
    private static final Set<String> ALLOWED_CURVES = Set.of(
            "linear", "relu", "sigmoid", "quadratic", "logarithmic"
    );
    private static final Set<String> OVERLAY_TYPES = Set.of("pen_circle", "pen_underline", "strike_out", "erase_rect", "brace");
    private static final Set<String> ALLOWED_ZONES = Set.of("header", "left_visual", "right_notes", "bottom_code", "overlay");
    private static final Set<String> ALLOWED_ACTIONS = Set.of("draw", "mutate", "highlight", "cross_out", "erase", "move_pointer", "summarize");

    private static final double HERO_BOX_X = 56;
    private static final double HERO_BOX_Y = 28;
    private static final double HERO_BOX_W = 288;
    private static final double HERO_BOX_H = 216;

    private final GroqChatClient groqChatClient;
    private final ObjectMapper objectMapper;
    private final VoiceSynthesisService voiceSynthesisService;
    private final SvgStrokeLibraryService svgStrokeLibraryService;
    private final VisualAssetService visualAssetService;
    @Value("${whiteboard.hero-llm-generation-enabled:false}")
    private boolean heroLlmGenerationEnabled = false;
    private final Map<String, String> promptCache = Collections.synchronizedMap(new LinkedHashMap<>());

    private final Map<String, TeachingBoardLessonDto> lessonCache = Collections.synchronizedMap(
            new LinkedHashMap<>(32, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, TeachingBoardLessonDto> eldest) {
                    return size() > MAX_CACHED_LESSONS;
                }
            }
    );

    public TeachingBoardService(GroqChatClient groqChatClient, ObjectMapper objectMapper) {
        this(groqChatClient, objectMapper, null, null);
    }

    public TeachingBoardService(GroqChatClient groqChatClient,
                                ObjectMapper objectMapper,
                                VoiceSynthesisService voiceSynthesisService) {
        this(groqChatClient, objectMapper, voiceSynthesisService, null);
    }

    public TeachingBoardService(GroqChatClient groqChatClient,
                                ObjectMapper objectMapper,
                                VoiceSynthesisService voiceSynthesisService,
                                SvgStrokeLibraryService svgStrokeLibraryService) {
        this(groqChatClient, objectMapper, voiceSynthesisService, svgStrokeLibraryService, null);
    }

    @Autowired
    public TeachingBoardService(GroqChatClient groqChatClient,
                                ObjectMapper objectMapper,
                                VoiceSynthesisService voiceSynthesisService,
                                SvgStrokeLibraryService svgStrokeLibraryService,
                                VisualAssetService visualAssetService) {
        this.groqChatClient = groqChatClient;
        this.objectMapper = objectMapper;
        this.voiceSynthesisService = voiceSynthesisService;
        this.svgStrokeLibraryService = svgStrokeLibraryService;
        this.visualAssetService = visualAssetService;
    }

    void setHeroLlmGenerationEnabled(boolean heroLlmGenerationEnabled) {
        this.heroLlmGenerationEnabled = heroLlmGenerationEnabled;
    }

    /**
     * Streams a live interactive Q&A answer beat-by-beat using NDJSON deltas from Groq and
     * per-sentence aligned TTS synthesis, falling back deterministically when offline.
     */
    public void streamAskResponse(
            AskWhiteboardRequest request,
            Consumer<WhiteboardStreamBeatEvent> onEvent,
            BooleanSupplier isCancelled) {
        String question = nonBlankOr(request.getQuestion(), "Explain this concept simply.");
        String title = nonBlankOr(request.getTitle(), "Whiteboard Q&A");
        String topic = nonBlankOr(request.getTopic(), "");
        String stepHeading = nonBlankOr(request.getCurrentStepHeading(), "");
        String stepNarration = abbreviate(nonBlankOr(request.getCurrentStepNarration(), ""), 500);
        String contentExcerpt = buildCompactContentExcerpt(request.getContentContext(), 1600);
        String voiceId = request.getVoiceId();
        double speed = Math.max(0.5, Math.min(2.0, request.getSpeed() > 0 ? request.getSpeed() : 1.0));
        String ctxLower = (title + " " + topic + " " + question + " " + contentExcerpt).toLowerCase(Locale.ROOT);

        Set<String> declaredIds = new java.util.HashSet<>();
        AtomicInteger beatSeq = new AtomicInteger(0);
        AtomicBoolean emittedAny = new AtomicBoolean(false);
        AtomicBoolean emittedDone = new AtomicBoolean(false);
        String defaultHeading = "Q: " + abbreviate(question, 38);

        if (groqChatClient.isConfigured()) {
            String systemPrompt = loadPrompt(ASK_STREAM_PROMPT_RESOURCE, LEGACY_PROMPT_RESOURCE);
            StringBuilder userMsg = new StringBuilder("Question: ").append(question).append("\n");
            if (!title.isEmpty()) userMsg.append("Lesson: ").append(title).append("\n");
            if (!topic.isEmpty()) userMsg.append("Topic: ").append(topic).append("\n");
            if (!stepHeading.isEmpty()) userMsg.append("Paused Slide: ").append(stepHeading).append("\n");
            if (!stepNarration.isEmpty()) userMsg.append("Slide Narration: ").append(stepNarration).append("\n");
            if (!contentExcerpt.isEmpty()) userMsg.append("Context: ").append(contentExcerpt).append("\n");

            List<GroqChatClient.ChatMessage> messages = List.of(
                    new GroqChatClient.ChatMessage("system", systemPrompt),
                    new GroqChatClient.ChatMessage("user", userMsg.toString())
            );
            GroqChatClient.ChatOptions options = GroqChatClient.ChatOptions.ofText(
                    0.35, 1600, 120, "BuildStackLab-LiveQA/1.0").withReasoningEffort("low");

            for (String model : groqChatClient.modelChain()) {
                if (isCancelled != null && isCancelled.getAsBoolean()) return;
                try {
                    groqChatClient.streamLines(model, messages, options, rawLine -> {
                        if (isCancelled != null && isCancelled.getAsBoolean()) return;
                        parseAndEmitQaLine(rawLine, defaultHeading, voiceId, speed, ctxLower,
                                declaredIds, beatSeq, emittedAny, emittedDone, onEvent);
                    }, isCancelled);
                    if (emittedAny.get()) {
                        if (!emittedDone.get() && (isCancelled == null || !isCancelled.getAsBoolean())) {
                            emitQaBeat("done", defaultHeading, "Let me know if you want to explore another step.",
                                    null, voiceId, speed, ctxLower, declaredIds, beatSeq, onEvent);
                        }
                        return;
                    }
                } catch (Exception e) {
                    log.warn("Live Q&A stream failed on model {} (emitted={}): {}", model, emittedAny.get(), e.getMessage());
                    if (emittedAny.get()) {
                        if (!emittedDone.get() && (isCancelled == null || !isCancelled.getAsBoolean())) {
                            emitQaBeat("done", defaultHeading, "", null, voiceId, speed, ctxLower, declaredIds, beatSeq, onEvent);
                        }
                        return;
                    }
                }
            }
        }

        // Deterministic fallback Q&A beats so unit tests and offline mode always teach cleanly
        emitQaBeat("heading", defaultHeading,
                "Great question about " + abbreviate(question, 60) + ".",
                studioEl("heading", defaultHeading, 48, 28, 0, 0, "amber", "", "reveal", List.of(), List.of()),
                voiceId, speed, ctxLower, declaredIds, beatSeq, onEvent);
        TeachingBoardElementDto qaVisual = buildFallbackQaVisual(question, title);
        qaVisual.setId("q1");
        emitQaBeat("beat", defaultHeading,
                "Think of this step by breaking down the core rule behind what is happening here.",
                qaVisual, voiceId, speed, ctxLower, declaredIds, beatSeq, onEvent);
        TeachingBoardElementDto note = studioEl("handwrite", toInkSafeAscii(abbreviate(
                !stepHeading.isEmpty() ? stepHeading + " -> key idea" : question, 44)),
                56, 268, 440, 42, "slate", "", "write", List.of(), List.of());
        note.setId("q2");
        emitQaBeat("beat", defaultHeading,
                !stepNarration.isEmpty() ? abbreviate(stepNarration, 130) : "Focus on how each step transforms the state safely.",
                note, voiceId, speed, ctxLower, declaredIds, beatSeq, onEvent);
        emitQaBeat("done", defaultHeading,
                "You can jump right back to the lesson or ask another question anytime.",
                null, voiceId, speed, ctxLower, declaredIds, beatSeq, onEvent);
    }

    private void parseAndEmitQaLine(
            String rawLine, String defaultHeading, String voiceId, double speed, String ctxLower,
            Set<String> declaredIds, AtomicInteger beatSeq, AtomicBoolean emittedAny, AtomicBoolean emittedDone,
            Consumer<WhiteboardStreamBeatEvent> onEvent) {
        String cleanJson = GroqChatClient.extractJsonObject(GroqChatClient.stripJsonFences(rawLine));
        if (cleanJson.isEmpty() || !cleanJson.startsWith("{")) return;
        try {
            JsonNode node = objectMapper.readTree(cleanJson);
            String kind = node.path("kind").asText("").trim().toLowerCase(Locale.ROOT);
            String heading = nonBlankOr(node.path("heading").asText(""), defaultHeading);
            String speak = node.path("speak").asText("");
            JsonNode elNode = node.get("element");
            TeachingBoardElementDto el = (elNode != null && elNode.isObject())
                    ? objectMapper.treeToValue(elNode, TeachingBoardElementDto.class)
                    : null;

            if ("heading".equals(kind) && el == null) {
                el = studioEl("heading", heading, 48, 28, 0, 0, "amber", "", "reveal", List.of(), List.of());
            } else if ("done".equals(kind)) {
                emittedDone.set(true);
            } else if (kind.isEmpty()) {
                kind = el != null ? "beat" : "heading";
            }

            if (speak.isBlank() && el == null) return;
            emittedAny.set(true);
            String resolvedType = ("heading".equals(kind) || "done".equals(kind)) ? kind : "beat";
            emitQaBeat(resolvedType, heading, speak, el, voiceId, speed, ctxLower, declaredIds, beatSeq, onEvent);
        } catch (Exception e) {
            log.debug("Skipping malformed NDJSON Q&A line: {}", e.getMessage());
        }
    }

    private void emitQaBeat(
            String eventType, String heading, String speak, TeachingBoardElementDto rawElement,
            String voiceId, double speed, String ctxLower, Set<String> declaredIds,
            AtomicInteger beatSeq, Consumer<WhiteboardStreamBeatEvent> onEvent) {
        String cleanSpeak = sanitizeSpokenNarration(speak);
        String cleanHeading = toInkSafeAscii(nonBlankOr(heading, "Whiteboard Q&A"));

        TeachingBoardElementDto cleanEl = null;
        if (rawElement != null) {
            if (rawElement.getId() != null && !rawElement.getId().isBlank()) {
                declaredIds.add(rawElement.getId().trim());
            }
            cleanEl = sanitizeSingleElement(rawElement, ctxLower, cleanSpeak.toLowerCase(Locale.ROOT), declaredIds);
        }

        WhiteboardStreamBeatEvent ev = new WhiteboardStreamBeatEvent();
        ev.setEventType(eventType);
        ev.setBeatIndex(beatSeq.getAndIncrement());
        ev.setHeading(cleanHeading);
        ev.setSpeak(cleanSpeak);
        ev.setElement(cleanEl);

        int wordCount = cleanSpeak.isEmpty() ? 0 : cleanSpeak.split("\\s+").length;
        double estDurationMs = wordCount == 0 ? 1200.0 : Math.max(1600.0, (wordCount * 360.0) / speed);

        Optional<TeachingVoiceAlignedDto> aligned = (!cleanSpeak.isEmpty() && voiceSynthesisService != null)
                ? voiceSynthesisService.synthesizeAlignedSpeech(new TeachingVoiceRequest(cleanSpeak, voiceId, "auto", speed))
                : Optional.empty();
        if (aligned.isPresent()) {
            TeachingVoiceAlignedDto dto = aligned.get();
            ev.setAudioBase64(dto.getAudioBase64());
            ev.setMimeType(nonBlankOr(dto.getMimeType(), "audio/mpeg"));
            List<VoiceWordTimingDto> words = dto.getWords() != null ? dto.getWords() : List.of();
            ev.setWords(words);
            ev.setProvider(nonBlankOr(dto.getProvider(), "kokoro"));
            double audioDur = dto.getDurationMs() > 0 ? dto.getDurationMs()
                    : (!words.isEmpty() ? words.get(words.size() - 1).getEndMs() : estDurationMs);
            ev.setDurationMs(Math.max(800.0, audioDur));
        } else {
            ev.setProvider("browser");
            ev.setDurationMs(estDurationMs);
        }
        onEvent.accept(ev);
    }

    public TeachingBoardLessonDto generateLesson(TeachingBoardRequest request) {
        String title = nonBlankOr(request.getTitle(), "Document Walkthrough");
        String topic = nonBlankOr(request.getTopic(), "Core Intuition & Architecture");
        int targetMinutes = Math.max(2, Math.min(10, request.getTargetMinutes() > 0 ? request.getTargetMinutes() : 6));
        String content = buildCompactContentExcerpt(request.getContent(), MAX_PROMPT_CHARS);

        String cacheKey = title + "|" + topic + "|" + targetMinutes + "|" + content.hashCode();
        TeachingBoardLessonDto cached = lessonCache.get(cacheKey);
        if (cached != null) {
            return cached;
        }

        TeachingBoardLessonDto lesson = null;
        if (groqChatClient.isConfigured()) {
            lesson = tryGenerateTwoPassStudioLesson(title, topic, targetMinutes, content);
        }

        if (lesson == null || lesson.getSteps() == null || lesson.getSteps().isEmpty()) {
            lesson = buildDeterministicFallbackLesson(title, topic, targetMinutes, content);
        }
        normalizeLesson(lesson, title, topic, targetMinutes,
                lesson.getSourceMode() != null ? lesson.getSourceMode() : "AI");

        if (!"FALLBACK".equalsIgnoreCase(lesson.getSourceMode()) || !groqChatClient.isConfigured()) {
            lessonCache.put(cacheKey, lesson);
        }
        return lesson;
    }

    private TeachingBoardLessonDto tryGenerateTwoPassStudioLesson(
            String title, String topic, int targetMinutes, String content) {
        PedagogyPlan plan = runPass1PedagogyPlan(title, topic, targetMinutes, content);
        if (plan == null || plan.steps == null || plan.steps.isEmpty()) {
            return null;
        }
        cleanPlanNarrations(plan);
        hydrateHeroAssets(plan);

        VisualDirectorPlan visuals = runPass2VisualDirector(plan);
        return assembleStudioLesson(plan, visuals, title, topic, targetMinutes);
    }

    private static final int MAX_NEW_HERO_ENQUEUES_PER_LESSON = 3;

    /** Resolves Pass-1 heroAsset requests against VisualAssetService ($0 runtime) and pre-maps 0..1000 anchors. */
    void hydrateHeroAssets(PedagogyPlan plan) {
        if (!heroLlmGenerationEnabled || visualAssetService == null || plan == null || plan.steps == null) return;

        // Aggregate requestedAnchors across all beats per canonicalKey so a single master diagram
        // gets all anchors needed across the entire lesson in one backfill job.
        Map<String, String> keyToDesc = new LinkedHashMap<>();
        Map<String, java.util.Set<String>> keyToAnchors = new LinkedHashMap<>();
        for (PedagogyStepPlan step : plan.steps) {
            if (step == null || step.heroAsset == null || step.heroAsset.canonicalKey == null
                    || step.heroAsset.canonicalKey.isBlank()) {
                continue;
            }
            String normKey = VisualAssetService.normalizeCanonicalKey(step.heroAsset.canonicalKey);
            if (normKey.isEmpty()) continue;
            if (!keyToDesc.containsKey(normKey) && step.heroAsset.promptDescription != null
                    && !step.heroAsset.promptDescription.isBlank()) {
                keyToDesc.put(normKey, step.heroAsset.promptDescription);
            }
            java.util.Set<String> anchors = keyToAnchors.computeIfAbsent(normKey, k -> new java.util.LinkedHashSet<>());
            if (step.heroAsset.requestedAnchors != null) {
                for (String a : step.heroAsset.requestedAnchors) {
                    if (a != null && !a.isBlank()) anchors.add(a.trim());
                }
            }
        }

        Map<String, ResolvedHeroContext> resolvedByKey = new java.util.HashMap<>();
        int enqueuedCount = 0;
        for (Map.Entry<String, java.util.Set<String>> entry : keyToAnchors.entrySet()) {
            String normKey = entry.getKey();
            boolean allowQueue = enqueuedCount < MAX_NEW_HERO_ENQUEUES_PER_LESSON;
            List<String> mergedAnchors = new ArrayList<>(entry.getValue());
            String desc = keyToDesc.get(normKey);

            Optional<VisualAssetService.ResolvedHeroAsset> resolved = allowQueue
                    ? visualAssetService.resolveOrQueue(normKey, desc, mergedAnchors)
                    : visualAssetService.resolveOrQueue(normKey, desc, mergedAnchors, false);
            if (resolved.isPresent()) {
                VisualAssetService.ResolvedHeroAsset asset = resolved.get();
                Map<String, double[]> mapped = new LinkedHashMap<>();
                for (Map.Entry<String, VisualAssetService.AnchorPoint> e : asset.anchors().entrySet()) {
                    double[] pt = VisualAssetService.mapAnchorToCanvas(
                            e.getValue(), HERO_BOX_X, HERO_BOX_Y, HERO_BOX_W, HERO_BOX_H);
                    mapped.put(e.getKey(), new double[]{Math.round(pt[0]), Math.round(pt[1])});
                }
                resolvedByKey.put(normKey, new ResolvedHeroContext(
                        asset.cdnUrl(), HERO_BOX_X, HERO_BOX_Y, HERO_BOX_W, HERO_BOX_H, mapped));
            } else if (allowQueue) {
                enqueuedCount++;
            } else {
                log.warn("Skipped hero backfill enqueue for '{}' (exceeded max {} new assets per lesson)",
                        normKey, MAX_NEW_HERO_ENQUEUES_PER_LESSON);
            }
        }

        for (PedagogyStepPlan step : plan.steps) {
            if (step == null || step.heroAsset == null || step.heroAsset.canonicalKey == null) continue;
            String normKey = VisualAssetService.normalizeCanonicalKey(step.heroAsset.canonicalKey);
            ResolvedHeroContext ctx = resolvedByKey.get(normKey);
            if (ctx != null) {
                step.resolvedHero = ctx;
            }
        }
    }

    /** Supplies Pass 1 with existing cached keys + exact anchor names so the planner reuses assets instead of drifting. */
    private String buildHeroRagHint(String query) {
        if (visualAssetService == null) return "";
        List<VisualAssetService.RagCandidate> candidates = visualAssetService.findRagCandidates(query, 5);
        if (candidates.isEmpty()) return "";
        StringBuilder sb = new StringBuilder("\nExisting Cached Hero Assets (reuse exact canonicalKey & anchor names if fitting):\n");
        for (VisualAssetService.RagCandidate c : candidates) {
            sb.append("- ").append(c.canonicalKey()).append(" anchors=").append(c.anchors()).append('\n');
        }
        return sb.toString();
    }

    private PedagogyPlan runPass1PedagogyPlan(String title, String topic, int targetMinutes, String content) {
        String systemPrompt = loadPrompt(PASS1_PROMPT_RESOURCE, LEGACY_PROMPT_RESOURCE);
        int targetSteps = Math.max(6, Math.min(10, targetMinutes + 2));
        String ragHint = buildHeroRagHint(title + " " + topic);
        String userPrompt = "Title: " + title + "\n"
                + "Focus: " + topic + "\n"
                + "Target Duration: " + targetMinutes + " min (" + targetSteps + " scenes)\n"
                + ragHint + "\n"
                + "Source Material:\n" + content;

        GroqChatClient.ChatOptions options = GroqChatClient.ChatOptions.ofText(
                0.65, 6500, 45, "BuildStackLab-TeachingStudio/2.0").withReasoningEffort("low");
        List<GroqChatClient.ChatMessage> messages = List.of(
                new GroqChatClient.ChatMessage("system", systemPrompt),
                new GroqChatClient.ChatMessage("user", userPrompt)
        );

        for (String model : groqChatClient.modelChain()) {
            try {
                String raw = groqChatClient.complete(model, messages, options);
                String json = GroqChatClient.extractJsonObject(GroqChatClient.stripJsonFences(raw));
                log.info("Pass1_Debug model={} rawJson={}", model, json);
                PedagogyPlan parsed = objectMapper.readValue(json, PedagogyPlan.class);
                if (parsed != null && parsed.steps != null && !parsed.steps.isEmpty()) {
                    return parsed;
                }
            } catch (Exception e) {
                log.warn("Pass 1 pedagogy model {} failed: {}", model, e.getMessage());
            }
        }
        return null;
    }

    private VisualDirectorPlan runPass2VisualDirector(PedagogyPlan plan) {
        try {
            // Include compressed spoken narration so Pass 2 syncs pen cues tightly while staying under Groq's TPM budget
            PedagogyPlan slim = new PedagogyPlan();
            slim.title = plan.title;
            slim.topic = plan.topic;
            slim.concreteExample = plan.concreteExample;
            for (PedagogyStepPlan src : plan.steps) {
                if (src == null) continue;
                PedagogyStepPlan cp = new PedagogyStepPlan();
                cp.stepNumber = src.stepNumber;
                cp.heading = src.heading;
                cp.visualKind = src.visualKind;
                cp.workedState = src.workedState;
                cp.traceItems = src.traceItems;
                cp.tableRows = src.tableRows;
                cp.flowSteps = src.flowSteps;
                cp.xLabel = src.xLabel;
                cp.yLabel = src.yLabel;
                cp.curve = src.curve;
                cp.networkLayers = src.networkLayers;
                cp.vectorOps = src.vectorOps;
                cp.activeIndices = src.activeIndices;
                cp.codeSnippet = src.codeSnippet;
                cp.boardLines = src.boardLines;
                cp.handwrittenNote = src.handwrittenNote;
                cp.narration = abbreviate(src.narration, 160);
                cp.takeaway = src.takeaway;
                cp.cueWords = src.cueWords;
                cp.keepPrevious = src.keepPrevious;
                cp.resolvedHero = src.resolvedHero;
                slim.steps.add(cp);
            }
            String compactPlanJson = objectMapper.writeValueAsString(slim);
            String systemPrompt = loadPrompt(PASS2_PROMPT_RESOURCE, LEGACY_PROMPT_RESOURCE);
            GroqChatClient.ChatOptions options = GroqChatClient.ChatOptions.ofText(
                    0.30, 6000, 120, "BuildStackLab-TeachingVisualDirector/2.0").withReasoningEffort("low");
            List<GroqChatClient.ChatMessage> messages = List.of(
                    new GroqChatClient.ChatMessage("system", systemPrompt),
                    new GroqChatClient.ChatMessage("user", "Direct slides for:\n" + compactPlanJson)
            );

            // Prefer secondary model for Pass 2 layout when available so Pass 1 + Pass 2 don't collide on the same 8k TPM quota
            List<String> chain = new ArrayList<>(groqChatClient.modelChain());
            if (chain.size() > 1) {
                Collections.rotate(chain, -1);
            }
            for (String model : chain) {
                try {
                    String raw = groqChatClient.complete(model, messages, options);
                    String json = GroqChatClient.extractJsonObject(GroqChatClient.stripJsonFences(raw));
                    log.info("Pass2_DEBUG model={} rawJson={}", model, json);
                    VisualDirectorPlan parsed = objectMapper.readValue(json, VisualDirectorPlan.class);
                    if (parsed != null && parsed.steps != null && !parsed.steps.isEmpty()) {
                        return parsed;
                    }
                } catch (Exception e) {
                    log.warn("Pass 2 visual director model {} failed: {}", model, e.getMessage());
                }
            }
        } catch (Exception e) {
            log.warn("Failed serializing Pass 1 plan for Pass 2: {}", e.getMessage());
        }
        return null;
    }

    private TeachingBoardLessonDto assembleStudioLesson(
            PedagogyPlan plan, VisualDirectorPlan visuals, String fallbackTitle, String fallbackTopic, int targetMinutes) {
        Map<Integer, VisualStepPlan> visualByStep = new LinkedHashMap<>();
        if (visuals != null && visuals.steps != null) {
            for (VisualStepPlan v : visuals.steps) {
                if (v != null && v.elements != null && !v.elements.isEmpty()) {
                    visualByStep.put(v.stepNumber, v);
                }
            }
        }

        List<TeachingBoardStepDto> steps = new ArrayList<>();
        int index = 0;
        for (PedagogyStepPlan p : plan.steps) {
            if (p == null || p.narration == null || p.narration.isBlank()) continue;
            index++;
            int stepNo = p.stepNumber > 0 ? p.stepNumber : index;
            VisualStepPlan vPlan = visualByStep.get(stepNo);
            if (vPlan == null && visuals != null && visuals.steps != null && index - 1 < visuals.steps.size()) {
                vPlan = visuals.steps.get(index - 1);
            }
            List<TeachingBoardElementDto> elements = (vPlan != null && vPlan.elements != null && !vPlan.elements.isEmpty())
                    ? mergePass1VectorSceneIfDropped(vPlan.elements, p)
                    : synthesizeStudioElementsFromPlan(p, plan.concreteExample);
            enforceHeroAssetIntegrity(elements, p.resolvedHero);

            TeachingBoardStepDto dto = new TeachingBoardStepDto(stepNo, p.heading, p.narration, 0, elements);
            dto.setTakeaway(nonBlankOr(p.takeaway, abbreviate(p.workedState, 90)));
            dto.setWorkedExample(nonBlankOr(p.workedState, plan.concreteExample));
            dto.setCueWords(p.cueWords != null ? p.cueWords : new ArrayList<>());
            dto.setKeepPrevious(p.keepPrevious || (vPlan != null && vPlan.keepPrevious));
            steps.add(dto);
        }

        TeachingBoardLessonDto lesson = new TeachingBoardLessonDto(
                nonBlankOr(plan.title, fallbackTitle),
                nonBlankOr(plan.topic, fallbackTopic),
                nonBlankOr(plan.summary, "Intuition-first studio lesson on " + fallbackTopic),
                targetMinutes,
                "AI",
                steps
        );
        lesson.setConcreteExample(nonBlankOr(plan.concreteExample, ""));
        lesson.setPedagogyMode("INTUITION_STUDIO");
        return lesson;
    }

    List<TeachingBoardElementDto> synthesizeStudioElementsFromPlan(PedagogyStepPlan planStep, String concreteExample) {
        List<TeachingBoardElementDto> elements = new ArrayList<>();
        List<String> cues = planStep.cueWords != null ? planStep.cueWords : List.of();
        String cue1 = !cues.isEmpty() ? cues.get(0) : "";
        String cue2 = cues.size() > 1 ? cues.get(1) : cue1;
        String cue3 = cues.size() > 2 ? cues.get(2) : cue2;

        elements.add(studioEl("heading", nonBlankOr(planStep.heading, "Core Insight"),
                48, 26, 0, 0, "slate", "", "reveal", List.of(), List.of()));

        String primaryTargetId = "main_anchor";
        String kind = planStep.visualKind != null ? planStep.visualKind.trim().toLowerCase(Locale.ROOT) : "";

        boolean addedPrimaryLeft = false;
            boolean hasDiagItems = planStep.traceItems != null && planStep.traceItems.size() >= 2;
            if ("vector_scene".equals(kind) && planStep.vectorOps != null && !planStep.vectorOps.isEmpty()) {
            TeachingBoardElementDto vec = studioEl("vector_scene", nonBlankOr(planStep.workedState, nonBlankOr(planStep.heading, "Visual Diagram")),
                    56, 102, 460, 245, "blue", cue1, "sketch", List.of(), List.of());
            vec.setId(primaryTargetId);
            vec.setVectorOps(sanitizeVectorOps(planStep.vectorOps, "blue"));
            elements.add(vec);
            addedPrimaryLeft = true;
        } else if ("diagram".equals(kind) && hasDiagItems) {
            boolean isWide = planStep.traceItems.size() >= 6;
            TeachingBoardElementDto dgm = studioEl("diagram", nonBlankOr(planStep.workedState, nonBlankOr(planStep.heading, "Architecture")),
                    56, 102, isWide ? 920 : 460, isWide ? 280 : 250, "blue", cue1, "sketch",
                    planStep.traceItems, planStep.activeIndices != null ? planStep.activeIndices : List.of(0));
            dgm.setId(primaryTargetId);
            dgm.setXLabel(nonBlankOr(planStep.xLabel, "LR"));
            dgm.setYLabel(nonBlankOr(planStep.yLabel, ""));
            if (planStep.networkLayers != null) dgm.setLayers(planStep.networkLayers);
            if (isWide) dgm.setZone("bottom_code");
            elements.add(dgm);
            addedPrimaryLeft = true;
        } else if ("grid_matrix".equals(kind) && hasDiagItems) {
            TeachingBoardElementDto grid = studioEl("grid_matrix", nonBlankOr(planStep.workedState, "Grid State"),
                    56, 102, 460, 245, "blue", cue1, "sketch",
                    planStep.traceItems, planStep.activeIndices != null ? planStep.activeIndices : List.of(0));
            grid.setId(primaryTargetId);
            grid.setXLabel(nonBlankOr(planStep.xLabel, ""));
            grid.setYLabel(nonBlankOr(planStep.yLabel, ""));
            if (planStep.networkLayers != null) grid.setLayers(planStep.networkLayers);
            elements.add(grid);
            addedPrimaryLeft = true;
        } else if ("math_plot".equals(kind) && planStep.curve != null && !planStep.curve.isBlank()) {
            TeachingBoardElementDto mp = studioEl("math_plot", nonBlankOr(planStep.workedState, "Function Plot"),
                    56, 102, 460, 245, "blue", cue1, "sketch",
                    planStep.traceItems != null ? planStep.traceItems : List.of(), List.of());
            mp.setId(primaryTargetId);
            mp.setCurve(planStep.curve);
            mp.setXLabel(nonBlankOr(planStep.xLabel, "x"));
            mp.setYLabel(nonBlankOr(planStep.yLabel, "y"));
            elements.add(mp);
            addedPrimaryLeft = true;
        } else if ("network".equals(kind) && hasMultiNodeLayer(planStep.networkLayers)) {
            TeachingBoardElementDto net = studioEl("network_graph", nonBlankOr(planStep.workedState, "Layered Network"),
                    56, 102, 460, 230, "blue", cue1, "sketch", List.of(),
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(0));
            net.setId(primaryTargetId);
            net.setLayers(planStep.networkLayers);
            elements.add(net);
            addedPrimaryLeft = true;
        } else if ("plot".equals(kind) && planStep.curve != null && !planStep.curve.isBlank()) {
            TeachingBoardElementDto plot = studioEl("plot", nonBlankOr(planStep.workedState, "Response Curve"),
                    56, 102, 450, 240, "blue", cue1, "sketch", List.of(), List.of());
            plot.setId(primaryTargetId);
            plot.setXLabel(nonBlankOr(planStep.xLabel, "Input x"));
            plot.setYLabel(nonBlankOr(planStep.yLabel, "Output y"));
            plot.setCurve(planStep.curve);
            elements.add(plot);
            addedPrimaryLeft = true;
        } else if (planStep.traceItems != null && !planStep.traceItems.isEmpty()) {
            TeachingBoardElementDto arr = studioEl("worked_array",
                    nonBlankOr(planStep.workedState, concreteExample),
                    56, 98, 465, 145, "blue", cue1, "trace",
                    planStep.traceItems,
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(0));
            arr.setId(primaryTargetId);
            elements.add(arr);
            addedPrimaryLeft = true;
        } else if ("flow".equals(kind) || (planStep.flowSteps != null && !planStep.flowSteps.isEmpty())) {
            List<String> steps = (planStep.flowSteps != null && !planStep.flowSteps.isEmpty())
                    ? planStep.flowSteps
                    : splitFlowFallback(nonBlankOr(planStep.workedState, concreteExample));
            TeachingBoardElementDto flow = studioEl("flow", nonBlankOr(planStep.heading, "Step Flow"),
                    56, 102, 460, 160, "blue", cue1, "sketch", steps,
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(1));
            flow.setId(primaryTargetId);
            elements.add(flow);
            addedPrimaryLeft = true;
        }

        if (planStep.tableRows != null && !planStep.tableRows.isEmpty()) {
            double tblY = addedPrimaryLeft ? 260 : 102;
            double tblH = addedPrimaryLeft ? 190 : 230;
            TeachingBoardElementDto tbl = studioEl("table", addedPrimaryLeft ? "State Comparison" : nonBlankOr(planStep.workedState, "State Table"),
                    56, tblY, 465, tblH, "blue", cue1, "sketch", planStep.tableRows,
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(1));
            if (!addedPrimaryLeft) tbl.setId(primaryTargetId);
            elements.add(tbl);
            addedPrimaryLeft = true;
        } else if (!addedPrimaryLeft && "table".equals(kind)) {
            List<String> rows = deriveTableRowsFromNotes(planStep.boardLines, nonBlankOr(planStep.workedState, concreteExample));
            TeachingBoardElementDto tbl = studioEl("table", nonBlankOr(planStep.workedState, "Comparison"),
                    56, 102, 460, 220, "blue", cue1, "sketch", rows,
                    planStep.activeIndices != null ? planStep.activeIndices : List.of(1));
            tbl.setId(primaryTargetId);
            elements.add(tbl);
            addedPrimaryLeft = true;
        } else if (!addedPrimaryLeft && planStep.workedState != null && !planStep.workedState.isBlank()) {
            TeachingBoardElementDto sk = studioEl("sketch", abbreviate(planStep.workedState, 44),
                    56, 110, 210, 150, "blue", cue1, "sketch", List.of(), List.of());
            sk.setIcon(inferSketchIcon(planStep.heading + " " + planStep.workedState));
            sk.setId(primaryTargetId);
            elements.add(sk);
            addedPrimaryLeft = true;
        } else if (!addedPrimaryLeft) {
            TeachingBoardElementDto sk = studioEl("sketch", abbreviate(nonBlankOr(planStep.heading, "Core Intuition"), 34),
                    56, 110, 210, 150, "blue", cue1, "sketch", List.of(), List.of());
            sk.setIcon(inferSketchIcon(planStep.heading + " " + planStep.takeaway));
            sk.setId(primaryTargetId);
            elements.add(sk);
            addedPrimaryLeft = true;
        }

        if (planStep.pdfExcerpt != null && !planStep.pdfExcerpt.isBlank() && addedPrimaryLeft) {
            elements.add(studioEl("pdf_excerpt", abbreviate(planStep.pdfExcerpt, 120),
                    56, 268, 460, 74, "slate", cue2, "reveal", List.of(), List.of()));
        }

        List<String> microLines = buildMicroBoardLines(planStep, concreteExample);
        List<String> paletteCycle = List.of("slate", "blue", "green", "red");
        double lineY = 108;
        String lastNoteId = "";
        for (int idx = 0; idx < microLines.size(); idx++) {
            String text = microLines.get(idx);
            String cue = cues.isEmpty() ? "" : cues.get(Math.min(cues.size() - 1, idx + 1));
            String color = idx == 0 ? "blue" : paletteCycle.get(idx % paletteCycle.size());
            TeachingBoardElementDto lineEl = studioEl("handwrite", text,
                    556, lineY, 450, 38, color, cue, "write", List.of(), List.of());
            String lineId = idx == 0 ? "note_anchor" : "line_" + (idx + 1);
            lineEl.setId(lineId);
            elements.add(lineEl);
            lastNoteId = lineId;
            lineY += 48;
        }
        if (!microLines.isEmpty()) {
            TeachingBoardElementDto circle = studioEl("pen_circle", "", 556, 108, 210, 42, "red", cue2, "circle", List.of(), List.of());
            circle.setTargetId("note_anchor");
            circle.setTargetToken(extractSalientToken(microLines.get(0)));
            elements.add(circle);
        }

        if (planStep.codeSnippet != null && !planStep.codeSnippet.isBlank()) {
            elements.add(studioEl("code_spotlight", planStep.codeSnippet,
                    56, 386, 980, 140, "violet", cue3, "spotlight",
                    List.of(),
                    planStep.activeIndices != null && !planStep.activeIndices.isEmpty() ? planStep.activeIndices : List.of(0)));
        } else if (!lastNoteId.isBlank() && microLines.size() >= 2) {
            String lastCue = cues.isEmpty() ? "" : cues.get(cues.size() - 1);
            TeachingBoardElementDto mark = studioEl("pen_underline", "", 556, lineY - 12, 260, 12, "amber", lastCue, "underline", List.of(), List.of());
            mark.setTargetId(lastNoteId);
            mark.setTargetToken(extractSalientToken(microLines.get(microLines.size() - 1)));
            elements.add(mark);
        }
        return elements;
    }

    private static List<String> buildMicroBoardLines(PedagogyStepPlan planStep, String concreteExample) {
        List<String> lines = new ArrayList<>();
        if (planStep.boardLines != null) {
            for (String raw : planStep.boardLines) {
                if (raw == null || raw.isBlank()) continue;
                lines.add(abbreviate(raw.trim(), 64));
                if (lines.size() >= 6) return lines;
            }
            if (!lines.isEmpty()) return lines;
        }
        List<String> candidates = List.of(
                nonBlankOr(planStep.handwrittenNote, ""),
                nonBlankOr(planStep.pdfExcerpt, ""),
                nonBlankOr(planStep.takeaway, ""),
                nonBlankOr(concreteExample, "")
        );
        for (String src : candidates) {
            if (src.isBlank()) continue;
            for (String clause : src.split("\\s*(?:\\n|;|\\|\\||—|\\.\\s+)\\s*")) {
                String clean = clause.trim();
                if (clean.isEmpty()) continue;
                lines.add(abbreviate(clean, 46));
                if (lines.size() >= 4) return lines;
            }
        }
        return lines;
    }

    void normalizeLesson(TeachingBoardLessonDto lesson, String title, String topic, int targetMinutes, String mode) {
        lesson.setTitle(nonBlankOr(lesson.getTitle(), title));
        lesson.setTopic(nonBlankOr(lesson.getTopic(), topic));
        lesson.setSummary(nonBlankOr(lesson.getSummary(), "Intuition-first studio walkthrough of " + lesson.getTitle()));
        lesson.setEstimatedMinutes(Math.max(2, Math.min(12, lesson.getEstimatedMinutes() > 0 ? lesson.getEstimatedMinutes() : targetMinutes)));
        lesson.setSourceMode(mode);
        lesson.setPedagogyMode(nonBlankOr(lesson.getPedagogyMode(), "INTUITION_STUDIO"));

        List<TeachingBoardStepDto> cleaned = new ArrayList<>();
        int num = 1;
        for (TeachingBoardStepDto step : lesson.getSteps()) {
            if (step == null || step.getNarration() == null || step.getNarration().isBlank()) {
                continue;
            }
            step.setStepNumber(num++);
            step.setHeading(nonBlankOr(step.getHeading(), step.getStepNumber() + ". Key Intuition"));
            step.setNarration(sanitizeSpokenNarration(step.getNarration()));
            int words = step.getNarration().trim().split("\\s+").length;
            int computedDuration = Math.max(18, Math.round(words / 2.25f));
            step.setDurationSec(step.getDurationSec() > 0 ? Math.max(15, Math.min(150, step.getDurationSec())) : computedDuration);
            step.setCueWords(filterCueWordsInNarration(step.getCueWords(), step.getNarration()));
            if ((step.getTakeaway() == null || step.getTakeaway().isBlank()) && lesson.getSummary() != null) {
                step.setTakeaway(abbreviate(lesson.getSummary(), 96));
            }
            if (step.getTakeaway() != null) {
                step.setTakeaway(toInkSafeAscii(sanitizeVectorSceneText(step.getTakeaway())));
            }
            normalizeElements(step, (lesson.getTitle() + " " + lesson.getTopic()).toLowerCase(Locale.ROOT));
            if (step.isKeepPrevious() && hasLeftHalfElement(step)) {
                step.setKeepPrevious(false);
            }
            cleaned.add(step);
        }
        lesson.setSteps(cleaned);
    }

    private void normalizeElements(TeachingBoardStepDto step, String lessonContextLower) {
        if (step.getElements() == null) {
            step.setElements(new ArrayList<>());
        }
        Set<String> declaredIds = new java.util.HashSet<>();
        for (TeachingBoardElementDto raw : step.getElements()) {
            if (raw != null && raw.getId() != null && !raw.getId().isBlank()) {
                declaredIds.add(raw.getId().trim());
            }
        }

        List<TeachingBoardElementDto> valid = new ArrayList<>();
        List<double[]> occupiedBoxes = new ArrayList<>();
        double fallbackY = 92;
        String lowerNarration = step.getNarration().toLowerCase(Locale.ROOT);

        for (TeachingBoardElementDto rawEl : step.getElements()) {
            if (rawEl == null) continue;
            TeachingBoardElementDto el = sanitizeSingleElement(rawEl, lessonContextLower, lowerNarration, declaredIds);
            String t = el.getType();
            String z = el.getZone();

            double defaultX = "right_notes".equals(z) ? 554 : 48;
            el.setX(clamp(el.getX() > 0 ? el.getX() : defaultX, 36, 980));
            double defaultY = "bottom_code".equals(z) ? 386 : fallbackY;
            el.setY(clamp(el.getY() > 0 ? el.getY() : defaultY, 22, 465));

            if ("heading".equals(t)) {
                el.setX(clamp(el.getX(), 36, 300));
                el.setY(clamp(el.getY(), 20, 44));
            } else if ("arrow".equals(t) || "pointer_move".equals(t)) {
                el.setX2(clamp(el.getX2() > 0 ? el.getX2() : el.getX() + 100, 60, 1060));
                el.setY2(clamp(el.getY2() > 0 ? el.getY2() : el.getY(), 24, 480));
            } else if (OVERLAY_TYPES.contains(t)) {
                el.setWidth(clamp(el.getWidth() > 0 ? el.getWidth() : ("pen_underline".equals(t) ? 220 : 120), 28, 600));
                el.setHeight("pen_underline".equals(t) ? 14 : clamp(el.getHeight() > 0 ? el.getHeight() : 72, 32, 260));
            } else if ("handwrite".equals(t)) {
                double w = clamp(el.getWidth() > 0 ? el.getWidth() : 420, 140, 880);
                double h = clamp(el.getHeight() > 0 ? el.getHeight() : 40, 34, 120);
                if (el.getX() + w > 1072) {
                    w = Math.max(140, 1072 - el.getX());
                }
                double y = resolveVerticalOverlap(el.getX(), el.getY(), w, h, occupiedBoxes, 10);
                el.setY(y);
                el.setWidth(w);
                el.setHeight(h);
                occupiedBoxes.add(new double[]{el.getX(), y, w, h});
            } else if (!"bullet".equals(t)) {
                boolean isDiagram = "plot".equals(t) || "network_graph".equals(t) || "table".equals(t)
                        || "tree_graph".equals(t) || "balance_scale".equals(t) || "timeline_bars".equals(t)
                        || "vector_scene".equals(t) || "grid_matrix".equals(t)
                        || "diagram".equals(t) || "math_plot".equals(t);
                double defaultW = isDiagram ? 450 : "flow".equals(t) ? 460 : 380;
                double defaultH = isDiagram ? 245 : "flow".equals(t) ? 160 : 140;
                double maxH = isDiagram ? 320 : 210;
                double w = clamp(el.getWidth() > 0 ? el.getWidth() : defaultW, 180, 1020);
                double h = clamp(el.getHeight() > 0 ? el.getHeight() : defaultH, 56, maxH);
                if (el.getX() + w > 1072) {
                    w = Math.max(180, 1072 - el.getX());
                }
                double y = resolveVerticalOverlap(el.getX(), el.getY(), w, h, occupiedBoxes, 18);
                el.setY(y);
                el.setWidth(w);
                el.setHeight(h);
                occupiedBoxes.add(new double[]{el.getX(), y, w, h});
            }

            fallbackY = Math.min(440, fallbackY + 62);
            valid.add(el);
        }

        if (valid.isEmpty()) {
            valid.add(studioEl("heading", step.getHeading(), 48, 28, 0, 0, "amber", "", "reveal", List.of(), List.of()));
            valid.add(studioEl("handwrite", abbreviate(step.getNarration(), 46), 48, 120, 440, 42, "blue", "", "write", List.of(), List.of()));
        } else {
            rescueEmptyFlowAndTableItems(valid, step);
        }
        step.setElements(valid);
    }

    private static List<String> deriveTableRowsFromNotes(List<String> noteLines, String fallbackTopic) {
        List<String> rows = new ArrayList<>();
        rows.add("Factor | Role");
        if (noteLines != null) {
            for (String raw : noteLines) {
                if (raw == null || raw.isBlank()) continue;
                String clean = toInkSafeAscii(raw).trim();
                String[] pair = clean.split("\\s*(?::|->|=)\\s*", 2);
                if (pair.length == 2 && !pair[0].isBlank() && !pair[1].isBlank()) {
                    rows.add(abbreviate(pair[0], 18) + " | " + abbreviate(pair[1], 22));
                } else {
                    rows.add(abbreviate(clean, 18) + " | Key factor");
                }
                if (rows.size() >= 4) break;
            }
        }
        if (rows.size() < 2) {
            rows.add(abbreviate(nonBlankOr(fallbackTopic, "Core Trait"), 18) + " | Observed");
        }
        return rows;
    }

    private static void rescueEmptyFlowAndTableItems(List<TeachingBoardElementDto> valid, TeachingBoardStepDto step) {
        List<String> noteLines = new ArrayList<>();
        for (TeachingBoardElementDto other : valid) {
            if ("handwrite".equals(other.getType()) || "callout".equals(other.getType())) {
                String txt = other.getText() == null ? "" : other.getText().replaceFirst("^\\d+[.)]\\s*", "").trim();
                if (!txt.isEmpty()) noteLines.add(txt);
            }
        }
        for (TeachingBoardElementDto el : valid) {
            String t = el.getType();
            if ("table".equals(t) && (el.getItems() == null || el.getItems().size() < 2)) {
                el.setItems(deriveTableRowsFromNotes(noteLines, step.getHeading()));
                continue;
            }
            if (!"flow".equals(t)) continue;
            if (el.getItems() != null && el.getItems().size() >= 2) continue;
            List<String> derived = new ArrayList<>();
            for (String txt : noteLines) {
                derived.add(abbreviate(txt, 22));
                if (derived.size() >= 3) break;
            }
            if (derived.size() < 2 && step.getCueWords() != null) {
                for (String cue : step.getCueWords()) {
                    if (cue != null && !cue.isBlank()) {
                        derived.add(abbreviate(toInkSafeAscii(cue), 20));
                        if (derived.size() >= 3) break;
                    }
                }
            }
            if (derived.size() >= 2) {
                el.setItems(derived);
            } else {
                el.setItems(splitFlowFallback(nonBlankOr(step.getHeading(), step.getNarration())));
            }
        }
    }

    /** Shared per-element sanitizer reused across batch lessons and real-time streaming Q&A beats. */
    private TeachingBoardElementDto sanitizeSingleElement(
            TeachingBoardElementDto el, String lessonContextLower, String narrationLower, Set<String> declaredIds) {
        String t = el.getType() == null ? "bullet" : el.getType().trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_TYPES.contains(t)) {
            t = "bullet";
        }
        el.setType(t);
        sanitizeDomainVisualType(el, lessonContextLower);
        t = el.getType();
        splitCollapsedArrayItems(el);
        if (!"code_spotlight".equals(t) && !"code".equals(t)) {
            if (el.getText() != null) {
                el.setText(toInkSafeAscii(sanitizeVectorSceneText(el.getText())));
            }
            if (el.getItems() != null && !el.getItems().isEmpty()) {
                List<String> safeItems = new ArrayList<>(el.getItems().size());
                for (String item : el.getItems()) {
                    safeItems.add(item != null ? toInkSafeAscii(item) : "");
                }
                el.setItems(safeItems);
            }
        }

        String c = el.getColor() == null ? "slate" : el.getColor().trim().toLowerCase(Locale.ROOT);
        el.setColor(ALLOWED_COLORS.contains(c) ? c : "blue");

        String g = el.getGesture() == null ? "" : el.getGesture().trim().toLowerCase(Locale.ROOT);
        el.setGesture(ALLOWED_GESTURES.contains(g) ? g : defaultGestureForType(t));

        if (el.getId() != null) {
            el.setId(el.getId().trim());
        }
        el.setTargetId(sanitizeRefId(el.getTargetId(), el.getId(), declaredIds));
        el.setFromId(sanitizeRefId(el.getFromId(), el.getId(), declaredIds));
        if (el.getTargetId().isEmpty()) {
            el.setTargetToken("");
        } else if (el.getTargetToken() != null) {
            String tok = toInkSafeAscii(el.getTargetToken()).trim();
            el.setTargetToken(tok.isEmpty() ? "" : abbreviate(tok, 32));
        }

        String z = el.getZone() == null ? "" : el.getZone().trim().toLowerCase(Locale.ROOT);
        el.setZone(ALLOWED_ZONES.contains(z) ? z : inferZoneForElement(el, t));

        String act = el.getAction() == null ? "" : el.getAction().trim().toLowerCase(Locale.ROOT);
        el.setAction(ALLOWED_ACTIONS.contains(act) ? act : inferActionForType(t));

        if ("plot".equals(t)) {
            String cv = el.getCurve() == null ? "relu" : el.getCurve().trim().toLowerCase(Locale.ROOT);
            el.setCurve(ALLOWED_CURVES.contains(cv) ? cv : "linear");
            el.setXLabel(nonBlankOr(el.getXLabel(), "Input x"));
            el.setYLabel(nonBlankOr(el.getYLabel(), "Output y"));
        } else if ("math_plot".equals(t)) {
            String expr = toInkSafeAscii(nonBlankOr(el.getCurve(), "x"));
            el.setCurve(abbreviate(expr, 160));
            el.setXLabel(nonBlankOr(el.getXLabel(), "x"));
            el.setYLabel(nonBlankOr(el.getYLabel(), "y"));
        } else if ("vector_scene".equals(t)) {
            el.setVectorOps(sanitizeVectorOps(el.getVectorOps(), el.getColor()));
        } else if ("diagram".equals(t) && el.getItems() != null) {
            // Auto-hydrate diagram nodes with crisp Lucide/Tabler SVG icons from Iconify (zero hardcoded if/else).
            // Contract with frontend (whiteboardDiagramLayout.ts -> drawNodeSvgIcon):
            // - Icons are normalized to a 28x28 box and stored in el.vectorOps.
            // - Each stroke's `text` field is tagged with the node's `id` so the frontend can group strokes per node.
            // - If no icon is found for a label, the frontend automatically falls back to the node's basic shape (box/circle/etc.).
            Set<String> shapes = Set.of("box", "circle", "cylinder", "cloud", "diamond", "actor", "stack", "queue", "group", "state");
            List<String> fixed = new ArrayList<>();
            List<VectorOpDto> nodeIcons = new ArrayList<>();

            for (String item : el.getItems()) {
                String[] p = item.split("\\|", -1);
                String id = p.length >= 1 ? p[0].trim() : "";
                String label = p.length >= 2 ? p[1].trim() : id;

                if (p.length >= 2 && shapes.contains(p[1].trim().toLowerCase(Locale.ROOT))) {
                    String shape = p[1].trim().toLowerCase(Locale.ROOT);
                    label = (p.length >= 3 && !p[2].isBlank()) ? p[2].trim() : id;
                    fixed.add(id + "|" + label + "|" + shape + "||normal");
                } else {
                    fixed.add(item);
                }

                // Auto-fetch crisp Lucide/Tabler SVG icon for each diagram node label (zero if/else)
                if (svgStrokeLibraryService != null && !label.isBlank() && nodeIcons.size() < MAX_VECTOR_OPS) {
                    List<VectorOpDto> iconOps = svgStrokeLibraryService.resolveSubjectOps(label, 0, 0, 28, 28, el.getColor(), 0);
                    int take = Math.min(iconOps.size(), 8);
                    for (int k = 0; k < take && nodeIcons.size() < MAX_VECTOR_OPS; k++) {
                        VectorOpDto op = sanitizeScalarVectorOp(iconOps.get(k), el.getColor());
                        if (op != null) {
                            op.setText(id); // tag icon stroke with nodeId so frontend knows which node it belongs to
                            nodeIcons.add(op);
                        }
                    }
                }
            }
            el.setItems(fixed);
            if (!nodeIcons.isEmpty()) {
                el.setVectorOps(nodeIcons);
            }
        }
        else if ("sketch".equals(t)) {
            String ic = el.getIcon() == null ? "" : el.getIcon().trim().toLowerCase(Locale.ROOT);
            el.setIcon(ALLOWED_SKETCH_ICONS.contains(ic) ? ic : inferSketchIcon(el.getText() + " " + lessonContextLower));
        }

        if (el.getTriggerWord() != null && !el.getTriggerWord().isBlank() && narrationLower != null) {
            String cleanTrigger = el.getTriggerWord().trim();
            el.setTriggerWord(narrationLower.contains(cleanTrigger.toLowerCase(Locale.ROOT)) ? cleanTrigger : "");
        } else {
            el.setTriggerWord("");
        }
        return el;
    }

    private static double resolveVerticalOverlap(double x, double y, double w, double h, List<double[]> occupied, double gapY) {
        double candidateY = y;
        for (int attempt = 0; attempt < 4; attempt++) {
            boolean collides = false;
            for (double[] box : occupied) {
                boolean xOverlap = x < box[0] + box[2] - 8 && x + w > box[0] + 8;
                boolean yOverlap = candidateY < box[1] + box[3] - 4 && candidateY + h > box[1] + 4;
                if (xOverlap && yOverlap) {
                    candidateY = Math.min(490 - h, box[1] + box[3] + gapY);
                    collides = true;
                    break;
                }
            }
            if (!collides) break;
        }
        return clamp(candidateY, 72, Math.max(72, 500 - h));
    }

    TeachingBoardLessonDto buildDeterministicFallbackLesson(String title, String topic, int targetMinutes, String content) {
        List<String> snippets = extractReadableChunks(content);
        String c1 = !snippets.isEmpty() ? snippets.get(0) : "Define clear state boundaries and invariants before coding";
        String c2 = snippets.size() > 1 ? snippets.get(1) : "Separate redundant scans from structured state transitions";
        String c3 = snippets.size() > 2 ? snippets.get(2) : "Check empty, duplicate, and worst-case boundary paths";
        String c4 = snippets.size() > 3 ? snippets.get(3) : "Trace concrete index moves step-by-step on a small sample";
        String c5 = snippets.size() > 4 ? snippets.get(4) : "Verify time and memory bounds match the tightest constraint";

        List<String> traceCells = extractSampleArrayTokens(content);
        boolean hasSampleArray = !traceCells.isEmpty();
        String exampleLabel = hasSampleArray
                ? "Example trace [" + String.join(", ", traceCells) + "]"
                : abbreviate(title, 44);
        String lowerContent = (title + " " + topic + " " + content).toLowerCase(Locale.ROOT);
        boolean isMathOrMl = lowerContent.contains("neural") || lowerContent.contains("regression")
                || lowerContent.contains("relu") || lowerContent.contains("gradient")
                || lowerContent.contains("sigmoid");
        boolean isCodingOrAlgo = hasSampleArray
                || lowerContent.contains("algorithm") || lowerContent.contains("leetcode")
                || lowerContent.contains("time complexity") || lowerContent.contains("big o")
                || lowerContent.contains("dynamic programming") || lowerContent.contains("knapsack")
                || lowerContent.contains("array") || lowerContent.contains("binary search");
        if (!isMathOrMl && !isCodingOrAlgo) {
            return buildUniversalConceptFallbackLesson(title, topic, targetMinutes, snippets, lowerContent);
        }

        TeachingBoardElementDto s1Visual;
        if (isMathOrMl) {
            s1Visual = studioEl("plot", "Model Response", 56, 100, 440, 260, "blue", "problem", "sketch", List.of(), List.of());
            s1Visual.setId("s1_main");
            s1Visual.setXLabel("Input x");
            s1Visual.setYLabel("Output y");
            s1Visual.setCurve(lowerContent.contains("sigmoid") ? "sigmoid" : "relu");
        } else if (hasSampleArray) {
            s1Visual = studioEl("worked_array", exampleLabel, 56, 100, 460, 150, "blue", "problem", "trace", traceCells, List.of(0, 1));
            s1Visual.setId("s1_main");
        } else {
            s1Visual = studioEl("table", abbreviate(title, 34), 56, 102, 460, 220, "blue", "problem", "sketch",
                    List.of("Concept | Focus", "Subject | " + abbreviate(topic, 26), "Key Rule | " + abbreviate(c1, 26)),
                    List.of(1));
            s1Visual.setId("s1_main");
        }

        TeachingBoardElementDto s1Note = studioEl("handwrite", abbreviate(c1, 46),
                548, 118, 440, 40, "slate", "core", "write", List.of(), List.of());
        s1Note.setId("s1_note");
        TeachingBoardElementDto s1Warn = studioEl("handwrite", "naive scan -> bottleneck",
                548, 170, 440, 40, "red", "bottleneck", "write", List.of(), List.of());
        s1Warn.setId("s1_warn");
        TeachingBoardElementDto s1Strike = studioEl("strike_out", "", 548, 170, 220, 42, "red", "naive", "strike", List.of(), List.of());
        s1Strike.setTargetId("s1_warn");
        s1Strike.setTargetToken("naive");
        TeachingBoardElementDto s1Circle = studioEl("pen_circle", "", 548, 170, 220, 42, "red", "bottleneck", "circle", List.of(), List.of());
        s1Circle.setTargetId("s1_warn");
        s1Circle.setTargetToken("bottleneck");

        TeachingBoardStepDto s1 = new TeachingBoardStepDto(
                1,
                "1. Wait — Why Slow Down Here? (" + abbreviate(topic, 26) + ")",
                "Okay, pause right here with me and look at " + title + ". " + c1 + ". Before jumping into code — ask yourself: why does a naive scan hit a bottleneck right on the problem core?",
                38,
                List.of(
                        studioEl("heading", abbreviate(title, 42) + ": Core Framing", 48, 26, 0, 0, "slate", "", "reveal", List.of(), List.of()),
                        s1Visual,
                        s1Note,
                        s1Warn,
                        s1Strike,
                        s1Circle
                )
        );
        s1.setTakeaway(abbreviate(c1, 90));
        s1.setWorkedExample(exampleLabel);
        s1.setCueWords(List.of("problem", "core", "bottleneck"));

        TeachingBoardElementDto s2Visual = hasSampleArray
                ? studioEl("worked_array", "State Trace", 56, 104, 420, 148, "blue", "transition", "trace", traceCells, List.of(1))
                : studioEl("flow", "Core Transition", 56, 108, 455, 170, "blue", "transition", "sketch",
                        List.of(abbreviate(topic, 18), abbreviate(c2, 20), "Optimal State"), List.of(1));
        s2Visual.setId("s2_left");

        TeachingBoardElementDto s2Right = isMathOrMl
                ? studioEl("network_graph", "Stacked Neurons", 530, 100, 480, 250, "blue", "remember", "sketch", List.of(), List.of(0, 1))
                : studioEl("handwrite", abbreviate(c2, 46), 548, 118, 450, 40, "blue", "remember", "write", List.of(), List.of());
        if (isMathOrMl) {
            s2Right.setLayers(List.of("x1,x2,x3", "h1,h2", "y"));
        }
        s2Right.setId("s2_right");
        TeachingBoardElementDto s2Invariant = isMathOrMl
                ? null
                : studioEl("handwrite", "reuse state -> skip repeat", 548, 170, 440, 40, "green", "invariant", "write", List.of(), List.of());
        if (s2Invariant != null) s2Invariant.setId("s2_inv");
        TeachingBoardElementDto s2Underline = studioEl("pen_underline", "", 548, 198, 280, 12, "amber", "invariant", "underline", List.of(), List.of());
        s2Underline.setTargetId(s2Invariant != null ? "s2_inv" : "s2_right");
        if (s2Invariant != null) s2Underline.setTargetToken("repeat");

        List<TeachingBoardElementDto> s2Elements = new ArrayList<>(List.of(
                studioEl("heading", "Core State Transition", 48, 26, 0, 0, "blue", "", "reveal", List.of(), List.of()),
                s2Visual,
                s2Right
        ));
        if (s2Invariant != null) s2Elements.add(s2Invariant);
        s2Elements.add(s2Underline);

        TeachingBoardStepDto s2 = new TeachingBoardStepDto(
                2,
                "2. Here's What Actually Clicks",
                "Now watch how cleanly " + topic + " handles that transition. " + c2 + ". Notice why we remember this invariant instead of redoing work we already did?",
                42,
                s2Elements
        );
        s2.setTakeaway(abbreviate(c2, 90));
        s2.setWorkedExample(exampleLabel);
        s2.setCueWords(List.of("transition", "remember", "invariant"));

        TeachingBoardStepDto s3 = new TeachingBoardStepDto(
                3,
                "3. Code Spotlight & Edge Guardrails",
                "Here is how clean that idea looks in code. Notice the middle lines do the invariant check before mutating state. Always verify empty inputs and boundary limits before shipping.",
                40,
                List.of(
                        studioEl("heading", "Clean Execution & Boundary Checks", 48, 28, 0, 0, "violet", "", "reveal", List.of(), List.of()),
                        studioEl("code_spotlight",
                                "// Verify base constraints before applying transition\n"
                                        + "if (!isValidBoundary(state)) return baseResult;\n"
                                        + "state = applyCoreTransition(state, input);\n"
                                        + "verifyInvariant(state);",
                                48, 96, 1012, 196, "violet", "invariant", "spotlight", List.of(), List.of(2)),
                        studioEl("pen_circle", "", 84, 154, 420, 44, "amber", "middle", "circle", List.of(), List.of()),
                        studioEl("highlight", "Edge Watch-Out: " + abbreviate(c3, 76),
                                48, 326, 1012, 86, "red", "empty", "reveal", List.of(), List.of())
                )
        );
        s3.setTakeaway("Check the invariant first, update state second — one pass, clean bounds.");
        s3.setWorkedExample(exampleLabel);
        s3.setCueWords(List.of("middle", "invariant", "empty"));

        TeachingBoardElementDto s4Sketch = studioEl("sketch", "Invariant Lock",
                56, 108, 220, 155, "green", "bottleneck", "sketch", List.of(), List.of());
        s4Sketch.setIcon("lock");
        s4Sketch.setId("s4_lock");
        TeachingBoardStepDto s4 = new TeachingBoardStepDto(
                4,
                "4. Mental Model Recap & Next Lab",
                "Take five seconds to lock in the big picture for " + title + ". Remember the failure bottleneck, the constant lookup rule, and the guard check order — then jump straight into the coding sandbox.",
                36,
                List.of(
                        studioEl("heading", "3-Point Mastery Recap", 48, 28, 0, 0, "green", "", "reveal", List.of(), List.of()),
                        s4Sketch,
                        studioEl("box", "Carry-Away Checklist", 310, 100, 740, 236, "green", "picture", "reveal",
                                List.of(
                                        "1. Spot the repeated work on a tiny concrete input",
                                        "2. Trace " + abbreviate(topic, 34) + " step transitions by hand",
                                        "3. Guard empty, duplicate, and boundary cases before updating"
                                ), List.of()),
                        studioEl("pen_underline", "", 330, 316, 460, 12, "green", "sandbox", "underline", List.of(), List.of())
                )
        );
        s4.setTakeaway("If you can trace " + exampleLabel + " by hand in 15 seconds, the code writes itself.");
        s4.setWorkedExample(exampleLabel);
        s4.setCueWords(List.of("picture", "bottleneck", "sandbox"));

        TeachingBoardStepDto s5 = new TeachingBoardStepDto(
                4,
                "4. Step-by-Step Toy Walkthrough",
                "Now let's hand-trace " + exampleLabel + " carefully. " + c4 + ". Watch each state move rather than skipping straight to the answer.",
                38,
                List.of(
                        studioEl("heading", "Live Hand Trace on Sample Input", 48, 28, 0, 0, "blue", "", "reveal", List.of(), List.of()),
                        studioEl("flow", "Trace Progress", 56, 108, 460, 170, "blue", "hand-trace", "sketch",
                                List.of("Init State", "Compare Step", "Update Answer"), List.of(1)),
                        studioEl("handwrite", abbreviate(c4, 44), 556, 118, 440, 40, "slate", "carefully", "write", List.of(), List.of()),
                        studioEl("handwrite", "skip duplicate/stale work!", 556, 172, 440, 40, "green", "answer", "write", List.of(), List.of())
                )
        );
        s5.setTakeaway(abbreviate(c4, 90));
        s5.setWorkedExample(exampleLabel);
        s5.setCueWords(List.of("hand-trace", "carefully", "answer"));

        TeachingBoardStepDto s6 = new TeachingBoardStepDto(
                5,
                "5. Complexity Proof & Final Check",
                "Finally, lock in the runtime and memory cost for " + title + ". " + c5 + ". Keep the invariant clean and test boundary inputs right after coding.",
                36,
                List.of(
                        studioEl("heading", "Complexity & Proof Check", 48, 28, 0, 0, "green", "", "reveal", List.of(), List.of()),
                        studioEl("table", "Cost Breakdown", 56, 102, 460, 210, "green", "runtime", "sketch",
                                List.of("Approach | Cost", "Naive Scan | O(N^2)", "Invariant Pass | Optimal"), List.of(2)),
                        studioEl("handwrite", abbreviate(c5, 44), 556, 122, 440, 40, "green", "invariant", "write", List.of(), List.of())
                )
        );
        s6.setTakeaway(abbreviate(c5, 90));
        s6.setWorkedExample(exampleLabel);
        s6.setCueWords(List.of("runtime", "invariant", "boundary"));

        s3.setStepNumber(3);
        s4.setStepNumber(6);
        s4.setHeading("6. Mental Model Recap & Next Lab");

        TeachingBoardLessonDto lesson = new TeachingBoardLessonDto(
                title,
                topic,
                "Intuition-first studio walkthrough of " + title,
                targetMinutes,
                "FALLBACK",
                List.of(s1, s2, s3, s5, s6, s4)
        );
        lesson.setConcreteExample(exampleLabel);
        lesson.setPedagogyMode("INTUITION_STUDIO");
        return lesson;
    }

    private TeachingBoardLessonDto buildUniversalConceptFallbackLesson(
            String title, String topic, int targetMinutes, List<String> snippets, String lowerContent) {
        String c1 = !snippets.isEmpty() ? snippets.get(0) : "Define the core question and observed contrast clearly";
        String c2 = snippets.size() > 1 ? snippets.get(1) : "Examine the underlying mechanism driving this behavior";
        String c3 = snippets.size() > 2 ? snippets.get(2) : "Compare key competing factors and constraints side by side";
        String c4 = snippets.size() > 3 ? snippets.get(3) : "Connect environment, structure, and final outcome cleanly";

        List<String> terms = extractConceptTerms(title + " " + topic + " " + c1 + " " + c2, 4);
        String n1 = !terms.isEmpty() ? capitalizeTerm(terms.get(0)) : "Context";
        String n2 = terms.size() > 1 ? capitalizeTerm(terms.get(1)) : "Factor A";
        String n3 = terms.size() > 2 ? capitalizeTerm(terms.get(2)) : "Mechanism";
        String n4 = terms.size() > 3 ? capitalizeTerm(terms.get(3)) : "Outcome";
        boolean isSystemTopic = lowerContent.contains("server") || lowerContent.contains("cloud")
                || lowerContent.contains("network") || lowerContent.contains("database")
                || lowerContent.contains("security") || lowerContent.contains("attack surface");
        String s1 = isSystemTopic ? "actor" : "circle";
        String s2 = isSystemTopic ? "cloud" : "box";
        String s4 = isSystemTopic ? "cylinder" : "diamond";

        TeachingBoardElementDto dgm = studioEl("diagram", abbreviate(title, 36),
                56, 102, 460, 245, "blue", "map", "sketch",
                List.of("k1|" + n1 + "|" + s1 + "||normal", "k2|" + n2 + "|" + s2 + "||active",
                        "k3|" + n3 + "|box||active", "k4|" + n4 + "|" + s4 + "||goal"),
                List.of(1));
        dgm.setId("u_s1_dgm");
        dgm.setXLabel("LR");
        dgm.setLayers(List.of("k1->k2|shapes|solid|warn", "k2->k3|drives|solid|active", "k3->k4|explains|solid|goal"));

        String firstNote = abbreviate(c1, 40);
        String secondNote = abbreviate(topic, 40);
        if (secondNote.equalsIgnoreCase(firstNote) || secondNote.startsWith(firstNote.substring(0, Math.min(18, firstNote.length())))) {
            secondNote = abbreviate(c2, 40);
        }

        TeachingBoardStepDto s1Step = new TeachingBoardStepDto(
                1,
                "1. Big Picture: " + abbreviate(title, 34),
                "Let's map out the core intuition for " + title + ". " + c1 + ". Follow how each piece links together from context to conclusion.",
                32,
                List.of(
                        studioEl("heading", abbreviate(title, 42), 48, 26, 0, 0, "slate", "", "reveal", List.of(), List.of()),
                        dgm,
                        studioEl("handwrite", firstNote, 556, 112, 440, 40, "blue", "map", "write", List.of(), List.of()),
                        studioEl("handwrite", secondNote, 556, 164, 440, 40, "green", "links", "write", List.of(), List.of())
                )
        );
        s1Step.setTakeaway(abbreviate(c1, 88));
        s1Step.setCueWords(List.of("map", "links"));

        TeachingBoardStepDto s2Step = new TeachingBoardStepDto(
                2,
                "2. Core Mechanism & Cause",
                "Now trace how the main drivers interact step by step. " + c2 + ". Notice what changes as we move across these stages.",
                32,
                List.of(
                        studioEl("heading", "Core Mechanism", 48, 26, 0, 0, "blue", "", "reveal", List.of(), List.of()),
                        studioEl("flow", "Key Drivers", 56, 106, 460, 175, "blue", "trace", "sketch",
                                List.of("1. " + abbreviate(n1, 14), "2. " + abbreviate(n2, 14), "3. " + abbreviate(n4, 14)), List.of(1)),
                        studioEl("handwrite", abbreviate(c2, 40), 556, 112, 440, 40, "slate", "trace", "write", List.of(), List.of()),
                        studioEl("handwrite", abbreviate(c4, 40), 556, 164, 440, 40, "amber", "stages", "write", List.of(), List.of())
                )
        );
        s2Step.setTakeaway(abbreviate(c2, 88));
        s2Step.setCueWords(List.of("trace", "stages"));

        TeachingBoardStepDto s3Step = new TeachingBoardStepDto(
                3,
                "3. Key Contrasts & Evidence",
                "Pause and compare the core contrast side by side. " + c3 + ". Looking at the contrast makes the pattern unmistakable.",
                32,
                List.of(
                        studioEl("heading", "Side-by-Side Comparison", 48, 26, 0, 0, "green", "", "reveal", List.of(), List.of()),
                        studioEl("table", "Key Comparison", 56, 102, 460, 210, "green", "compare", "sketch",
                                List.of("Dimension | Observation", abbreviate(n1, 14) + " | " + abbreviate(c1, 20), abbreviate(n3, 14) + " | " + abbreviate(c3, 20)), List.of(2)),
                        studioEl("handwrite", abbreviate(c3, 40), 556, 118, 440, 40, "green", "compare", "write", List.of(), List.of())
                )
        );
        s3Step.setTakeaway(abbreviate(c3, 88));
        s3Step.setCueWords(List.of("compare", "contrast"));

        TeachingBoardStepDto s4Step = new TeachingBoardStepDto(
                4,
                "4. Core Takeaways",
                "Bring all the pieces together cleanly for " + title + ". " + c4 + ".",
                30,
                List.of(
                        studioEl("heading", "Key Takeaways Recap", 48, 26, 0, 0, "violet", "", "reveal", List.of(), List.of()),
                        studioEl("box", "Core Principles", 56, 102, 940, 230, "violet", "together", "reveal",
                                List.of(abbreviate(c1, 72), abbreviate(c2, 72), abbreviate(c4, 72)), List.of())
                )
        );
        s4Step.setTakeaway(abbreviate(c4, 88));
        s4Step.setCueWords(List.of("together"));

        TeachingBoardLessonDto lesson = new TeachingBoardLessonDto(
                title,
                topic,
                "Visual studio walkthrough of " + title,
                targetMinutes,
                "FALLBACK",
                List.of(s1Step, s2Step, s3Step, s4Step)
        );
        lesson.setConcreteExample(abbreviate(topic, 44));
        lesson.setPedagogyMode("INTUITION_STUDIO");
        return lesson;
    }

    private static List<String> extractConceptTerms(String raw, int limit) {
        if (raw == null || raw.isBlank() || limit <= 0) return List.of();
        List<String> out = new ArrayList<>(limit);
        java.util.Set<String> seenStems = new java.util.HashSet<>();
        for (String tok : raw.toLowerCase(Locale.ROOT).split("[^a-z]+")) {
            if (tok.length() < 4 || CONCEPT_STOP_WORDS.contains(tok)) continue;
            String stem = (tok.endsWith("s") && tok.length() > 4) ? tok.substring(0, tok.length() - 1) : tok;
            if (!seenStems.add(stem)) continue;
            out.add(tok);
            if (out.size() >= limit) break;
        }
        return out;
    }

    private static String capitalizeTerm(String word) {
        if (word == null || word.isEmpty()) return "";
        return Character.toUpperCase(word.charAt(0)) + (word.length() > 1 ? word.substring(1) : "");
    }

    private static String buildCompactContentExcerpt(String raw, int maxChars) {
        if (raw == null || maxChars <= 0) return "";
        String trimmed = raw.trim();
        if (trimmed.length() <= maxChars) return trimmed;
        if (maxChars < 60) return trimmed.substring(0, maxChars);
        int head = (int) Math.round(maxChars * 0.45);
        int mid = (int) Math.round(maxChars * 0.25);
        int tail = Math.max(0, maxChars - head - mid - 10);
        int midStart = Math.max(head, Math.min(trimmed.length() - mid, (trimmed.length() - mid) / 2));
        int midEnd = Math.min(trimmed.length(), midStart + mid);
        int tailStart = Math.max(midEnd, trimmed.length() - tail);
        StringBuilder sb = new StringBuilder(maxChars);
        sb.append(trimmed, 0, Math.min(head, trimmed.length()));
        if (midEnd > midStart) {
            sb.append("\n...\n").append(trimmed, midStart, midEnd);
        }
        if (tail > 0 && tailStart < trimmed.length()) {
            sb.append("\n...\n").append(trimmed, tailStart, trimmed.length());
        }
        return sb.toString();
    }

    private static List<String> extractSampleArrayTokens(String content) {
        if (content != null) {
            Matcher m = ARRAY_LITERAL.matcher(content);
            if (m.find()) {
                String inside = m.group().replaceAll("[\\[\\]]", "");
                List<String> parsed = new ArrayList<>();
                for (String tok : inside.split(",")) {
                    String t = tok.replaceAll("[\"'\\s]+", "").trim();
                    if (!t.isEmpty()) parsed.add(t);
                    if (parsed.size() >= 5) break;
                }
                if (parsed.size() >= 2) return parsed;
            }
        }
        return List.of();
    }

    private static void cleanPlanNarrations(PedagogyPlan plan) {
        for (PedagogyStepPlan step : plan.steps) {
            if (step == null || step.narration == null) continue;
            step.narration = sanitizeSpokenNarration(step.narration);
            step.cueWords = filterCueWordsInNarration(step.cueWords, step.narration);
        }
    }

    static String sanitizeSpokenNarration(String raw) {
        if (raw == null) return "";
        String cleaned = BRACKET_CUE.matcher(raw).replaceAll(" ");
        cleaned = cleaned.replace("`", "").replace("**", "").replace("##", "").replace("#", "");
        cleaned = ITALIC_ASTERISKS.matcher(cleaned).replaceAll("$1$2");
        return cleaned.replaceAll("\\s+", " ").trim();
    }

    static String toInkSafeAscii(String raw) {
        if (raw == null || raw.isEmpty()) return raw == null ? "" : raw;
        String out = raw;
        for (String[] pair : INK_UNICODE_REPLACEMENTS) {
            if (out.contains(pair[0])) {
                out = out.replace(pair[0], pair[1]);
            }
        }
        return out.replaceAll("Sum\\s{2,}", "Sum ").replaceAll("[^\\x20-\\x7E\\n]", " ").replaceAll(" {2,}", " ").trim();
    }

    private static List<String> filterCueWordsInNarration(List<String> cues, String narration) {
        if (cues == null || cues.isEmpty() || narration == null) {
            return new ArrayList<>();
        }
        String lower = narration.toLowerCase(Locale.ROOT);
        List<String> out = new ArrayList<>();
        for (String w : cues) {
            if (w == null) continue;
            String trimmed = w.trim();
            if (!trimmed.isEmpty() && lower.contains(trimmed.toLowerCase(Locale.ROOT)) && !out.contains(trimmed)) {
                out.add(trimmed);
            }
        }
        return out;
    }

    private static TeachingBoardElementDto studioEl(
            String type, String text, double x, double y, double wOrX2, double hOrY2,
            String color, String triggerWord, String gesture, List<String> items, List<Integer> activeIndices) {
        boolean isArrow = "arrow".equals(type);
        TeachingBoardElementDto el = new TeachingBoardElementDto(
                type, text, x, y,
                isArrow ? 0 : wOrX2, isArrow ? 0 : hOrY2,
                isArrow ? wOrX2 : 0, isArrow ? hOrY2 : 0,
                color, items
        );
        el.setTriggerWord(triggerWord);
        el.setGesture(gesture);
        el.setActiveIndices(activeIndices);
        return el;
    }

    private static String defaultGestureForType(String type) {
        return switch (type) {
            case "pen_circle" -> "circle";
            case "pen_underline" -> "underline";
            case "strike_out" -> "strike";
            case "erase_rect" -> "erase";
            case "pointer_move" -> "move";
            case "code_spotlight" -> "spotlight";
            case "worked_array" -> "trace";
            case "handwrite" -> "write";
            case "plot", "network_graph", "brace", "table", "flow", "sketch",
                 "vector_scene", "grid_matrix", "diagram", "math_plot" -> "sketch";
            default -> "reveal";
        };
    }

    private static String inferSketchIcon(String text) {
        String s = text == null ? "" : text.toLowerCase(Locale.ROOT);
        if (s.contains("trap") || s.contains("fail") || s.contains("warn") || s.contains("edge") || s.contains("overflow")) return "warning";
        if (s.contains("tradeoff") || s.contains("compare") || s.contains("balance") || s.contains("versus") || s.contains("cost")) return "balance";
        if (s.contains("stack") || s.contains("frame") || s.contains("lifo") || s.contains("call")) return "stack";
        if (s.contains("cache") || s.contains("hash") || s.contains("map") || s.contains("lookup")) return "cache";
        if (s.contains("tree") || s.contains("heap") || s.contains("branch") || s.contains("trie")) return "tree";
        if (s.contains("cpu") || s.contains("thread") || s.contains("memory") || s.contains("register")) return "cpu";
        if (s.contains("lock") || s.contains("guard") || s.contains("invariant") || s.contains("bound")) return "lock";
        if (s.contains("pipe") || s.contains("queue") || s.contains("flow") || s.contains("stage")) return "pipeline";
        if (s.contains("point") || s.contains("index") || s.contains("scan") || s.contains("cursor")) return "pointer";
        return "lightbulb";
    }

    private static String inferZoneForElement(TeachingBoardElementDto el, String type) {
        if ("heading".equals(type)) return "header";
        if (OVERLAY_TYPES.contains(type) || (!"arrow".equals(type) && el.getTargetId() != null && !el.getTargetId().isBlank())) {
            return "overlay";
        }
        if ("arrow".equals(type) && (el.getTargetId() != null && !el.getTargetId().isBlank() || el.getFromId() != null && !el.getFromId().isBlank())) {
            return "overlay";
        }
        if ("code_spotlight".equals(type) || "code".equals(type)) return "bottom_code";
        if (el.getX() >= 480 || "handwrite".equals(type) || "callout".equals(type) || "highlight".equals(type)) {
            return "right_notes";
        }
        return "left_visual";
    }

    private List<TeachingBoardElementDto> mergePass1VectorSceneIfDropped(
            List<TeachingBoardElementDto> elements, PedagogyStepPlan planStep) {
        if (planStep.vectorOps == null || planStep.vectorOps.isEmpty()) return elements;
        boolean hasVec = elements.stream().anyMatch(
                e -> e != null && "vector_scene".equalsIgnoreCase(e.getType()) && e.getVectorOps() != null && !e.getVectorOps().isEmpty());
        if (hasVec) return elements;

        List<TeachingBoardElementDto> updated = new ArrayList<>(elements);
        for (TeachingBoardElementDto el : updated) {
            if (el == null) continue;
            String t = el.getType() != null ? el.getType().trim().toLowerCase(Locale.ROOT) : "";
            if ("vector_scene".equals(t) || "diagram".equals(t) || "sketch".equals(t) || "flow".equals(t)) {
                el.setType("vector_scene");
                el.setGesture("sketch");
                el.setVectorOps(new ArrayList<>(planStep.vectorOps));
                return updated;
            }
        }
        TeachingBoardElementDto vec = studioEl("vector_scene",
                nonBlankOr(planStep.workedState, nonBlankOr(planStep.heading, "Scene")),
                56, 102, 460, 245, "blue", "", "sketch", List.of(), List.of());
        vec.setVectorOps(new ArrayList<>(planStep.vectorOps));
        int insertAt = (!updated.isEmpty() && "heading".equalsIgnoreCase(updated.get(0).getType())) ? 1 : 0;
        updated.add(insertAt, vec);
        return updated;
    }

    private TeachingBoardElementDto buildFallbackQaVisual(String question, String title) {
        if (svgStrokeLibraryService != null) {
            List<String> terms = extractConceptTerms(question + " " + title, 4);
            for (String term : terms) {
                List<VectorOpDto> resolved = svgStrokeLibraryService.resolveSubjectOps(term, 140, 40, 120, 120, "blue", 0);
                if (!resolved.isEmpty()) {
                    TeachingBoardElementDto vec = studioEl("vector_scene", abbreviate(question, 42),
                            56, 108, 380, 200, "blue", "", "sketch", List.of(), List.of());
                    List<VectorOpDto> ops = new ArrayList<>(resolved);
                    VectorOpDto lbl = new VectorOpDto();
                    lbl.setOp("text");
                    lbl.setX(120);
                    lbl.setY(180);
                    lbl.setText(capitalizeTerm(term));
                    lbl.setColor("slate");
                    lbl.setPhase(2);
                    ops.add(lbl);
                    vec.setVectorOps(ops);
                    return vec;
                }
            }
        }
        return studioEl("sketch", abbreviate(question, 42), 56, 108, 360, 140, "blue", "", "sketch", List.of(), List.of());
    }

    private List<VectorOpDto> sanitizeVectorOps(List<VectorOpDto> rawOps, String fallbackColor) {
        if (rawOps == null || rawOps.isEmpty()) return new ArrayList<>();
        String defaultColor = ALLOWED_COLORS.contains(fallbackColor) ? fallbackColor : "blue";

        int subjectCount = 0;
        int nonSubjectCount = 0;
        for (VectorOpDto src : rawOps) {
            if (src == null || src.getOp() == null) continue;
            String op = src.getOp().trim().toLowerCase(Locale.ROOT);
            if ("subject".equals(op)) subjectCount++;
            else if (ALLOWED_VECTOR_OPS.contains(op)) nonSubjectCount++;
        }
        int perSubjectBudget = Math.max(4, (MAX_VECTOR_OPS - Math.min(MAX_VECTOR_OPS / 2, nonSubjectCount)) / Math.max(1, subjectCount));

        record PlacedLabel(double x, double y, String normText) {}
        List<VectorOpDto> out = new ArrayList<>(Math.min(MAX_VECTOR_OPS, rawOps.size() + subjectCount * 10));
        List<PlacedLabel> placedLabels = new ArrayList<>();
        for (VectorOpDto src : rawOps) {
            if (src == null || out.size() >= MAX_VECTOR_OPS) break;
            String op = src.getOp() == null ? "" : src.getOp().trim().toLowerCase(Locale.ROOT);
            if (!ALLOWED_VECTOR_OPS.contains(op)) continue;

            if ("subject".equals(op)) {
                String c = src.getColor() == null ? "" : src.getColor().trim().toLowerCase(Locale.ROOT);
                String slotColor = ALLOWED_COLORS.contains(c) ? c : defaultColor;
                String query = abbreviate(toInkSafeAscii(nonBlankOr(src.getText(), "")), 56);
                double sx = clamp(src.getX(), 4, 340);
                double sy = clamp(src.getY(), 4, 240);
                double sw = src.getW() >= 18 ? clamp(src.getW(), 24, 280) : 96;
                double sh = src.getH() >= 18 ? clamp(src.getH(), 24, 240) : 96;
                int phase = Math.max(0, Math.min(2, src.getPhase()));

                List<VectorOpDto> resolved = (!query.isEmpty() && svgStrokeLibraryService != null)
                        ? svgStrokeLibraryService.resolveSubjectOps(query, sx, sy, sw, sh, slotColor, phase)
                        : List.of();
                if (!resolved.isEmpty()) {
                    int remaining = MAX_VECTOR_OPS - out.size();
                    int take = Math.min(resolved.size(), Math.min(perSubjectBudget, remaining));
                    for (int k = 0; k < take; k++) {
                        VectorOpDto hydrated = sanitizeScalarVectorOp(resolved.get(k), slotColor);
                        if (hydrated != null) out.add(hydrated);
                    }
                } else if (!query.isEmpty() && out.size() + 2 <= MAX_VECTOR_OPS) {
                    VectorOpDto badge = new VectorOpDto();
                    badge.setOp("ellipse");
                    badge.setX(sx + sw * 0.5);
                    badge.setY(sy + sh * 0.5);
                    badge.setW(Math.min(sw, 110));
                    badge.setH(Math.min(sh * 0.58, 52));
                    badge.setColor(slotColor);
                    badge.setFill(true);
                    badge.setPhase(phase);
                    out.add(badge);

                    VectorOpDto label = new VectorOpDto();
                    label.setOp("text");
                    label.setX(sx + Math.max(4, sw * 0.14));
                    label.setY(sy + sh * 0.5 - 8);
                    label.setText(capitalizeTerm(abbreviate(query, 18)));
                    label.setColor(slotColor);
                    label.setPhase(Math.max(phase, 1));
                    out.add(label);
                }
                continue;
            }

            VectorOpDto clean = sanitizeScalarVectorOp(src, defaultColor);
            if (clean != null) {
                if (("text".equals(op) || "arrow".equals(op)) && clean.getText() != null && !clean.getText().isBlank()) {
                    double lx = "arrow".equals(op) ? (clean.getX() + clean.getX2()) * 0.5 : clean.getX();
                    double ly = "arrow".equals(op) ? (clean.getY() + clean.getY2()) * 0.5 - 16 : clean.getY();
                    String normTxt = clean.getText().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
                    if ("text".equals(op)) {
                        boolean duplicateNearby = false;
                        for (PlacedLabel prev : placedLabels) {
                            if (!normTxt.isEmpty() && prev.normText().equals(normTxt)
                                    && Math.abs(lx - prev.x()) < 90 && Math.abs(ly - prev.y()) < 36) {
                                duplicateNearby = true;
                                break;
                            }
                            if (Math.abs(lx - prev.x()) < 48 && Math.abs(ly - prev.y()) < 18) {
                                ly = (prev.y() + 18 <= 288) ? prev.y() + 18 : Math.max(18, prev.y() - 18);
                            }
                        }
                        if (duplicateNearby) continue;
                        clean.setY(ly);
                    }
                    placedLabels.add(new PlacedLabel(lx, ly, normTxt));
                }
                out.add(clean);
            }
        }
        return out;
    }

    private static VectorOpDto sanitizeScalarVectorOp(VectorOpDto src, String defaultColor) {
        if (src == null) return null;
        String op = src.getOp() == null ? "" : src.getOp().trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_VECTOR_OPS.contains(op) || "subject".equals(op)) return null;

        VectorOpDto clean = new VectorOpDto();
        clean.setOp(op);
        clean.setX(clamp(src.getX(), -20, 420));
        clean.setY(clamp(src.getY(), -20, 320));
        clean.setW(clamp(src.getW(), 0, 420));
        clean.setH(clamp(src.getH(), 0, 320));
        clean.setX2(clamp(src.getX2(), -20, 420));
        clean.setY2(clamp(src.getY2(), -20, 320));
        clean.setFill(src.isFill());
        clean.setDashed(src.isDashed());
        clean.setPhase(Math.max(0, Math.min(2, src.getPhase())));
        String c = src.getColor() == null ? "" : src.getColor().trim().toLowerCase(Locale.ROOT);
        clean.setColor(ALLOWED_COLORS.contains(c) ? c : defaultColor);

        if (src.getD() != null && !src.getD().isBlank()) {
            String noTags = HTML_TAG_PATTERN.matcher(src.getD().trim()).replaceAll(" ");
            String disallowed = SVG_PATH_DISALLOWED.matcher(noTags).replaceAll(" ");
            String safeD = WHITESPACE_RUN.matcher(disallowed).replaceAll(" ").trim();
            clean.setD(safeD.length() > 2000 ? safeD.substring(0, 2000) : safeD);
        }
        if (src.getText() != null && !src.getText().isBlank()) {
            if ("hero_image".equals(op)) {
                String rawUrl = src.getText().trim();
                if ((rawUrl.startsWith("https://") || rawUrl.startsWith("/")) && rawUrl.length() <= 512) {
                    clean.setText(rawUrl);
                } else {
                    return null;
                }
            } else {
                String sanitized = sanitizeVectorSceneText(src.getText());
                clean.setText(abbreviate(toInkSafeAscii(sanitized), 80));
            }
        }
        // Drop stray bare numeric coordinate/index artifacts emitted as standalone text ops (keep equations like "F = ma").
        if ("text".equals(op) && (clean.getText() == null || clean.getText().isBlank() || clean.getText().matches("^\\d{1,3}$"))) {
            return null;
        }
        if (src.getPoints() != null && !src.getPoints().isEmpty()) {
            int cap = Math.min(64, src.getPoints().size());
            List<Double> pts = new ArrayList<>(cap);
            for (int i = 0; i < cap; i++) {
                Double val = src.getPoints().get(i);
                double bound = (i % 2 == 0) ? 420.0 : 320.0;
                pts.add(val != null && Double.isFinite(val) ? clamp(val, -20, bound) : 0.0);
            }
            clean.setPoints(pts);
        }
        return clean;
    }

    private static final String[][] LATEX_TEXT_REPLACEMENTS = {
            {"\\times", " × "}, {"\\cdot", " · "}, {"\\rightarrow", " -> "}, {"\\leftarrow", " <- "},
            {"\\to", " -> "}, {"\\approx", " ~ "}, {"\\neq", " != "}, {"\\leq", " <= "}, {"\\geq", " >= "},
            {"\\Delta", "Delta"}, {"\\Omega", "Ohm"}, {"\\pi", "pi"}, {"\\eta", "eta"}, {"\\degree", " deg"}
    };

    /** Strips raw LaTeX delimiters/commands and accidental CJK glyph hacks from vector_scene labels. */
    static String sanitizeVectorSceneText(String raw) {
        if (raw == null) return "";
        String clean = raw.replace("$", "");
        for (String[] pair : LATEX_TEXT_REPLACEMENTS) {
            if (clean.contains(pair[0])) {
                clean = clean.replace(pair[0], pair[1]);
            }
        }
        return clean
                .replaceAll("\\\\([%_{}&])", "$1")
                .replaceAll("\\\\[a-zA-Z]+", " ")
                .replaceAll("\\p{IsHan}+", "")
                .replaceAll("\\s+", " ")
                .trim();
    }

    private static String inferActionForType(String type) {
        return switch (type) {
            case "strike_out" -> "cross_out";
            case "erase_rect" -> "erase";
            case "pointer_move" -> "move_pointer";
            case "pen_circle", "pen_underline", "brace" -> "highlight";
            default -> "draw";
        };
    }

    private static boolean hasLeftHalfElement(TeachingBoardStepDto step) {
        for (TeachingBoardElementDto el : step.getElements()) {
            String t = el.getType() != null ? el.getType() : "";
            if ("heading".equals(t) || OVERLAY_TYPES.contains(t)) continue;
            if (el.getX() < 460) return true;
        }
        return false;
    }

    private static boolean hasMultiNodeLayer(List<String> layers) {
        if (layers == null || layers.size() < 2) return false;
        for (String layer : layers) {
            if (layer != null && splitTopLevelCommasJava(layer).size() >= 2) {
                return true;
            }
        }
        return false;
    }

    private static void sanitizeDomainVisualType(TeachingBoardElementDto el, String lessonCtx) {
        String t = el.getType();
        if ("network_graph".equals(t) && !hasMultiNodeLayer(el.getLayers())) {
            el.setType("flow");
            el.setGesture("sketch");
            if (el.getLayers() != null && !el.getLayers().isEmpty()) {
                el.setItems(el.getLayers());
            }
            return;
        }
        if ("plot".equals(t)) {
            String labelTxt = ((el.getText() != null ? el.getText() : "") + " "
                    + (el.getXLabel() != null ? el.getXLabel() : "") + " "
                    + (el.getYLabel() != null ? el.getYLabel() : "")).toLowerCase(Locale.ROOT);
            boolean isCurveDomain = lessonCtx.contains("neural") || lessonCtx.contains("regression")
                    || lessonCtx.contains("relu") || lessonCtx.contains("sigmoid")
                    || lessonCtx.contains("loss") || lessonCtx.contains("gradient")
                    || lessonCtx.contains("curve") || lessonCtx.contains("complexity");
            boolean isDiscreteMisuse = labelTxt.contains("table") || labelTxt.contains("dp")
                    || labelTxt.contains("string") || labelTxt.contains("swap")
                    || labelTxt.contains("freq") || labelTxt.contains("knapsack")
                    || labelTxt.contains("capacity");
            if (!isCurveDomain || isDiscreteMisuse) {
                el.setType("table");
                el.setGesture("sketch");
                el.setItems(List.of(
                        nonBlankOr(el.getXLabel(), "Input") + " | " + nonBlankOr(el.getYLabel(), "Result"),
                        abbreviate(nonBlankOr(el.getText(), "State Transition"), 32) + " | Active"
                ));
                el.setActiveIndices(List.of(1));
            }
        }
    }

    private static void splitCollapsedArrayItems(TeachingBoardElementDto el) {
        if (!"worked_array".equals(el.getType()) && !"flow".equals(el.getType())) return;
        List<String> items = el.getItems();
        if ("flow".equals(el.getType()) && (items == null || items.isEmpty())) {
            if (el.getLayers() != null && !el.getLayers().isEmpty()) {
                items = new ArrayList<>(el.getLayers());
            } else if (el.getText() != null && !el.getText().isBlank()) {
                items = splitFlowFallback(el.getText());
            }
        }
        if (items == null) return;
        if (items.size() == 1) {
            String only = items.get(0);
            if (only != null && "flow".equals(el.getType()) && (only.contains("->") || only.contains("=>") || only.contains("|"))) {
                items = splitFlowFallback(only);
            } else if (only != null && only.contains(",")) {
                List<String> split = splitTopLevelCommasJava(only);
                if (split.size() >= 2) {
                    items = split;
                }
            }
        }
        if ("worked_array".equals(el.getType()) && items.size() > 8) {
            List<String> compacted = new ArrayList<>(items.subList(0, 4));
            compacted.add("...");
            compacted.addAll(items.subList(items.size() - 3, items.size()));
            items = compacted;
        }
        el.setItems(items);
    }

    private static List<String> splitTopLevelCommasJava(String raw) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        int depth = 0;
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch == '(' || ch == '[' || ch == '{') depth++;
            else if (ch == ')' || ch == ']' || ch == '}') depth = Math.max(0, depth - 1);
            if (ch == ',' && depth == 0) {
                String tok = cur.toString().trim();
                if (!tok.isEmpty()) out.add(tok);
                cur.setLength(0);
            } else {
                cur.append(ch);
            }
        }
        String tail = cur.toString().trim();
        if (!tail.isEmpty()) out.add(tail);
        return out;
    }

    private static List<String> splitFlowFallback(String text) {
        if (text == null || text.isBlank()) return List.of("Input", "Transform", "Result");
        String[] parts = text.split("\\s*(?:->|=>|,|\\|)\\s*");
        List<String> out = new ArrayList<>();
        for (String p : parts) {
            String trimmed = p.trim();
            if (!trimmed.isEmpty()) out.add(abbreviate(trimmed, 24));
            if (out.size() >= 4) break;
        }
        return out.size() >= 2 ? out : List.of(abbreviate(text, 24), "Next State");
    }

    private static String sanitizeRefId(String rawRef, String selfId, Set<String> declaredIds) {
        if (rawRef == null || rawRef.isBlank()) return "";
        String id = rawRef.trim();
        return declaredIds.contains(id) && !id.equals(selfId) ? id : "";
    }

    private static double clamp(double val, double min, double max) {
        return !Double.isFinite(val) ? min : Math.max(min, Math.min(max, val));
    }

    private List<String> extractReadableChunks(String raw) {
        List<String> chunks = new ArrayList<>();
        if (raw == null || raw.isBlank()) return chunks;
        for (String part : raw.split("[\\n.!?]+")) {
            String trimmed = part.replaceAll("\\s+", " ").trim();
            if (trimmed.length() >= 28 && trimmed.length() <= 180) {
                chunks.add(trimmed);
                if (chunks.size() >= 6) break;
            }
        }
        return chunks;
    }

    private String loadPrompt(String primaryResource, String fallbackResource) {
        return promptCache.computeIfAbsent(primaryResource, path -> {
            for (String candidate : List.of(path, fallbackResource)) {
                try (InputStream in = TeachingBoardService.class.getResourceAsStream(candidate)) {
                    if (in != null) {
                        return new String(in.readAllBytes(), StandardCharsets.UTF_8);
                    }
                } catch (IOException e) {
                    log.warn("Unable to load prompt resource {}: {}", candidate, e.getMessage());
                }
            }
            return "Return valid JSON with title, topic, summary, and steps[].";
        });
    }

    private static String nonBlankOr(String v, String fallback) {
        return (v != null && !v.isBlank()) ? v.trim() : fallback;
    }

    private static String abbreviate(String text, int maxLen) {
        if (text == null) return "";
        String clean = text.replaceAll("\\s+", " ").trim();
        return clean.length() <= maxLen ? clean : clean.substring(0, Math.max(0, maxLen - 3)) + "...";
    }

    /** Picks a meaningful trailing variable, digit/result, or keyword inside a micro-line for token circling. */
    private static String extractSalientToken(String line) {
        if (line == null || line.isBlank()) return "";
        String[] parts = line.trim().split("\\s+");
        if (parts.length <= 1) return line.trim();
        Set<String> operators = Set.of("=", "->", "=>", "!=", "<=", ">=", "+", "-", "*", "/", "|", ":");
        for (int i = parts.length - 1; i >= 0; i--) {
            String cleaned = parts[i].replaceAll("^[(,;:\"]+|[,;:\"')]+$", "");
            if (!cleaned.isEmpty() && !operators.contains(cleaned) && cleaned.matches(".*[a-zA-Z0-9].*")) {
                return cleaned.length() <= 24 ? cleaned : cleaned.substring(0, 24);
            }
        }
        return parts[parts.length - 1];
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class PedagogyPlan {
        public String title;
        public String topic;
        public String summary;
        public String concreteExample;
        public List<PedagogyStepPlan> steps = new ArrayList<>();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class PedagogyStepPlan {
        public int stepNumber;
        public String heading;
        public String visualKind;
        public String workedState;
        public String xLabel;
        public String yLabel;
        public String curve;
        public List<String> networkLayers = new ArrayList<>();
        public List<VectorOpDto> vectorOps = new ArrayList<>();
        @JsonDeserialize(using = TraceItemListDeserializer.class)
        public List<String> traceItems = new ArrayList<>();
        public List<String> tableRows = new ArrayList<>();
        public List<String> flowSteps = new ArrayList<>();
        public List<Integer> activeIndices = new ArrayList<>();
        public String codeSnippet;
        public String pdfExcerpt;
        public List<String> boardLines = new ArrayList<>();
        public String handwrittenNote;
        public String narration;
        public String takeaway;
        public List<String> cueWords = new ArrayList<>();
        public boolean keepPrevious;
        public HeroAssetPlan heroAsset;
        public ResolvedHeroContext resolvedHero;
    }

    /** Drops any LLM-hallucinated hero_image URLs and ensures resolved hero assets render in the 4:3 cutaway rect. */
    private static void enforceHeroAssetIntegrity(List<TeachingBoardElementDto> elements, ResolvedHeroContext resolvedHero) {
        if (elements == null) return;
        String allowedUrl = resolvedHero != null ? resolvedHero.imageUrl : null;
        for (TeachingBoardElementDto el : elements) {
            if (el == null || !"vector_scene".equalsIgnoreCase(el.getType()) || el.getVectorOps() == null) continue;
            List<VectorOpDto> filtered = new ArrayList<>(el.getVectorOps().size() + 1);
            boolean hasValidHero = false;
            for (VectorOpDto op : el.getVectorOps()) {
                if (op != null && "hero_image".equalsIgnoreCase(op.getOp())) {
                    if (allowedUrl != null && allowedUrl.equals(op.getText())) {
                        hasValidHero = true;
                        filtered.add(op);
                    }
                } else if (op != null && !(allowedUrl != null && "subject".equalsIgnoreCase(op.getOp()))) {
                    // Strip text from curve/arrow connectors inside the hero artwork box so labels never collide over the image.
                    if (allowedUrl != null && ("curve".equalsIgnoreCase(op.getOp()) || "arrow".equalsIgnoreCase(op.getOp()))) {
                        double mx = (op.getX() + op.getX2()) * 0.5;
                        double my = (op.getY() + op.getY2()) * 0.5;
                        if (mx >= HERO_BOX_X && mx <= HERO_BOX_X + HERO_BOX_W
                                && my >= HERO_BOX_Y && my <= HERO_BOX_Y + HERO_BOX_H) {
                            op.setText(null);
                        }
                    }
                    filtered.add(op);
                }
            }
            if (allowedUrl != null && !hasValidHero) {
                VectorOpDto heroOp = new VectorOpDto();
                heroOp.setOp("hero_image");
                heroOp.setText(allowedUrl);
                heroOp.setX(resolvedHero.x);
                heroOp.setY(resolvedHero.y);
                heroOp.setW(resolvedHero.w);
                heroOp.setH(resolvedHero.h);
                heroOp.setPhase(0);
                filtered.add(0, heroOp);
            }
            el.setVectorOps(filtered);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class HeroAssetPlan {
        public String canonicalKey;
        public String promptDescription;
        public List<String> requestedAnchors = new ArrayList<>();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class ResolvedHeroContext {
        public String imageUrl;
        public double x;
        public double y;
        public double w;
        public double h;
        public Map<String, double[]> anchors = new LinkedHashMap<>();

        public ResolvedHeroContext() {}

        public ResolvedHeroContext(String imageUrl, double x, double y, double w, double h, Map<String, double[]> anchors) {
            this.imageUrl = imageUrl;
            this.x = x;
            this.y = y;
            this.w = w;
            this.h = h;
            this.anchors = anchors;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class VisualDirectorPlan {
        public List<VisualStepPlan> steps = new ArrayList<>();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    static class VisualStepPlan {
        public int stepNumber;
        public boolean keepPrevious;
        public List<TeachingBoardElementDto> elements = new ArrayList<>();
    }
}
