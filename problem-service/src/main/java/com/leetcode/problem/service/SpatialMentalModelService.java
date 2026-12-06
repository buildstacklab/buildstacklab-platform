package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.leetcode.problem.dto.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Predicate;

@Service
public class SpatialMentalModelService {

    private static final Logger log = LoggerFactory.getLogger(SpatialMentalModelService.class);
    private static final int MAX_CACHE_ENTRIES = 256;
    private static final String SYSTEM_PROMPT_RESOURCE = "/prompts/spatial-mental-model-system.txt";
    private static final String FALLBACK_DIR = "/spatial-fallbacks/";
    private static final String DEFAULT_FALLBACK_KEY = "two-pointer";

    private record FallbackRule(String key, Predicate<String> matcher) {}

    private static final List<FallbackRule> FALLBACK_RULES = List.of(
            new FallbackRule("unique-bst", s -> (s.contains("unique") && (s.contains("bst") || s.contains("binary search tree"))) || s.contains("catalan")),
            new FallbackRule("interval-timeline", s -> containsAny(s, "interval", "meeting", "schedule", "overlap")),
            new FallbackRule("composite-graph-heap", s -> containsAny(s, "dijkstra", "shortest path", "topological", "lru", "cache")),
            new FallbackRule("digit-dp", s -> s.contains("digit") || s.contains("n-digit") || (s.contains("sum") && s.contains("count") && !s.contains("coin"))),
            new FallbackRule("coin-change", s -> containsAny(s, "coin", "amount")),
            new FallbackRule("knapsack", s -> containsAny(s, "knapsack", "subset sum", "target sum")),
            new FallbackRule("graph", s -> containsAny(s, "graph", "dag", "all paths")),
            new FallbackRule("grid-matrix", s -> containsAny(s, "grid", "matrix", "path", "obstacle", "robot", "maze")),
            new FallbackRule("stack", s -> containsAny(s, "stack", "monotonic")),
            new FallbackRule("tree", s -> containsAny(s, "tree", "bst", "binary search tree")),
            new FallbackRule("balance-search", s -> containsAny(s, "seller", "buyer", "invisible hand", "equilibrium")),
            new FallbackRule("sliding-window", s -> containsAny(s, "window", "sliding"))
    );

    @Value("${groq.api.key:}")
    private String groqApiKey = "";

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String groqApiUrl = "https://api.groq.com/openai/v1/chat/completions";

    @Value("${groq.api.model:openai/gpt-oss-120b}")
    private String groqModel = "openai/gpt-oss-120b";

    @Value("${groq.api.backup-model:qwen/qwen3.8-27b}")
    private String groqBackupModel = "qwen/qwen3.8-27b";

    @Value("${groq.api.timeout-seconds:30}")
    private int groqTimeoutSeconds = 30;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    // Bounded LRU cache scoped by snippet + context + title
    private final Map<String, SpatialMentalModelDto> cache = Collections.synchronizedMap(
            new LinkedHashMap<>(64, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, SpatialMentalModelDto> eldest) {
                    return size() > MAX_CACHE_ENTRIES;
                }
            }
    );

    // Parsed JSON trees for fallback presets loaded lazily once per key
    private final Map<String, JsonNode> presetCache = new ConcurrentHashMap<>();
    private volatile String cachedSystemPrompt;

    private boolean isValidSvg(String svg) {
        if (svg == null || svg.isBlank()) return false;
        String trimmed = svg.trim();
        if (!trimmed.contains("<svg") || !trimmed.contains("</svg>")) return false;
        if (trimmed.length() < 350) return false;
        if (trimmed.contains("<!-- grid tiles -->") || trimmed.contains("<!-- TODO") || trimmed.contains("<!-- placeholder")) return false;
        int count = 0;
        if (trimmed.contains("<rect")) count++;
        if (trimmed.contains("<circle")) count++;
        if (trimmed.contains("<line") || trimmed.contains("<path")) count++;
        if (trimmed.contains("<text")) count++;
        return count >= 2;
    }

    private static final Map<String, String> FOCUS_MODE_INSTRUCTIONS = Map.of(
            "STEP_BY_STEP_TRACE", "Trace EVERY intermediate state change, pointer move, or pair step-by-step on concrete values rather than jumping to summary math.",
            "WHY_FORMULA_WORKS", "Emphasize the physical and mathematical intuition explaining WHY the formula or invariant holds at each step.",
            "EDGE_CASES", "Visibly highlight boundary conditions, duplicate elements, ties, or corner cases in the diagrams.",
            "BEGINNER_INTUITION", "Use ultra-simple everyday intuition and minimal notation so a beginner sees why each transition happens."
    );

    private static String normalizeField(String raw, int maxLen) {
        if (raw == null) return "";
        String trimmed = raw.trim();
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen).trim() : trimmed;
    }

    String buildCacheKey(String content, String docTitle, String context, SpatialMentalModelRequest request) {
        String feedback = request != null ? normalizeField(request.getUserFeedback(), 500) : "";
        String customInput = request != null ? normalizeField(request.getCustomInput(), 200) : "";
        String visualKind = request != null ? normalizeField(request.getPreferredVisualKind(), 40) : "";
        String focusMode = request != null ? normalizeField(request.getFocusMode(), 40) : "";
        String guidanceSig = (feedback + "|" + customInput + "|" + visualKind + "|" + focusMode).equals("|||")
                ? ""
                : "|" + Integer.toHexString((feedback + "\n" + customInput + "\n" + visualKind + "\n" + focusMode).hashCode());
        String contextSig = Integer.toHexString(context.hashCode());
        return ("v11|" + content + "|" + docTitle + "|" + contextSig + guidanceSig).toLowerCase(Locale.ROOT);
    }

    String buildGuidanceBlock(SpatialMentalModelRequest request) {
        if (request == null) return "";
        String feedback = normalizeField(request.getUserFeedback(), 500);
        String customInput = normalizeField(request.getCustomInput(), 200);
        String visualKind = normalizeField(request.getPreferredVisualKind(), 40).toUpperCase(Locale.ROOT);
        String focusMode = normalizeField(request.getFocusMode(), 40).toUpperCase(Locale.ROOT);

        StringBuilder sb = new StringBuilder();
        if (!feedback.isEmpty()) {
            sb.append("- LEARNER FEEDBACK (what was missing or unclear in the previous visualization): \"")
                    .append(feedback)
                    .append("\". Directly fix this gap across the scenes and diagrams.\n");
        }
        if (!customInput.isEmpty()) {
            sb.append("- CUSTOM INPUT TO TRACE: Use this exact concrete input across ALL 5 stages instead of the default sample: \"")
                    .append(customInput)
                    .append("\".\n");
        }
        if (!visualKind.isEmpty() && !"AUTO".equals(visualKind)) {
            sb.append("- PREFERRED DIAGRAM KIND: Use `\"kind\": \"")
                    .append(visualKind)
                    .append("\"` for the primary action scenes wherever appropriate.\n");
        }
        if (!focusMode.isEmpty() && !"BALANCED".equals(focusMode)) {
            String hint = FOCUS_MODE_INSTRUCTIONS.getOrDefault(focusMode, focusMode);
            sb.append("- VISUALIZATION FOCUS: ").append(hint).append('\n');
        }
        if (sb.isEmpty()) return "";
        return "\nLEARNER REGENERATION GUIDANCE (HIGHEST PRIORITY):\n" + sb;
    }

    public SpatialMentalModelDto generateMentalModel(SpatialMentalModelRequest request) {
        String content = request != null && request.getContent() != null ? request.getContent().trim() : "";
        String context = request != null && request.getContext() != null ? request.getContext().trim() : "";
        String docTitle = request != null && request.getDocumentTitle() != null ? request.getDocumentTitle().trim() : "";
        boolean forceRegenerate = request != null && request.isForceRegenerate();

        if (content.isEmpty()) {
            return generateFallback("Algorithm / Data Structure", "Two Pointer or Traversal Concept");
        }

        String cacheKey = buildCacheKey(content, docTitle, context, request);
        if (!forceRegenerate) {
            SpatialMentalModelDto cached = cache.get(cacheKey);
            if (cached != null && cached.getSpatialPrime() != null && hasValidStageVisuals(cached)) {
                log.info("SpatialMentalModelService: Cache hit for '{}'", content);
                return cached;
            }
        }

        String guidanceBlock = buildGuidanceBlock(request);
        for (String model : List.of(groqModel, groqBackupModel)) {
            try {
                SpatialMentalModelDto dto = callGroq(content, context, docTitle, guidanceBlock, model);
                if (dto != null) {
                    cache.put(cacheKey, dto);
                    return dto;
                }
            } catch (Exception e) {
                log.warn("SpatialMentalModelService: Groq model {} failed: {}", model, e.getMessage());
            }
        }

        SpatialMentalModelDto fallback = generateFallback(content, context);
        cache.put(cacheKey, fallback);
        return fallback;
    }

    private boolean isValidVisualFrame(JsonNode vf, int depth) {
        if (vf == null || !vf.hasNonNull("kind")) return false;
        String kind = vf.get("kind").asText("").toUpperCase(Locale.ROOT);
        if ("COMPOSITE".equals(kind)) {
            if (depth >= 2) return false;
            JsonNode frames = vf.get("frames");
            if (frames == null || !frames.isArray() || frames.isEmpty()) return false;
            for (JsonNode child : frames) {
                if (!isValidVisualFrame(child, depth + 1)) return false;
            }
        }
        return true;
    }

    private boolean hasValidStageVisuals(SpatialMentalModelDto dto) {
        if (dto.getAudioScript() == null || dto.getAudioScript().getStages() == null || dto.getAudioScript().getStages().isEmpty()) {
            return false;
        }
        return dto.getAudioScript().getStages().stream()
                .allMatch(s -> isValidVisualFrame(s.getVisualFrame(), 0));
    }

    private SpatialMentalModelDto callGroq(String content, String context, String docTitle, String guidanceBlock, String model) throws Exception {
        if (groqApiKey == null || groqApiKey.isBlank()) {
            throw new IllegalStateException("Groq API key not configured");
        }
        ObjectNode reqBody = objectMapper.createObjectNode();
        reqBody.put("model", model);
        reqBody.put("temperature", 0.3);
        reqBody.put("max_tokens", 2800);
        reqBody.putObject("response_format").put("type", "json_object");

        String userPrompt = String.format(
                """
                Document / Source Title: %s
                Problem / Topic Anchor:
                \"\"\"
                %s
                \"\"\"

                Full Problem Statement, Sample Examples & Context:
                \"\"\"
                %s
                \"\"\"

                INSTRUCTIONS:
                1. Focus on helping a student VISUALIZE THE SOLUTION step-by-step in their mind using the exact sample input from above.
                2. Produce ALL 5 stages (`ORIENTATION`, `FIRST_EVALUATION`, `THE_MOVEMENT`, `THE_SNAP`, `INVARIANT_TAKEAWAY`) with an accurate, changing `visualFrame` on every single stage so watching stages 1 -> 5 looks like an animation solving the problem!
                3. Every `visualFrame` must use exact concrete numbers from the problem (not placeholder x/y variables).
                4. Keep `instruction` and `mentalCue` completely free of code syntax (`dp[i]`, `arr[j]`, etc.)—use plain whiteboard intuition.
                5. Leave `fullNarrationText` empty "" (the server builds it automatically).%s
                """,
                docTitle != null && !docTitle.isBlank() ? docTitle : "Algorithms & Data Structures",
                content,
                context != null && !context.isBlank() ? context : content,
                guidanceBlock != null ? guidanceBlock : ""
        );

        ArrayNode messages = reqBody.putArray("messages");
        messages.addObject().put("role", "system").put("content", loadSystemPrompt());
        messages.addObject().put("role", "user").put("content", userPrompt);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(groqApiUrl))
                .timeout(Duration.ofSeconds(groqTimeoutSeconds > 0 ? groqTimeoutSeconds : 30))
                .header("Authorization", "Bearer " + groqApiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", "BuildStackLab-SpatialMemory/2.0")
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(reqBody), StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new RuntimeException("HTTP " + response.statusCode() + ": " + response.body());
        }

        JsonNode choices = objectMapper.readTree(response.body()).get("choices");
        if (choices == null || !choices.isArray() || choices.isEmpty()) {
            throw new RuntimeException("No choices returned from Groq");
        }

        String rawContent = choices.get(0).path("message").path("content").asText();
        if (rawContent == null || rawContent.isBlank()) {
            throw new RuntimeException("Empty response content from Groq");
        }

        SpatialMentalModelDto dto = objectMapper.readValue(rawContent.trim(), SpatialMentalModelDto.class);
        return normalizeModel(dto, content, context);
    }

    private SpatialMentalModelDto normalizeModel(SpatialMentalModelDto dto, String content, String context) {
        if (dto == null) {
            return generateFallback(content, context);
        }

        SpatialMentalModelDto fb = generateFallback(content, context);

        if (dto.getSpatialPrime() == null) {
            dto.setSpatialPrime(fb.getSpatialPrime());
        } else if (!isValidSvg(dto.getSpatialPrime().getSvgVisual())) {
            dto.getSpatialPrime().setSvgVisual(buildArchetypeSvg(dto));
        }

        if (dto.getAudioScript() == null || dto.getAudioScript().getStages() == null || dto.getAudioScript().getStages().isEmpty()) {
            dto.setAudioScript(fb.getAudioScript());
        } else {
            List<SpatialStageDto> stages = dto.getAudioScript().getStages();
            List<SpatialStageDto> fbStages = fb.getAudioScript().getStages();
            for (int i = 0; i < stages.size(); i++) {
                SpatialStageDto st = stages.get(i);
                if (!isValidVisualFrame(st.getVisualFrame(), 0)) {
                    st.setVisualFrame(fbStages.get(Math.min(i, fbStages.size() - 1)).getVisualFrame());
                }
                if (st.getTitle() == null || st.getTitle().isBlank()) {
                    st.setTitle(st.getActionHighlight() != null && !st.getActionHighlight().isBlank()
                            ? st.getActionHighlight()
                            : "Step " + (i + 1));
                }
            }
            if (dto.getAudioScript().getFullNarrationText() == null || dto.getAudioScript().getFullNarrationText().isBlank()) {
                dto.getAudioScript().setFullNarrationText(buildNarrationFromStages(dto.getAudioScript().getIntro(), stages));
            }
        }

        if (dto.getRealityProbe() == null || dto.getRealityProbe().getOptions() == null || dto.getRealityProbe().getOptions().isEmpty()) {
            dto.setRealityProbe(fb.getRealityProbe());
        }
        if (dto.getCodeBridge() == null) {
            dto.setCodeBridge(fb.getCodeBridge());
        }

        return dto;
    }

    public SpatialMentalModelDto generateFallback(String content, String context) {
        String lower = ((content != null ? content : "") + " " + (context != null ? context : "")).toLowerCase(Locale.ROOT);
        String key = FALLBACK_RULES.stream()
                .filter(rule -> rule.matcher().test(lower))
                .map(FallbackRule::key)
                .findFirst()
                .orElse(DEFAULT_FALLBACK_KEY);
        return loadFallbackPreset(key);
    }

    SpatialMentalModelDto loadFallbackPreset(String key) {
        JsonNode tree = presetCache.computeIfAbsent(key, this::readFallbackTree);
        try {
            SpatialMentalModelDto dto = objectMapper.treeToValue(tree, SpatialMentalModelDto.class);
            if (dto.getSpatialPrime() != null
                    && (dto.getSpatialPrime().getSvgVisual() == null || dto.getSpatialPrime().getSvgVisual().isBlank())) {
                dto.getSpatialPrime().setSvgVisual(buildArchetypeSvg(dto));
            }
            if (dto.getAudioScript() != null
                    && (dto.getAudioScript().getFullNarrationText() == null || dto.getAudioScript().getFullNarrationText().isBlank())
                    && dto.getAudioScript().getStages() != null) {
                dto.getAudioScript().setFullNarrationText(
                        buildNarrationFromStages(dto.getAudioScript().getIntro(), dto.getAudioScript().getStages())
                );
            }
            return dto;
        } catch (IOException e) {
            throw new IllegalStateException("Failed to deserialize spatial fallback preset: " + key, e);
        }
    }

    String loadSystemPrompt() {
        String prompt = cachedSystemPrompt;
        if (prompt != null) {
            return prompt;
        }
        try (InputStream in = SpatialMentalModelService.class.getResourceAsStream(SYSTEM_PROMPT_RESOURCE)) {
            if (in == null) {
                throw new IllegalStateException("Missing system prompt resource: " + SYSTEM_PROMPT_RESOURCE);
            }
            prompt = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            cachedSystemPrompt = prompt;
            return prompt;
        } catch (IOException e) {
            throw new IllegalStateException("Failed to load system prompt resource: " + SYSTEM_PROMPT_RESOURCE, e);
        }
    }

    private JsonNode readFallbackTree(String key) {
        String resourcePath = FALLBACK_DIR + key + ".json";
        try (InputStream in = SpatialMentalModelService.class.getResourceAsStream(resourcePath)) {
            if (in == null) {
                throw new IllegalStateException("Missing spatial fallback resource: " + resourcePath);
            }
            return objectMapper.readTree(in);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to parse spatial fallback resource: " + resourcePath, e);
        }
    }

    private static boolean containsAny(String haystack, String... needles) {
        for (String needle : needles) {
            if (haystack.contains(needle)) return true;
        }
        return false;
    }

    private String buildNarrationFromStages(String intro, List<SpatialStageDto> stages) {
        StringBuilder sb = new StringBuilder(intro != null ? intro.trim() : "");
        for (SpatialStageDto s : stages) {
            if (s.getInstruction() != null && !s.getInstruction().isBlank()) {
                if (!sb.isEmpty()) sb.append(" ");
                sb.append(s.getInstruction().trim());
            }
        }
        return sb.toString().trim();
    }

    private String buildArchetypeSvg(SpatialMentalModelDto dto) {
        String topic = dto != null && dto.getTopic() != null ? dto.getTopic() : "Algorithm Visualization";
        String constraint = dto != null && dto.getSpatialPrime() != null && dto.getSpatialPrime().getTargetOrConstraint() != null
                ? dto.getSpatialPrime().getTargetOrConstraint() : "Visual Invariant";
        return String.format("""
                <svg viewBox="0 0 600 220" width="100%%" height="auto" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">
                  <rect width="600" height="220" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <text x="24" y="28" fill="#E5E5E5" font-size="13" font-weight="700">%s</text>
                  <text x="24" y="195" fill="#A8A29E" font-size="11">%s</text>
                </svg>
                """, escapeXml(topic), escapeXml(constraint));
    }

    private String escapeXml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
