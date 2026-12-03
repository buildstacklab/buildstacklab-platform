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

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class SpatialMentalModelService {

    private static final Logger log = LoggerFactory.getLogger(SpatialMentalModelService.class);

    @Value("${groq.api.key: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}")
    private String groqApiKey = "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";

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

    // In-memory cache scoped by snippet + context + title
    private final Map<String, SpatialMentalModelDto> cache = new ConcurrentHashMap<>();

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

    public SpatialMentalModelDto generateMentalModel(SpatialMentalModelRequest request) {
        String content = request != null && request.getContent() != null ? request.getContent().trim() : "";
        String context = request != null && request.getContext() != null ? request.getContext().trim() : "";
        String docTitle = request != null && request.getDocumentTitle() != null ? request.getDocumentTitle().trim() : "";
        boolean forceRegenerate = request != null && request.isForceRegenerate();

        if (content.isEmpty()) {
            return generateFallback("Algorithm / Data Structure", "Two Pointer or Traversal Concept");
        }

        String contextSig = Integer.toHexString(context.hashCode());
        String cacheKey = ("v11|" + content + "|" + docTitle + "|" + contextSig).toLowerCase(Locale.ROOT);
        if (!forceRegenerate) {
            SpatialMentalModelDto cached = cache.get(cacheKey);
            if (cached != null && cached.getSpatialPrime() != null && hasValidStageVisuals(cached)) {
                log.info("SpatialMentalModelService: Cache hit for '{}'", content);
                return cached;
            }
        }

        try {
            SpatialMentalModelDto dto = callGroq(content, context, docTitle, groqModel);
            if (dto != null) {
                cache.put(cacheKey, dto);
                return dto;
            }
        } catch (Exception e1) {
            log.warn("SpatialMentalModelService: Primary Groq model {} failed: {}", groqModel, e1.getMessage());
            try {
                SpatialMentalModelDto backupDto = callGroq(content, context, docTitle, groqBackupModel);
                if (backupDto != null) {
                    cache.put(cacheKey, backupDto);
                    return backupDto;
                }
            } catch (Exception e2) {
                log.warn("SpatialMentalModelService: Backup Groq model {} failed: {}", groqBackupModel, e2.getMessage());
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

    private SpatialMentalModelDto callGroq(String content, String context, String docTitle, String model) throws Exception {
        ObjectNode reqBody = objectMapper.createObjectNode();
        reqBody.put("model", model);
        reqBody.put("temperature", 0.3);
        reqBody.put("max_tokens", 2800);

        ObjectNode responseFormat = reqBody.putObject("response_format");
        responseFormat.put("type", "json_object");

        String systemPrompt = """
                You are an elite visual CS instructor (like 3Blue1Brown + a clear whiteboard tutor).
                A learner is looking at a specific problem or textbook excerpt and CANNOT picture how the solution works in their head.
                Your job is to create a 5-scene VISUAL MENTAL MOVIE using the problem's OWN numbers/examples so the learner immediately sees the solution click in their mind.

                ### GOLDEN RULES (STRICTLY MANDATORY):
                1. USE THE ACTUAL PROBLEM & CONCRETE NUMBERS:
                   - If the context provides a Sample/Example (e.g., n=3 for Unique BSTs, nums=[1,3,2,4], sellers/buyers, coins, grid), YOU MUST TRACE THAT EXACT EXAMPLE!
                   - Never invent an unrelated grid/water story when the problem is about trees, arrays, sorting, stacks, DP counting, or binary search.
                   - Match the visual diagram directly to the problem structure:
                     * Unique BSTs / Trees / Recursion -> TREE or CARDS showing the actual trees/roots & left/right splits!
                     * Arrays / Pointers / Sliding Window / 1D DP -> ARRAY showing actual array numbers, moved pointers, and updated cells!
                     * 2D Matrix / Grid Paths / 2D DP table -> GRID showing actual cell values and arrows from dependencies!
                     * Stacks / Queues / Knapsack Capacity -> STACK showing items entering/popping or weight filling up!
                     * Binary Search on Answer / Threshold / Equilibrium -> BALANCE showing Left side vs Right side counts at tested values!
                     * Graphs / DAGs / Shortest Paths -> GRAPH showing actual nodes, edges, and active frontier!
                     * Intervals / Meeting Rooms / Scheduling / Concurrency -> TIMELINE showing proportionally scaled bars, lanes, and sweep-line markers!
                     * Multi-structure problems (Dijkstra: Graph + Heap/Dist array, LRU Cache: HashMap + List, Topological Sort: Graph + In-degrees, Backtracking: Board + Choice Tree) -> COMPOSITE splitting BOTH structures side-by-side in the same scene!
                2. ZERO CODE SYNTAX IN STEPS 1 & 2 (PLAIN HUMAN LANGUAGE ONLY):
                   - NEVER write variable/code notation like `dp[i][j]`, `nums[k]`, `O(N)`, `10^9+7`, `for loop`, or `modulo` inside `instruction`, `title`, or `mentalCue`.
                   - Explain the physical idea: e.g., "Try putting 2 at the top of the tree. Smaller number 1 goes on the left (1 shape), larger number 3 goes on the right (1 shape). Multiply left shapes × right shapes = 1 × 1 = 1 tree."
                3. ZERO FANTASY OR SCI-FI CLICHES:
                   - NEVER say "abyss", "stone staircases", "celestial spheres", "golden seeds", "dark space", "glowing energy", or "mystical".
                   - Keep it grounded, crisp, and concrete like sketching on a whiteboard.
                4. EVERY SINGLE ONE OF THE 5 SCENES MUST INCLUDE A `visualFrame` THAT EVOLVES STEP BY STEP:
                   - Scene 1 (`SETUP`): Show the starting input/problem state clearly.
                   - Scene 2 (`FIRST_STEP`): Show the very first concrete choice/move on the sample.
                   - Scene 3 (`CORE_MECHANIC`): Show the key trick/comparison/reuse happening mid-way with exact numbers.
                   - Scene 4 (`RESOLUTION`): Show the final step arriving at the exact sample answer!
                   - Scene 5 (`KEY_TAKEAWAY`): Show the clean summary pattern/table so the learner can reconstruct the algorithm for any input.
                   - TOOLTIP REASONS: Whenever an element has `state` other than `"normal"` (especially in `ARRAY`, `GRID`, `TREE`, `GRAPH`, `STACK`, or `TIMELINE`), include a short `"reason"` field (6-14 words in plain English) explaining WHY that specific index, cell, node, or bar is highlighted right now.

                ### SUPPORTED `visualFrame` SCHEMAS (PICK THE BEST `kind` PER SCENE):
                1. `"kind": "ARRAY"`:
                   { "kind": "ARRAY", "caption": "...", "cells": [{"label":"idx 0","value":"2","state":"normal|start|active|match|goal|blocked|dim","reason":"why highlighted"}], "pointers": [{"index":0,"name":"L","color":"#38BDF8"}], "windowRange": [1,3], "arcs": [{"from":0,"to":3,"label":"swap"}], "formula": "2 + 22 = 24 > 18" }
                2. `"kind": "GRID"`:
                   { "kind": "GRID", "caption": "...", "rowHeaders": ["r0","r1"], "colHeaders": ["c0","c1"], "rows": [[{"value":"1","state":"start","reason":"..."},{"value":"1","state":"active","reason":"..."}],[{"value":"1","state":"normal"},{"value":"X","state":"blocked","reason":"obstacle"}]], "arrows": [{"from":[0,1],"to":[1,1],"label":"1"}], "formula": "Top(1) + Left(0) = 1" }
                3. `"kind": "TREE"`:
                   { "kind": "TREE", "caption": "...", "nodes": [{"id":"n1","label":"2","sublabel":"root","x":50,"y":22,"state":"active","reason":"current root candidate"},{"id":"n2","label":"1","sublabel":"1 way","x":25,"y":70,"state":"match"},{"id":"n3","label":"3","sublabel":"1 way","x":75,"y":70,"state":"goal"}], "edges": [{"from":"n1","to":"n2","label":"<2","state":"active"}], "formula": "1 left x 1 right = 1 tree" }
                   (Note: x and y are percentages 10..90 inside the diagram!)
                4. `"kind": "GRAPH"`:
                   { "kind": "GRAPH", "caption": "...", "nodes": [{"id":"0","label":"0","sublabel":"start","x":18,"y":50,"state":"start","reason":"starting source node"}], "edges": [{"from":"0","to":"1","directed":true,"label":"","state":"active"}], "formula": "..." }
                5. `"kind": "STACK"`:
                   { "kind": "STACK", "caption": "...", "items": [{"label":"30","state":"match","reason":"kept because 30 > 25"}], "incoming": {"label":"25","state":"active","reason":"entering candidate"}, "rejected": [{"label":"20","reason":"20 < 25 popped"}], "capacity": {"used":25,"total":30,"unit":""}, "formula": "30 > 25 -> stack [30, 25]" }
                6. `"kind": "BALANCE"`:
                   { "kind": "BALANCE", "caption": "...", "leftTitle": "Sellers <= 110", "leftItems": ["90","110"], "leftCount": 2, "rightTitle": "Buyers >= 110", "rightItems": ["120","10000"], "rightCount": 2, "markerLabel": "Price X = 110", "passed": true, "formula": "2 >= 2 (Valid!)" }
                7. `"kind": "CARDS"`:
                   { "kind": "CARDS", "caption": "...", "cards": [{"title":"Root 1 (2 trees)","items":["1->2->3","1->3<-2"],"state":"active"},{"title":"Root 2 (1 tree)","items":["1<-2->3"],"state":"match"}], "formula": "2 + 1 + 2 = 5 trees" }
                8. `"kind": "TIMELINE"`:
                   { "kind": "TIMELINE", "caption": "...", "min": 0, "max": 10, "unit": "", "laneLabels": ["Room 1","Room 2"], "bars": [{"label":"[1, 5]","start":1,"end":5,"lane":0,"state":"match","sublabel":"fits Room 1"},{"label":"[2, 6]","start":2,"end":6,"lane":1,"state":"active","sublabel":"overlap -> Room 2"}], "markers": [{"at":2,"label":"t=2: 2 overlaps","color":"#F59E0B"}], "formula": "Need 2 rooms" }
                9. `"kind": "COMPOSITE"` (side-by-side split view for complex problems combining 2 structures — do NOT nest COMPOSITE inside COMPOSITE):
                   { "kind": "COMPOSITE", "caption": "...", "layout": "split", "frames": [ { "kind": "GRAPH", "caption": "Road Network", ... }, { "kind": "ARRAY", "caption": "Shortest Distances / Heap", ... } ], "formula": "Relax edge A->B: 4 < inf" }

                ### STRICT OUTPUT JSON FORMAT:
                {
                  "topic": "<Problem / Pattern Title>",
                  "archetype": "<ARRAY_TRACK | STACK_VERTICAL | TREE_HIERARCHY | GRID_MATRIX | GRAPH_NETWORK | CONCURRENCY_PIPELINE>",
                  "spatialPrime": {
                    "visualAnchor": "<1 crisp sentence describing what to picture on a whiteboard>",
                    "geometrySummary": "<Short label of the shape/structure>",
                    "targetOrConstraint": "<Exact goal in plain English>",
                    "components": [
                      { "name": "<Role>", "symbol": "<Short tag>", "initialPosition": "<Where it starts>", "color": "#38BDF8" }
                    ],
                    "initialElements": ["..."]
                  },
                  "audioScript": {
                    "intro": "<1 friendly sentence inviting the learner to picture the sample input>",
                    "stages": [
                      {
                        "phase": "ORIENTATION",
                        "title": "<Short 3-6 word scene title>",
                        "actionHighlight": "<3-6 word result badge, e.g. 'Input: [1, 2, 3]'>",
                        "instruction": "<2-3 crystal-clear everyday sentences describing what happens in this frame>",
                        "mentalCue": "<1 short takeaway: 'Picture / Why this works: ...'>",
                        "durationSeconds": 8,
                        "visualFrame": { "kind": "...", "caption": "...", ... }
                      }
                    ],
                    "fullNarrationText": ""
                  },
                  "realityProbe": {
                    "question": "<Sharp question testing whether the learner actually saw why the core rule works>",
                    "options": ["<Correct>", "<Wrong 1>", "<Wrong 2>", "<Wrong 3>"],
                    "correctOptionIndex": 0,
                    "explanation": "<Clear plain-English explanation referencing the concrete numbers>"
                  },
                  "codeBridge": {
                    "invariantSummary": "<Exact state transition / formula connecting the visual to code>",
                    "timeComplexity": "<e.g. O(N^2)>",
                    "spaceComplexity": "<e.g. O(N)>",
                    "starterSnippet": "<Clean 6-14 line code implementation>"
                  }
                }
                """;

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
                5. Leave `fullNarrationText` empty "" (the server builds it automatically).
                """,
                docTitle != null && !docTitle.isBlank() ? docTitle : "Algorithms & Data Structures",
                content,
                context != null && !context.isBlank() ? context : content
        );

        ArrayNode messages = reqBody.putArray("messages");
        messages.addObject().put("role", "system").put("content", systemPrompt);
        messages.addObject().put("role", "user").put("content", userPrompt);

        String requestJson = objectMapper.writeValueAsString(reqBody);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(groqApiUrl))
                .timeout(Duration.ofSeconds(groqTimeoutSeconds > 0 ? groqTimeoutSeconds : 30))
                .header("Authorization", "Bearer " + groqApiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", "BuildStackLab-SpatialMemory/2.0")
                .POST(HttpRequest.BodyPublishers.ofString(requestJson, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() != 200) {
            throw new RuntimeException("HTTP " + response.statusCode() + ": " + response.body());
        }

        JsonNode root = objectMapper.readTree(response.body());
        JsonNode choices = root.get("choices");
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
                    SpatialStageDto fallbackStage = fbStages.get(Math.min(i, fbStages.size() - 1));
                    st.setVisualFrame(fallbackStage.getVisualFrame());
                }
                if (st.getTitle() == null || st.getTitle().isBlank()) {
                    st.setTitle(st.getActionHighlight() != null && !st.getActionHighlight().isBlank()
                            ? st.getActionHighlight()
                            : "Step " + (i + 1));
                }
            }

            if (dto.getAudioScript().getFullNarrationText() == null || dto.getAudioScript().getFullNarrationText().isBlank()) {
                StringBuilder sb = new StringBuilder();
                if (dto.getAudioScript().getIntro() != null && !dto.getAudioScript().getIntro().isBlank()) {
                    sb.append(dto.getAudioScript().getIntro().trim()).append(" ");
                }
                for (SpatialStageDto stage : stages) {
                    if (stage.getInstruction() != null && !stage.getInstruction().isBlank()) {
                        sb.append(stage.getInstruction().trim()).append(" ");
                    }
                }
                dto.getAudioScript().setFullNarrationText(sb.toString().trim());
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

        if ((lower.contains("unique") && (lower.contains("bst") || lower.contains("binary search tree"))) || lower.contains("catalan")) {
            return createUniqueBstFallback();
        } else if (lower.contains("interval") || lower.contains("meeting") || lower.contains("schedule") || lower.contains("overlap")) {
            return createIntervalTimelineFallback();
        } else if (lower.contains("dijkstra") || lower.contains("shortest path") || lower.contains("topological") || lower.contains("lru") || lower.contains("cache")) {
            return createCompositeGraphHeapFallback();
        } else if (lower.contains("digit") || lower.contains("n-digit") || (lower.contains("sum") && lower.contains("count") && !lower.contains("coin"))) {
            return createDigitDpFallback();
        } else if (lower.contains("coin") || lower.contains("amount")) {
            return createCoinChangeFallback();
        } else if (lower.contains("knapsack") || lower.contains("subset sum") || lower.contains("target sum")) {
            return createKnapsackFallback();
        } else if (lower.contains("graph") || lower.contains("dag") || lower.contains("all paths")) {
            return createGraphFallback();
        } else if (lower.contains("grid") || lower.contains("matrix") || lower.contains("path") || lower.contains("obstacle") || lower.contains("robot") || lower.contains("maze")) {
            return createGridMatrixFallback();
        } else if (lower.contains("stack") || lower.contains("monotonic")) {
            return createStackFallback();
        } else if (lower.contains("tree") || lower.contains("bst") || lower.contains("binary search tree")) {
            return createTreeFallback();
        } else if (lower.contains("seller") || lower.contains("buyer") || lower.contains("invisible hand") || lower.contains("equilibrium")) {
            return createBalanceSearchFallback();
        } else if (lower.contains("window") || lower.contains("sliding")) {
            return createSlidingWindowFallback();
        } else {
            return createTwoPointerFallback();
        }
    }

    // ==================== STRUCTURED FRAME JSON HELPERS ====================

    private ObjectNode frame(String kind, String caption, String formula) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("kind", kind);
        node.put("caption", caption);
        if (formula != null && !formula.isBlank()) {
            node.put("formula", formula);
        }
        return node;
    }

    private ObjectNode arrayFrame(String caption, String formula, List<String[]> cells, List<Object[]> pointers, int[] windowRange, List<Object[]> arcs) {
        ObjectNode f = frame("ARRAY", caption, formula);
        ArrayNode cArr = f.putArray("cells");
        for (String[] cell : cells) {
            ObjectNode c = cArr.addObject();
            c.put("label", cell[0]);
            c.put("value", cell[1]);
            c.put("state", cell[2]);
            if (cell.length > 3 && cell[3] != null && !cell[3].isBlank()) {
                c.put("reason", cell[3]);
            }
        }
        if (pointers != null && !pointers.isEmpty()) {
            ArrayNode pArr = f.putArray("pointers");
            for (Object[] p : pointers) {
                ObjectNode pn = pArr.addObject();
                pn.put("index", (Integer) p[0]);
                pn.put("name", (String) p[1]);
                pn.put("color", (String) p[2]);
            }
        }
        if (windowRange != null && windowRange.length == 2) {
            ArrayNode w = f.putArray("windowRange");
            w.add(windowRange[0]);
            w.add(windowRange[1]);
        }
        if (arcs != null && !arcs.isEmpty()) {
            ArrayNode aArr = f.putArray("arcs");
            for (Object[] a : arcs) {
                ObjectNode an = aArr.addObject();
                an.put("from", (Integer) a[0]);
                an.put("to", (Integer) a[1]);
                an.put("label", (String) a[2]);
            }
        }
        return f;
    }

    private ObjectNode gridFrame(String caption, String formula, List<String> rowHeaders, List<String> colHeaders, String[][][] rows, List<Object[]> arrows) {
        ObjectNode f = frame("GRID", caption, formula);
        ArrayNode rh = f.putArray("rowHeaders");
        rowHeaders.forEach(rh::add);
        ArrayNode ch = f.putArray("colHeaders");
        colHeaders.forEach(ch::add);
        ArrayNode rArr = f.putArray("rows");
        for (String[][] row : rows) {
            ArrayNode rowNode = rArr.addArray();
            for (String[] cell : row) {
                ObjectNode cn = rowNode.addObject();
                cn.put("value", cell[0]);
                cn.put("state", cell[1]);
            }
        }
        if (arrows != null && !arrows.isEmpty()) {
            ArrayNode aArr = f.putArray("arrows");
            for (Object[] arr : arrows) {
                ObjectNode an = aArr.addObject();
                ArrayNode from = an.putArray("from");
                from.add((Integer) arr[0]);
                from.add((Integer) arr[1]);
                ArrayNode to = an.putArray("to");
                to.add((Integer) arr[2]);
                to.add((Integer) arr[3]);
                an.put("label", (String) arr[4]);
            }
        }
        return f;
    }

    private ObjectNode nodeGraphFrame(String kind, String caption, String formula, List<Object[]> nodes, List<Object[]> edges) {
        ObjectNode f = frame(kind, caption, formula);
        ArrayNode nArr = f.putArray("nodes");
        for (Object[] n : nodes) {
            ObjectNode nn = nArr.addObject();
            nn.put("id", (String) n[0]);
            nn.put("label", (String) n[1]);
            nn.put("sublabel", (String) n[2]);
            nn.put("x", (Integer) n[3]);
            nn.put("y", (Integer) n[4]);
            nn.put("state", (String) n[5]);
        }
        ArrayNode eArr = f.putArray("edges");
        for (Object[] e : edges) {
            ObjectNode en = eArr.addObject();
            en.put("from", (String) e[0]);
            en.put("to", (String) e[1]);
            en.put("label", (String) e[2]);
            en.put("state", (String) e[3]);
            en.put("directed", (Boolean) e[4]);
        }
        return f;
    }

    private ObjectNode cardsFrame(String caption, String formula, List<Object[]> cards) {
        ObjectNode f = frame("CARDS", caption, formula);
        ArrayNode cArr = f.putArray("cards");
        for (Object[] card : cards) {
            ObjectNode cn = cArr.addObject();
            cn.put("title", (String) card[0]);
            ArrayNode items = cn.putArray("items");
            @SuppressWarnings("unchecked")
            List<String> list = (List<String>) card[1];
            list.forEach(items::add);
            cn.put("state", (String) card[2]);
        }
        return f;
    }

    private ObjectNode stackFrame(String caption, String formula, List<String[]> items, String[] incoming, List<String[]> rejected, int used, int total, String unit) {
        ObjectNode f = frame("STACK", caption, formula);
        ArrayNode iArr = f.putArray("items");
        for (String[] it : items) {
            ObjectNode in = iArr.addObject();
            in.put("label", it[0]);
            in.put("state", it[1]);
        }
        if (incoming != null) {
            ObjectNode inc = f.putObject("incoming");
            inc.put("label", incoming[0]);
            inc.put("state", incoming[1]);
        }
        if (rejected != null && !rejected.isEmpty()) {
            ArrayNode rArr = f.putArray("rejected");
            for (String[] r : rejected) {
                ObjectNode rn = rArr.addObject();
                rn.put("label", r[0]);
                rn.put("reason", r[1]);
            }
        }
        if (total > 0) {
            ObjectNode cap = f.putObject("capacity");
            cap.put("used", used);
            cap.put("total", total);
            cap.put("unit", unit);
        }
        return f;
    }

    private ObjectNode balanceFrame(String caption, String formula, String leftTitle, List<String> leftItems, int leftCount,
                                    String rightTitle, List<String> rightItems, int rightCount, String markerLabel, boolean passed) {
        ObjectNode f = frame("BALANCE", caption, formula);
        f.put("leftTitle", leftTitle);
        ArrayNode li = f.putArray("leftItems");
        leftItems.forEach(li::add);
        f.put("leftCount", leftCount);
        f.put("rightTitle", rightTitle);
        ArrayNode ri = f.putArray("rightItems");
        rightItems.forEach(ri::add);
        f.put("rightCount", rightCount);
        f.put("markerLabel", markerLabel);
        f.put("passed", passed);
        return f;
    }

    private ObjectNode timelineFrame(String caption, String formula, Double min, Double max, String unit,
                                     List<String> laneLabels, List<Object[]> bars, List<Object[]> markers) {
        ObjectNode f = frame("TIMELINE", caption, formula);
        if (min != null) f.put("min", min);
        if (max != null) f.put("max", max);
        if (unit != null && !unit.isBlank()) f.put("unit", unit);
        if (laneLabels != null && !laneLabels.isEmpty()) {
            ArrayNode ll = f.putArray("laneLabels");
            laneLabels.forEach(ll::add);
        }
        ArrayNode bArr = f.putArray("bars");
        if (bars != null) {
            for (Object[] b : bars) {
                ObjectNode bn = bArr.addObject();
                bn.put("label", (String) b[0]);
                bn.put("start", ((Number) b[1]).doubleValue());
                bn.put("end", ((Number) b[2]).doubleValue());
                if (b[3] != null) bn.put("lane", ((Number) b[3]).intValue());
                bn.put("state", (String) b[4]);
                if (b.length > 5 && b[5] != null) bn.put("sublabel", (String) b[5]);
            }
        }
        if (markers != null && !markers.isEmpty()) {
            ArrayNode mArr = f.putArray("markers");
            for (Object[] m : markers) {
                ObjectNode mn = mArr.addObject();
                mn.put("at", ((Number) m[0]).doubleValue());
                mn.put("label", (String) m[1]);
                if (m.length > 2 && m[2] != null) mn.put("color", (String) m[2]);
            }
        }
        return f;
    }

    private ObjectNode compositeFrame(String caption, String formula, String layout, List<ObjectNode> frames) {
        ObjectNode f = frame("COMPOSITE", caption, formula);
        f.put("layout", layout != null ? layout : "split");
        ArrayNode fArr = f.putArray("frames");
        if (frames != null) {
            frames.forEach(fArr::add);
        }
        return f;
    }

    private SpatialStageDto stage(String phase, String title, String actionHighlight, String instruction, String mentalCue, int seconds, ObjectNode visualFrame) {
        return new SpatialStageDto(phase, title, instruction, mentalCue, seconds, actionHighlight, visualFrame);
    }

    // ==================== FALLBACK LIBRARY (WITH PER-STAGE VISUAL FRAMES) ====================

    private SpatialMentalModelDto createUniqueBstFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "Three sorted number cards [1, 2, 3] on a desk. Choosing any card as the top root splits smaller cards to its left and larger cards to its right.",
                "Binary Search Tree root-splitting combinations for n = 3.",
                "Count every distinct BST shape you can build from numbers 1, 2, and 3.",
                List.of(
                        new SpatialComponentDto("Root Choice", "Root", "Top of the tree", "#38BDF8"),
                        new SpatialComponentDto("Left Subtree", "L", "All keys smaller than Root", "#F59E0B"),
                        new SpatialComponentDto("Right Subtree", "R", "All keys larger than Root", "#10B981")
                ),
                List.of("n=0 -> 1", "n=1 -> 1", "n=2 -> 2", "n=3 -> 5")
        );
        prime.setSvgVisual(buildArchetypeSvg("Number of Unique Binary Search Trees", "TREE_HIERARCHY", "Root splits keys into Left × Right"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Line Up the Keys [1, 2, 3]", "3 keys to arrange",
                        "Imagine placing three numbered cards — 1, 2, and 3 — on a desk. To build a Binary Search Tree, you must pick ONE card to sit at the very top (the root). Every smaller card goes into a group on the left, and every larger card goes into a group on the right.",
                        "Because numbers are sorted, picking the root completely decides how many cards go left vs. right.",
                        8,
                        arrayFrame("Sorted keys [1, 2, 3] — each one can be picked as the root", "Total trees = (Root 1) + (Root 2) + (Root 3)",
                                List.of(new String[]{"key", "1", "start"}, new String[]{"key", "2", "active"}, new String[]{"key", "3", "goal"}),
                                List.of(new Object[]{0, "Try?", "#38BDF8"}, new Object[]{1, "Try?", "#F59E0B"}, new Object[]{2, "Try?", "#10B981"}),
                                null, null)),
                stage("FIRST_EVALUATION", "Try 1 at the Top (Root = 1)", "0 left × 2 right = 2 trees",
                        "Put card 1 at the top. Zero cards are smaller than 1 (1 empty left side), and two cards {2, 3} go to the right. Two cards {2, 3} can form 2 different shapes: 2 over 3, or 3 over 2. Multiply left × right: 1 × 2 = 2 trees.",
                        "Two nodes always make 2 shapes regardless of whether they are {1,2} or {2,3}.",
                        9,
                        nodeGraphFrame("TREE", "Root = 1 leaves {2, 3} on the right (2 possible shapes)", "1 (left empty) × 2 (right shapes) = 2 trees",
                                List.of(
                                        new Object[]{"r", "1", "root", 38, 22, "start"},
                                        new Object[]{"e", "∅", "1 empty way", 18, 68, "dim"},
                                        new Object[]{"rg", "2, 3", "2 shapes", 64, 68, "goal"}
                                ),
                                List.of(
                                        new Object[]{"r", "e", "0 keys", "dim", false},
                                        new Object[]{"r", "rg", "2 keys", "active", false}
                                ))),
                stage("THE_MOVEMENT", "Try 2 at the Top (Root = 2)", "1 left × 1 right = 1 tree",
                        "Now swap card 2 to the top. Card 1 goes to the left (only 1 shape possible), and card 3 goes to the right (only 1 shape possible). Every left shape pairs with every right shape: 1 × 1 = 1 symmetric tree.",
                        "Independent choices multiply: every left layout combines with every right layout.",
                        9,
                        nodeGraphFrame("TREE", "Root = 2 balances 1 key on left and 1 key on right", "1 (left shape) × 1 (right shape) = 1 tree",
                                List.of(
                                        new Object[]{"r", "2", "root", 50, 22, "active"},
                                        new Object[]{"l", "1", "1 key (1 way)", 28, 70, "match"},
                                        new Object[]{"ri", "3", "1 key (1 way)", 72, 70, "goal"}
                                ),
                                List.of(
                                        new Object[]{"r", "l", "< 2", "active", false},
                                        new Object[]{"r", "ri", "> 2", "active", false}
                                ))),
                stage("THE_SNAP", "Try 3 at the Top & Add All 3 Cases", "2 + 1 + 2 = 5 trees!",
                        "Finally put card 3 at the top: {1, 2} go left (2 shapes) and zero cards go right (1 empty way), giving 2 × 1 = 2 more trees. Adding all three root choices together gives 2 + 1 + 2 = 5 unique trees!",
                        "Each root produces completely distinct trees, so we simply add the counts from each root.",
                        10,
                        cardsFrame("All 5 distinct BST shapes grouped by which number sits at the root", "Total for n=3: 2 + 1 + 2 = 5 unique BSTs",
                                List.of(
                                        new Object[]{"Root = 1 (2 trees)", List.of("1 -> 2 -> 3", "1 -> 3 -> 2"), "start"},
                                        new Object[]{"Root = 2 (1 tree)", List.of("1 <- 2 -> 3"), "match"},
                                        new Object[]{"Root = 3 (2 trees)", List.of("3 -> 1 -> 2", "3 -> 2 -> 1"), "goal"}
                                ))),
                stage("INVARIANT_TAKEAWAY", "Reuse Smaller Counts for Any Size n", "Table: [1, 1, 2, 5, 14]",
                        "Notice we never cared what the actual numbers were — only HOW MANY numbers fell on the left vs. right! Once you save the answer for 0, 1, and 2 keys, finding n = 3 (or n = 4 = 14) is just multiplying and adding earlier table slots.",
                        "Any size n only depends on how many cards sit left (0..n-1) and right (n-1..0).",
                        8,
                        arrayFrame("Saved tree counts by size (Catalan numbers)", "count[3] = (1×2) + (1×1) + (2×1) = 5",
                                List.of(
                                        new String[]{"n=0", "1", "dim"},
                                        new String[]{"n=1", "1", "normal"},
                                        new String[]{"n=2", "2", "match"},
                                        new String[]{"n=3", "5", "goal"},
                                        new String[]{"n=4", "14", "dim"}
                                ),
                                List.<Object[]>of(new Object[]{3, "n=3", "#10B981"}),
                                null, null))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture three sorted number cards [1, 2, 3] on a desk. Watch how picking the top root splits them.",
                stages,
                buildNarrationFromStages("Picture three sorted number cards [1, 2, 3] on a desk.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "For keys [1, 2, 3, 4], if you place 2 at the root, why do you multiply count(1) × count(2)?",
                List.of(
                        "Because 1 key sits on the left and 2 keys sit on the right, and every left tree shape pairs with every right tree shape",
                        "Because 2 × 1 equals 2 nodes total",
                        "Because binary search trees always have equal height on both sides",
                        "Because root 2 can appear twice in the same tree"
                ),
                0,
                "With 2 as root, {1} goes left (count of size 1) and {3,4} goes right (count of size 2). Because left and right choices are independent, total combinations equal leftCount × rightCount."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "dp[nodes] += dp[leftCount] * dp[nodes - 1 - leftCount];",
                "O(N^2)",
                "O(N)",
                """
                public int numTrees(int n) {
                    long[] dp = new long[n + 1];
                    long MOD = 1_000_000_007L;
                    dp[0] = 1;
                    dp[1] = 1;
                    for (int nodes = 2; nodes <= n; nodes++) {
                        for (int root = 1; root <= nodes; root++) {
                            dp[nodes] = (dp[nodes] + dp[root - 1] * dp[nodes - root]) % MOD;
                        }
                    }
                    return (int) dp[n];
                }
                """
        );

        return new SpatialMentalModelDto("Unique Binary Search Trees (Root Splitting)", "TREE_HIERARCHY", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createKnapsackFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A small backpack with capacity 7 and items with weights & values. Each item is a binary choice: pack it or skip it.",
                "2D choice table tracking best value per item count and backpack weight.",
                "Pack items without exceeding capacity 7 while maximizing total value.",
                List.of(
                        new SpatialComponentDto("Backpack Capacity", "W = 7", "Weight slots 0..7", "#38BDF8"),
                        new SpatialComponentDto("Best Packed Value", "Val", "Max value at each weight", "#10B981")
                ),
                List.of("(wt=1,val=1)", "(wt=3,val=4)", "(wt=4,val=5)")
        );
        prime.setSvgVisual(buildArchetypeSvg("0/1 Knapsack Optimization", "GRID_MATRIX", "Best = max(Skip item, Take item + remaining capacity)"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Empty Backpack of Capacity 7", "Capacity W = 7",
                        "Picture an empty backpack that holds at most 7 kg, and a row of 3 items: (1 kg, $1), (3 kg, $4), and (4 kg, $5). With 0 items considered, every weight limit from 0 to 7 gives $0.",
                        "Start with an empty bag row where every weight limit holds value 0.",
                        8,
                        arrayFrame("Best value achievable with 0 items across weights 0..7", "Empty bag: all weight slots = $0",
                                List.of(
                                        new String[]{"w=0", "0", "start"}, new String[]{"w=1", "0", "normal"},
                                        new String[]{"w=3", "0", "normal"}, new String[]{"w=4", "0", "normal"},
                                        new String[]{"w=7", "0", "dim"}
                                ),
                                null, null, null)),
                stage("FIRST_EVALUATION", "Consider Item 1 (1 kg, $1) & Item 2 (3 kg, $4)", "At w=4: $1 + $4 = $5",
                        "First item (1 kg, $1) fits into any slot >= 1, giving $1. When item 2 (3 kg, $4) arrives, at weight 4 we compare: skip item 2 ($1) vs. pack item 2 ($4) plus best value for leftover 1 kg ($1) = $5!",
                        "Packing an item leaves (W - weight) kg behind — just read the best earlier answer for that leftover weight.",
                        9,
                        arrayFrame("After items (1kg,$1) and (3kg,$4): w=4 combines $4 + leftover w=1 ($1)", "Take(3kg) at w=4: 4 + best[1] = 4 + 1 = $5",
                                List.of(
                                        new String[]{"w=0", "0", "normal"}, new String[]{"w=1", "1", "match"},
                                        new String[]{"w=2", "1", "normal"}, new String[]{"w=3", "4", "active"},
                                        new String[]{"w=4", "5", "goal"}
                                ),
                                List.of(new Object[]{1, "leftover", "#F59E0B"}, new Object[]{4, "w=4", "#10B981"}),
                                null, List.<Object[]>of(new Object[]{1, 4, "+3kg ($4)"}))),
                stage("THE_MOVEMENT", "Consider Item 3 (4 kg, $5) at Weight 7", "At w=7: $5 + $4 = $9",
                        "Now item 3 (4 kg, $5) arrives. Look at capacity 7 kg: if you skip it, you keep $5. If you pack it ($5), 7 - 4 = 3 kg remain free — and weight 3 already holds $4 from item 2! Together: $5 + $4 = $9.",
                        "You never need to re-try every subset; leftover capacity 3 already stores its best answer.",
                        10,
                        stackFrame("Backpack holds (4kg,$5) + (3kg,$4) = 7 kg total for $9", "max(Skip=$5, Pack=$5 + best[7-4]=$4) = $9",
                                List.of(new String[]{"Item 2: 3kg ($4)", "match"}, new String[]{"Item 3: 4kg ($5)", "goal"}),
                                null,
                                List.<String[]>of(new String[]{"Item 1: 1kg ($1)", "Skipped to save weight"}),
                                7, 7, "kg")),
                stage("THE_SNAP", "Why Loop Weight Backwards in 1D?", "Backward loop protects 0/1 rule",
                        "When keeping only a single row of weight slots in memory, update from 7 down to the item's weight. Reading from the left then reads the PREVIOUS item's clean value instead of accidentally packing the same item twice!",
                        "Going right-to-left ensures each item is used at most once.",
                        9,
                        arrayFrame("Updating right-to-left (7 -> 4) reads unmodified left slots", "7 reads slot 3 from previous round -> $9",
                                List.of(
                                        new String[]{"w=0", "0", "normal"}, new String[]{"w=3", "4", "match"},
                                        new String[]{"w=4", "5", "normal"}, new String[]{"w=7", "9", "goal"}
                                ),
                                List.of(new Object[]{1, "read clean", "#38BDF8"}, new Object[]{3, "write", "#10B981"}),
                                null, List.<Object[]>of(new Object[]{1, 3, "add 4kg"}))),
                stage("INVARIANT_TAKEAWAY", "Always Compare Skip vs. Take + Leftover", "max(skip, val + best[w - wt])",
                        "Every 0/1 Knapsack step is a two-way balance check: keep the previous best at this weight, or drop this item in and look up the best value for the remaining free space.",
                        "Decision at every slot: keep old best vs. pack item + leftover best.",
                        8,
                        balanceFrame("Every item faces a simple 2-way comparison at capacity w=7", "Best = max(Skip = 5, Take = 9) = $9",
                                "Option A: Skip Item 3", List.of("Keep Item 1 + Item 2", "Total = $5"), 5,
                                "Option B: Pack Item 3", List.of("Item 3 ($5)", "+ Best of leftover 3kg ($4)"), 9,
                                "Winner: $9", true))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture a backpack with a 7 kg limit and three items on a table.",
                stages,
                buildNarrationFromStages("Picture a backpack with a 7 kg limit.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When using a single 1D array for 0/1 Knapsack, why must capacity loop backwards from W down to itemWeight?",
                List.of(
                        "So that reading slot (w - wt) still gives the previous item's value and prevents reusing the current item",
                        "Because items must always be sorted from heaviest to lightest",
                        "Because capacity 0 cannot hold any item",
                        "Because backwards loops run faster in Java"
                ),
                0,
                "Updating right-to-left guarantees slot (w - wt) has not yet been updated for the current item, enforcing the 0/1 once-only rule."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "dp[w] = Math.max(dp[w], val[i] + dp[w - wt[i]]); // loop w from W down to wt[i]",
                "O(N * W)",
                "O(W)",
                """
                public int knapsack01(int[] wt, int[] val, int W) {
                    int[] dp = new int[W + 1];
                    for (int i = 0; i < wt.length; i++) {
                        for (int w = W; w >= wt[i]; w--) {
                            dp[w] = Math.max(dp[w], val[i] + dp[w - wt[i]]);
                        }
                    }
                    return dp[W];
                }
                """
        );

        return new SpatialMentalModelDto("0/1 Knapsack (Skip vs. Pack)", "GRID_MATRIX", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createBalanceSearchFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A price slider X moving across a line, with sellers entering on the left and buyers dropping out on the right.",
                "Two opposing groups: sellers rise with X, buyers fall with X.",
                "Find the smallest price X where Sellers(X) >= Buyers(X).",
                List.of(
                        new SpatialComponentDto("Willing Sellers", "A <= X", "Grows as X rises", "#38BDF8"),
                        new SpatialComponentDto("Willing Buyers", "B >= X", "Shrinks as X rises", "#F472B6")
                ),
                List.of("Sellers: [90, 110, 120]", "Buyers: [80, 100, 120, 10000]")
        );
        prime.setSvgVisual(buildArchetypeSvg("Binary Search on Market Price", "ARRAY_TRACK", "Find minimum X where Sellers(X) >= Buyers(X)"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Two Groups Facing Price X", "Sellers [90,110,120] vs Buyers [80,100,120,10000]",
                        "Imagine a market price tag X. Sellers agree whenever X is at least their minimum (90, 110, 120). Buyers agree whenever X is at most their budget (80, 100, 120, 10000).",
                        "Higher price attracts more sellers and scares away low-budget buyers.",
                        8,
                        balanceFrame("At low price X = 90: only 1 seller agrees, while 3 buyers want apples", "1 seller < 3 buyers -> Price too low!",
                                "Sellers <= 90", List.of("90"), 1,
                                "Buyers >= 90", List.of("100", "120", "10000"), 3,
                                "Price X = 90", false)),
                stage("FIRST_EVALUATION", "Test Too Low: Price X = 109", "1 seller vs 2 buyers (Fails)",
                        "Try X = 109. Only the 90-yen seller agrees (1 seller), while two buyers (120 and 10000) still want apples (2 buyers). Since 1 < 2, X = 109 is too cheap — every smaller price also fails!",
                        "If a price fails, throw away everything at or below it and move the search right.",
                        9,
                        balanceFrame("At X = 109: seller 110 is still out, 1 < 2 fails", "Discard all X <= 109",
                                "Sellers <= 109", List.of("90"), 1,
                                "Buyers >= 109", List.of("120", "10000"), 2,
                                "Price X = 109", false)),
                stage("THE_MOVEMENT", "Jump to Equilibrium: Price X = 110", "2 sellers vs 2 buyers (Valid!)",
                        "Bump price by 1 yen to X = 110. Now the 110-yen seller enters the market! Sellers = {90, 110} (2 people) and Buyers = {120, 10000} (2 people). 2 >= 2 holds!",
                        "At X = 110, sellers catch up to buyers for the very first time.",
                        9,
                        balanceFrame("At X = 110: seller 110 joins -> 2 sellers meet 2 buyers", "2 >= 2 (First valid price!)",
                                "Sellers <= 110", List.of("90", "110"), 2,
                                "Buyers >= 110", List.of("120", "10000"), 2,
                                "Price X = 110", true)),
                stage("THE_SNAP", "Check What Happens Above 110", "All X >= 110 stay valid",
                        "Any higher price (120, 500, 10001) only keeps or adds sellers while keeping or shrinking buyers. Because valid prices form False...False, True...True, Binary Search locks right onto the boundary X = 110!",
                        "Watch the zero-buyer ceiling too: max(Buyers)+1 always leaves 0 buyers, so a solution always exists.",
                        9,
                        arrayFrame("Feasibility flips monotonically from False to True at X = 110", "Binary Search halves [1 .. max(B)+1] in ~30 checks",
                                List.of(
                                        new String[]{"X=90", "F", "blocked"}, new String[]{"X=100", "F", "blocked"},
                                        new String[]{"X=109", "F", "blocked"}, new String[]{"X=110", "T (2>=2)", "goal"},
                                        new String[]{"X=120", "T", "match"}
                                ),
                                List.<Object[]>of(new Object[]{3, "Min X*", "#10B981"}),
                                null, null)),
                stage("INVARIANT_TAKEAWAY", "Binary Search Any Monotonic Switch", "False -> True boundary = Answer",
                        "Whenever raising X pushes one count up and the other down, the condition flips from False to True exactly once. Binary search on the answer range finds that exact threshold in 30 steps.",
                        "Monotonic condition = Binary Search on the answer!",
                        8,
                        balanceFrame("Minimum Equilibrium Locked at X* = 110", "Answer = 110",
                                "Final Sellers", List.of("90", "110"), 2,
                                "Final Buyers", List.of("120", "10000"), 2,
                                "Equilibrium X* = 110", true))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture sellers rising and buyers falling as price X moves right.",
                stages,
                buildNarrationFromStages("Picture sellers rising and buyers falling as price X moves right.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "Why can the minimum valid price sometimes be max(Buyers) + 1 (like 201 when buyers are [100, 200] and sellers all ask 100000)?",
                List.of(
                        "Because at max(Buyers) + 1, zero buyers remain willing to buy, so 0 sellers >= 0 buyers is satisfied",
                        "Because the answer must always be larger than every seller price",
                        "Because binary search rounds up to an odd number",
                        "Because 201 is the average of sellers and buyers"
                ),
                0,
                "At X = max(Buyers) + 1, buyers(X) drops to 0. Even if sellers(X) is also 0, 0 >= 0 satisfies the condition."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "while (lo <= hi) { mid = lo + (hi - lo) / 2; if (sellers(mid) >= buyers(mid)) { ans = mid; hi = mid - 1; } else lo = mid + 1; }",
                "O((N + M) log(maxB))",
                "O(1)",
                """
                public int solve(int[] a, int[] b) {
                    int lo = 1, hi = 1_000_000_001, ans = hi;
                    while (lo <= hi) {
                        int mid = lo + (hi - lo) / 2;
                        int sellers = 0, buyers = 0;
                        for (int x : a) if (x <= mid) sellers++;
                        for (int y : b) if (y >= mid) buyers++;
                        if (sellers >= buyers) { ans = mid; hi = mid - 1; }
                        else lo = mid + 1;
                    }
                    return ans;
                }
                """
        );

        return new SpatialMentalModelDto("Monotonic Threshold Binary Search", "ARRAY_TRACK", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createCoinChangeFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A row of numbered boxes from 0 to 11 showing the fewest coins needed to make each amount using [1, 2, 5].",
                "Linear amount track from 0 to 11 with coin jumps of +1, +2, +5.",
                "Find the minimum number of coins to make total amount 11 using [1, 2, 5].",
                List.of(
                        new SpatialComponentDto("Coin Jumps", "Coins", "[1, 2, 5]", "#F59E0B"),
                        new SpatialComponentDto("Base Amount", "0", "Slot 0 = 0 coins", "#38BDF8"),
                        new SpatialComponentDto("Target Amount", "11", "Slot 11 = 3 coins", "#10B981")
                ),
                List.of("0", "1", "1", "2", "2", "1", "2", "2", "3", "3", "2", "3")
        );
        prime.setSvgVisual(buildArchetypeSvg("Coin Change (Minimum Coins)", "ARRAY_TRACK", "Best[i] = 1 + min(Best[i - coin])"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Number Line From Amount 0 to 11", "Coins [1, 2, 5] -> Target 11",
                        "Line up boxes numbered 0 through 11 on a table. Each box will hold the fewest coins needed to reach that amount. Box 0 starts at 0 coins; every other box starts empty.",
                        "Building smaller amounts first lets bigger amounts jump directly from them.",
                        8,
                        arrayFrame("Target line from amount 0 to 11 using coins [1, 2, 5]", "Goal: fill box 11 with minimum coin count",
                                List.of(
                                        new String[]{"0", "0", "start"}, new String[]{"1", "?", "normal"},
                                        new String[]{"2", "?", "normal"}, new String[]{"5", "?", "normal"},
                                        new String[]{"6", "?", "normal"}, new String[]{"10", "?", "normal"},
                                        new String[]{"11", "?", "goal"}
                                ),
                                List.of(new Object[]{0, "Base=0", "#38BDF8"}, new Object[]{6, "Goal", "#10B981"}),
                                null, null)),
                stage("FIRST_EVALUATION", "Single Coin Jumps Reach 1, 2, and 5", "Boxes 1, 2, 5 each cost 1 coin",
                        "From box 0 (cost 0), adding one coin lands directly on boxes 1, 2, and 5 — each takes just 1 coin! Even though 1 + 1 makes 2 in two coins, jumping straight with the 2-coin beats it (1 < 2).",
                        "Always keep the smallest coin count whenever multiple paths reach the same box.",
                        9,
                        arrayFrame("Single coins from 0 fill boxes 1, 2, and 5 with cost 1", "1 coin jumps: 0+1->1, 0+2->2, 0+5->5",
                                List.of(
                                        new String[]{"0", "0", "start"}, new String[]{"1", "1", "match"},
                                        new String[]{"2", "1", "match"}, new String[]{"5", "1", "active"},
                                        new String[]{"6", "?", "normal"}, new String[]{"10", "?", "normal"},
                                        new String[]{"11", "?", "goal"}
                                ),
                                null, null,
                                List.<Object[]>of(new Object[]{0, 3, "+5 coin"}))),
                stage("THE_MOVEMENT", "Two Jumps Reach Box 6 and Box 10", "Box 6 = 2, Box 10 = 2",
                        "Look at box 6: jump +1 from box 5 (1 + 1 = 2 coins) or +5 from box 1 (1 + 1 = 2 coins). Look at box 10: jump +5 from box 5 (1 + 1 = 2 coins)!",
                        "Every new box simply looks back 1, 2, and 5 boxes and picks the smallest.",
                        10,
                        arrayFrame("Two-coin jumps: box 5 + 5 = box 10 (cost 2)", "best[10] = 1 + best[5] = 2",
                                List.of(
                                        new String[]{"0", "0", "normal"}, new String[]{"1", "1", "normal"},
                                        new String[]{"2", "1", "normal"}, new String[]{"5", "1", "match"},
                                        new String[]{"6", "2", "match"}, new String[]{"10", "2", "active"},
                                        new String[]{"11", "?", "goal"}
                                ),
                                null, null,
                                List.<Object[]>of(new Object[]{3, 5, "+5 coin"}))),
                stage("THE_SNAP", "Land on Box 11 in Exactly 3 Coins", "5 + 5 + 1 = 11 (3 coins)",
                        "Now check box 11: jumping +1 from box 10 (cost 2) uses 2 + 1 = 3 coins. Jumping +5 from box 6 (cost 2) also uses 2 + 1 = 3 coins. Box 11 locks in at 3 coins!",
                        "Greedy wasn't even needed to prove it — checking all 3 coin lookbacks guarantees the minimum.",
                        9,
                        arrayFrame("Lookbacks from 11: box 10 (+1) = 3, box 6 (+5) = 3", "Answer at box 11 = 3 coins (5 + 5 + 1)",
                                List.of(
                                        new String[]{"0", "0", "normal"}, new String[]{"1", "1", "normal"},
                                        new String[]{"2", "1", "normal"}, new String[]{"5", "1", "normal"},
                                        new String[]{"6", "2", "match"}, new String[]{"10", "2", "match"},
                                        new String[]{"11", "3", "goal"}
                                ),
                                List.<Object[]>of(new Object[]{6, "Ans=3", "#10B981"}),
                                null,
                                List.of(new Object[]{4, 6, "+5 coin"}, new Object[]{5, 6, "+1 coin"}))),
                stage("INVARIANT_TAKEAWAY", "Look Back by Each Coin Size + 1", "best[x] = 1 + min(best[x - coin])",
                        "To find the fewest coins for any amount, stand at that amount, look back by each coin value, pick the smallest earlier box, and add 1 coin.",
                        "Stand at x, peek back by each coin, pick minimum + 1.",
                        8,
                        arrayFrame("Final filled minimum-coin track from 0 to 11", "Every amount builds directly on smaller amounts",
                                List.of(
                                        new String[]{"0", "0", "start"}, new String[]{"1", "1", "normal"},
                                        new String[]{"2", "1", "normal"}, new String[]{"5", "1", "normal"},
                                        new String[]{"6", "2", "normal"}, new String[]{"10", "2", "normal"},
                                        new String[]{"11", "3", "goal"}
                                ),
                                null, null, null))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture boxes 0 to 11 on a table showing the fewest coins to reach each amount.",
                stages,
                buildNarrationFromStages("Picture boxes 0 to 11 on a table.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "At amount 11 with coins [1, 2, 5], why do we know 3 is the exact minimum?",
                List.of(
                        "Because looking back to amounts 10, 9, and 6 gives minimum earlier cost 2, and 2 + 1 = 3",
                        "Because 11 is a prime number",
                        "Because greedy always picks 5 first",
                        "Because 5 + 2 + 2 + 1 + 1 uses 5 coins"
                ),
                0,
                "Every valid coin sequence ending at 11 must end with +1 (from 10), +2 (from 9), or +5 (from 6). All three earlier amounts require at least 2 coins, so 11 takes 2 + 1 = 3."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "dp[i] = Math.min(dp[i], dp[i - coin] + 1);",
                "O(amount * coins.length)",
                "O(amount)",
                """
                public int coinChange(int[] coins, int amount) {
                    int[] dp = new int[amount + 1];
                    Arrays.fill(dp, amount + 1);
                    dp[0] = 0;
                    for (int coin : coins) {
                        for (int i = coin; i <= amount; i++) {
                            dp[i] = Math.min(dp[i], dp[i - coin] + 1);
                        }
                    }
                    return dp[amount] > amount ? -1 : dp[amount];
                }
                """
        );
        return new SpatialMentalModelDto("Coin Change (Minimum Coins)", "ARRAY_TRACK", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createGraphFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A 4-node directed road map from node 0 to node 3 with arrows moving forward only.",
                "4-node DAG where 0 splits to 1 and 2, which both lead to 3.",
                "Find all distinct paths from source node 0 to target node 3.",
                List.of(
                        new SpatialComponentDto("Source Node", "0", "Left start", "#38BDF8"),
                        new SpatialComponentDto("Branch Nodes", "1, 2", "Middle stops", "#F59E0B"),
                        new SpatialComponentDto("Target Node", "3", "Right destination", "#10B981")
                ),
                List.of("[0, 1, 3]", "[0, 2, 3]")
        );
        prime.setSvgVisual(buildArchetypeSvg("All Paths From Source to Target", "GRAPH_NETWORK", "Explore each outgoing road until reaching target"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Map the 4 Nodes & Roads", "Start 0 -> {1, 2} -> Goal 3",
                        "Picture four intersections on a map: 0 on the left, 1 and 2 in the middle, and destination 3 on the right. Every road is one-way forward, so you can never drive in a circle.",
                        "One-way forward arrows guarantee every walk eventually ends without looping.",
                        8,
                        nodeGraphFrame("GRAPH", "Starting at intersection 0 with roads to 1 and 2", "Current path: [0]",
                                List.of(
                                        new Object[]{"0", "0", "start", 18, 50, "start"},
                                        new Object[]{"1", "1", "stop", 50, 25, "normal"},
                                        new Object[]{"2", "2", "stop", 50, 75, "normal"},
                                        new Object[]{"3", "3", "goal", 82, 50, "goal"}
                                ),
                                List.of(
                                        new Object[]{"0", "1", "", "normal", true},
                                        new Object[]{"0", "2", "", "normal", true},
                                        new Object[]{"1", "3", "", "normal", true},
                                        new Object[]{"2", "3", "", "normal", true}
                                ))),
                stage("FIRST_EVALUATION", "Walk the Upper Branch [0 -> 1 -> 3]", "Found Path 1: [0, 1, 3]",
                        "Follow the upper road from 0 to 1 (path becomes [0, 1]), then continue to 3. You reached destination 3! Save [0, 1, 3] as your first complete path.",
                        "Whenever you hit the target node, save a snapshot of the current trail.",
                        9,
                        nodeGraphFrame("GRAPH", "Upper branch completes path [0, 1, 3]", "Saved: [0, 1, 3]",
                                List.of(
                                        new Object[]{"0", "0", "visited", 18, 50, "start"},
                                        new Object[]{"1", "1", "[0,1]", 50, 25, "match"},
                                        new Object[]{"2", "2", "", 50, 75, "dim"},
                                        new Object[]{"3", "3", "[0,1,3]", 82, 50, "goal"}
                                ),
                                List.of(
                                        new Object[]{"0", "1", "", "active", true},
                                        new Object[]{"0", "2", "", "dim", true},
                                        new Object[]{"1", "3", "", "active", true},
                                        new Object[]{"2", "3", "", "dim", true}
                                ))),
                stage("THE_MOVEMENT", "Backtrack to 0 and Walk [0 -> 2 -> 3]", "Found Path 2: [0, 2, 3]",
                        "Step back to intersection 0 (removing 1 from your trail) and take the lower road to 2 (path becomes [0, 2]), then straight into 3. Save [0, 2, 3] as your second complete path!",
                        "Stepping back undoes only the last turn so the trail stays clean for the next branch.",
                        10,
                        nodeGraphFrame("GRAPH", "Backtrack to 0, then follow lower branch [0, 2, 3]", "Saved: [0, 2, 3]",
                                List.of(
                                        new Object[]{"0", "0", "retry", 18, 50, "start"},
                                        new Object[]{"1", "1", "done", 50, 25, "dim"},
                                        new Object[]{"2", "2", "[0,2]", 50, 75, "match"},
                                        new Object[]{"3", "3", "[0,2,3]", 82, 50, "goal"}
                                ),
                                List.of(
                                        new Object[]{"0", "1", "", "dim", true},
                                        new Object[]{"0", "2", "", "active", true},
                                        new Object[]{"1", "3", "", "dim", true},
                                        new Object[]{"2", "3", "", "active", true}
                                ))),
                stage("THE_SNAP", "Both Complete Paths Collected", "Result: [[0,1,3], [0,2,3]]",
                        "All outgoing roads from 0 have been explored. Both trails [0, 1, 3] and [0, 2, 3] sit cleanly in your final answer list.",
                        "Choose road -> Explore to target -> Undo last step -> Try next road.",
                        8,
                        cardsFrame("Complete list of all paths from 0 to 3", "Total = 2 paths",
                                List.of(
                                        new Object[]{"Path 1 (Upper)", List.of("0 -> 1 -> 3"), "start"},
                                        new Object[]{"Path 2 (Lower)", List.of("0 -> 2 -> 3"), "goal"}
                                ))),
                stage("INVARIANT_TAKEAWAY", "Add Step, Recurse, Remove Step", "Explore & Backtrack cleanly",
                        "Because no cycles exist, you don't even need a visited set — just add a neighbor to your current list, walk forward, and remove it when stepping back.",
                        "No cycles in a DAG means simple choose-explore-undo finds every path.",
                        7,
                        nodeGraphFrame("GRAPH", "All roads explored cleanly with zero loops", "2 valid paths found",
                                List.of(
                                        new Object[]{"0", "0", "start", 18, 50, "start"},
                                        new Object[]{"1", "1", "ok", 50, 25, "match"},
                                        new Object[]{"2", "2", "ok", 50, 75, "match"},
                                        new Object[]{"3", "3", "2 paths", 82, 50, "goal"}
                                ),
                                List.of(
                                        new Object[]{"0", "1", "", "active", true},
                                        new Object[]{"0", "2", "", "active", true},
                                        new Object[]{"1", "3", "", "active", true},
                                        new Object[]{"2", "3", "", "active", true}
                                )))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture a 4-node one-way map from node 0 to node 3.",
                stages,
                buildNarrationFromStages("Picture a 4-node one-way map from node 0 to node 3.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "Why can this graph traversal never get stuck in an infinite loop?",
                List.of(
                        "Because the graph is a Directed Acyclic Graph (DAG) with no cycles",
                        "Because node 3 has no incoming edges",
                        "Because DFS always visits every node only once",
                        "Because the graph only contains 4 nodes"
                ),
                0,
                "A Directed Acyclic Graph (DAG) contains no directed cycles, preventing infinite recursion."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "dfs(curr, path) -> if (curr == target) res.add(new ArrayList<>(path));",
                "O(2^V * V)",
                "O(V)",
                """
                public List<List<Integer>> allPathsSourceTarget(int[][] graph) {
                    List<List<Integer>> paths = new ArrayList<>();
                    List<Integer> path = new ArrayList<>();
                    path.add(0);
                    dfs(0, graph, path, paths);
                    return paths;
                }
                private void dfs(int u, int[][] graph, List<Integer> path, List<List<Integer>> paths) {
                    if (u == graph.length - 1) {
                        paths.add(new ArrayList<>(path));
                        return;
                    }
                    for (int v : graph[u]) {
                        path.add(v);
                        dfs(v, graph, path, paths);
                        path.remove(path.size() - 1);
                    }
                }
                """
        );
        return new SpatialMentalModelDto("All Paths From Source to Target", "GRAPH_NETWORK", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createIntervalTimelineFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "Intervals [1, 3], [2, 6], [8, 10] drawn as horizontal bars along a left-to-right number ruler.",
                "Proportional interval timeline sorted by start time.",
                "Merge overlapping intervals into non-overlapping ranges.",
                List.of(
                        new SpatialComponentDto("Active Merged Bar", "[1, 6]", "Stretches right whenever intervals overlap", "#38BDF8"),
                        new SpatialComponentDto("Next Bar", "[2, 6]", "Compared against current right edge", "#F59E0B")
                ),
                List.of("[1, 3]", "[2, 6]", "[8, 10]")
        );
        prime.setSvgVisual(buildArchetypeSvg("Merge Overlapping Intervals", "ARRAY_TRACK", "Sort by start; overlap iff nextStart <= currentEnd"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Sort Bars by Left Start Edge", "Sorted: [1,3], [2,6], [8,10]",
                        "Place all intervals on a timeline ordered by start time: [1, 3], then [2, 6], then [8, 10]. Notice sorting puts every potential overlap side-by-side.",
                        "Sorting by start edge ensures we never have to look backward again.",
                        8,
                        timelineFrame("Three sorted intervals along timeline 0..12", "Start order: 1 <= 2 <= 8", 0.0, 11.0, "",
                                null,
                                List.of(
                                        new Object[]{"[1, 3]", 1, 3, 0, "start", "First"},
                                        new Object[]{"[2, 6]", 2, 6, 1, "active", "Check overlap"},
                                        new Object[]{"[8, 10]", 8, 10, 2, "normal", "Later"}
                                ),
                                null)),
                stage("FIRST_EVALUATION", "Check [2, 6] vs Current Right Edge 3", "2 <= 3 -> Overlap!",
                        "Take [1, 3] as your running bar (ending at 3). Look at [2, 6]: its start edge 2 lands BEFORE the right edge 3! Because 2 <= 3, they overlap.",
                        "An overlap happens whenever the next bar starts before or at the current bar's end.",
                        9,
                        timelineFrame("[2, 6] begins at 2, inside [1, 3]'s right boundary 3", "Overlap: nextStart(2) <= curEnd(3)", 0.0, 11.0, "",
                                null,
                                List.of(
                                        new Object[]{"[1, 3]", 1, 3, 0, "match", "Current end = 3"},
                                        new Object[]{"[2, 6]", 2, 6, 1, "active", "Starts at 2 <= 3"},
                                        new Object[]{"[8, 10]", 8, 10, 2, "dim", "Waiting"}
                                ),
                                List.<Object[]>of(new Object[]{3, "curEnd = 3", "#F59E0B"}))),
                stage("THE_MOVEMENT", "Stretch Right Edge to max(3, 6) = 6", "Merged into [1, 6]",
                        "Fuse [1, 3] and [2, 6] into a single wider bar [1, 6]! Note we always take max(oldEnd, newEnd) so an interval completely inside another never shrinks the right edge.",
                        "Extend the right edge to the farthest end between both bars.",
                        9,
                        timelineFrame("Extended bar [1, 6] swallows both [1, 3] and [2, 6]", "end = max(3, 6) = 6", 0.0, 11.0, "",
                                null,
                                List.of(
                                        new Object[]{"[1, 6]", 1, 6, 0, "match", "Merged"},
                                        new Object[]{"[8, 10]", 8, 10, 1, "active", "Next to check"}
                                ),
                                List.<Object[]>of(new Object[]{6, "curEnd = 6", "#10B981"}))),
                stage("THE_SNAP", "Gap Between 6 and 8 -> Start New Bar", "8 > 6 -> Separate bar [8, 10]",
                        "Now inspect [8, 10]: it starts at 8, strictly after our bar ends at 6! There is a clear gap [6..8], so lock [1, 6] in as finished and start [8, 10].",
                        "A gap cleanly finishes the old merged bar and begins a fresh one.",
                        8,
                        timelineFrame("Gap from 6 to 8 separates [1, 6] and [8, 10]", "Final bars: [1, 6], [8, 10]", 0.0, 11.0, "",
                                null,
                                List.of(
                                        new Object[]{"[1, 6]", 1, 6, 0, "goal", "Final #1"},
                                        new Object[]{"[8, 10]", 8, 10, 1, "goal", "Final #2"}
                                ),
                                List.<Object[]>of(new Object[]{7, "Gap 6..8", "#38BDF8"}))),
                stage("INVARIANT_TAKEAWAY", "Sort Start Edges -> Extend End on Overlap", "One scan after sorting",
                        "Sort once by start time, keep extending the active bar's right edge while nextStart <= curEnd, and seal it whenever a gap appears.",
                        "Sort left edges once, then sweep left-to-right extending right edges.",
                        7,
                        timelineFrame("Complete merged timeline: [1, 6] and [8, 10]", "Result = [[1, 6], [8, 10]]", 0.0, 11.0, "",
                                null,
                                List.of(
                                        new Object[]{"[1, 6]", 1, 6, 0, "goal", "Done"},
                                        new Object[]{"[8, 10]", 8, 10, 1, "goal", "Done"}
                                ),
                                null))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture horizontal time bars lined up on a ruler from left to right.",
                stages,
                buildNarrationFromStages("Picture horizontal intervals sorted by start edge.", stages)
        );
        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When merging [1, 10] and [2, 5], why must the merged end be max(10, 5) = 10 instead of always taking the second interval's end?",
                List.of(
                        "Because [2, 5] sits completely inside [1, 10], so taking 5 would lose coverage from 5 to 10",
                        "Because intervals must always shrink over time",
                        "Because 5 is always smaller than start time 1",
                        "Because greedy sorting uses end times instead of start times"
                ),
                0,
                "When one interval contains another, the outer interval's right boundary remains the farthest reach."
        );
        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "if (next[0] <= cur[1]) cur[1] = Math.max(cur[1], next[1]); else add(next);",
                "O(N log N)",
                "O(N)",
                """
                public int[][] merge(int[][] intervals) {
                    Arrays.sort(intervals, (a, b) -> Integer.compare(a[0], b[0]));
                    List<int[]> res = new ArrayList<>();
                    int[] cur = intervals[0];
                    for (int i = 1; i < intervals.length; i++) {
                        if (intervals[i][0] <= cur[1]) {
                            cur[1] = Math.max(cur[1], intervals[i][1]);
                        } else {
                            res.add(cur);
                            cur = intervals[i];
                        }
                    }
                    res.add(cur);
                    return res.toArray(new int[0][]);
                }
                """
        );
        return new SpatialMentalModelDto("Merge Intervals Timeline Sweep", "ARRAY_TRACK", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createCompositeGraphHeapFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A weighted road map on the left paired with a live shortest-distance scorecard on the right.",
                "Dual-view simulation linking graph edge relaxation with distance updates.",
                "Find shortest travel distance from node S to every other node (A, B, C).",
                List.of(
                        new SpatialComponentDto("Road Graph", "G", "Left panel showing edge weights", "#38BDF8"),
                        new SpatialComponentDto("Best Distances", "Dist", "Right panel tracking lowest cost so far", "#10B981")
                ),
                List.of("S=0", "A=4", "B=2 -> via B to C = 5")
        );
        prime.setSvgVisual(buildArchetypeSvg("Shortest Paths (Graph + Distance Table)", "GRAPH_NETWORK", "Pick closest unvisited node -> relax outgoing roads"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Initialize Start Node Distance to Zero", "Dist: [S:0, A:inf, B:inf, C:inf]",
                        "Look at both panels together: the road map sits on the left, and the best-known distance from start S sits on the right. Every node starts at unreachable except S = 0.",
                        "Always pick the settled shortest unvisited node next.",
                        8,
                        compositeFrame("Start at S (distance 0); all neighbors start unknown", "Dist = [S:0, A:∞, B:∞, C:∞]", "split", List.of(
                                nodeGraphFrame("GRAPH", "Weighted Graph", "",
                                        List.of(
                                                new Object[]{"S", "S", "0", 16, 50, "start"},
                                                new Object[]{"A", "A", "∞", 50, 22, "normal"},
                                                new Object[]{"B", "B", "∞", 50, 78, "normal"},
                                                new Object[]{"C", "C", "∞", 84, 50, "goal"}
                                        ),
                                        List.of(
                                                new Object[]{"S", "A", "4", "normal", true},
                                                new Object[]{"S", "B", "2", "normal", true},
                                                new Object[]{"B", "A", "1", "normal", true},
                                                new Object[]{"B", "C", "5", "normal", true},
                                                new Object[]{"A", "C", "3", "normal", true}
                                        )),
                                arrayFrame("Distance Table", "Next min = S(0)",
                                        List.of(new String[]{"S", "0", "start"}, new String[]{"A", "∞", "dim"}, new String[]{"B", "∞", "dim"}, new String[]{"C", "∞", "dim"}),
                                        List.<Object[]>of(new Object[]{0, "Min=0", "#F59E0B"}), null, null)
                        ))),
                stage("FIRST_EVALUATION", "Explore From S -> Update A=4 and B=2", "Relax S->A (4) & S->B (2)",
                        "Pop closest node S (cost 0) and inspect its two roads: S -> A costs 4, and S -> B costs 2. Write 4 and 2 into the distance cards on the right.",
                        "Between A(4) and B(2), B is closer — so B gets picked next!",
                        9,
                        compositeFrame("Relax edges from S updates A=4 and B=2; B=2 is smallest", "Next smallest = B (2)", "split", List.of(
                                nodeGraphFrame("GRAPH", "Explore from S", "",
                                        List.of(
                                                new Object[]{"S", "S", "done", 16, 50, "match"},
                                                new Object[]{"A", "A", "4", 50, 22, "active"},
                                                new Object[]{"B", "B", "2", 50, 78, "start"},
                                                new Object[]{"C", "C", "∞", 84, 50, "normal"}
                                        ),
                                        List.of(
                                                new Object[]{"S", "A", "4", "active", true},
                                                new Object[]{"S", "B", "2", "active", true},
                                                new Object[]{"B", "A", "1", "normal", true},
                                                new Object[]{"B", "C", "5", "normal", true},
                                                new Object[]{"A", "C", "3", "normal", true}
                                        )),
                                arrayFrame("Distance Table", "Pick B (2 < 4)",
                                        List.of(new String[]{"S", "0", "match"}, new String[]{"A", "4", "active"}, new String[]{"B", "2", "start"}, new String[]{"C", "∞", "dim"}),
                                        List.<Object[]>of(new Object[]{2, "Next Min", "#38BDF8"}), null, null)
                        ))),
                stage("THE_MOVEMENT", "Pop B(2): Shortcut B->A Drops A to 3!", "2 + 1 = 3 beats old 4!",
                        "Visit B (locked at cost 2). Traveling B -> A costs 2 + 1 = 3, beating A's old cost 4! Meanwhile B -> C gives 2 + 5 = 7. Both distance slots update immediately.",
                        "A shorter detour through a newly popped node lowers A's best distance from 4 to 3.",
                        10,
                        compositeFrame("Detour S->B->A costs 3 < 4; B->C sets C=7", "A improved: 4 -> 3!", "split", List.of(
                                nodeGraphFrame("GRAPH", "Relax edges from B", "",
                                        List.of(
                                                new Object[]{"S", "S", "0", 16, 50, "match"},
                                                new Object[]{"A", "A", "3!", 50, 22, "active"},
                                                new Object[]{"B", "B", "2 (done)", 50, 78, "match"},
                                                new Object[]{"C", "C", "7", 84, 50, "active"}
                                        ),
                                        List.of(
                                                new Object[]{"S", "A", "4", "dim", true},
                                                new Object[]{"S", "B", "2", "match", true},
                                                new Object[]{"B", "A", "1 (2+1=3)", "active", true},
                                                new Object[]{"B", "C", "5 (2+5=7)", "active", true},
                                                new Object[]{"A", "C", "3", "normal", true}
                                        )),
                                arrayFrame("Updated Distance Table", "3 < 4 updates A!",
                                        List.of(new String[]{"S", "0", "match"}, new String[]{"A", "3", "goal"}, new String[]{"B", "2", "match"}, new String[]{"C", "7", "active"}),
                                        List.<Object[]>of(new Object[]{1, "Next Min=3", "#10B981"}), null, null)
                        ))),
                stage("THE_SNAP", "Pop A(3): Path S->B->A->C Hits C = 6!", "3 + 3 = 6 beats old 7!",
                        "Now pick the next closest node A (cost 3). Road A -> C adds 3, giving 3 + 3 = 6 — beating C's earlier route of 7!",
                        "Because road weights are non-negative, A's cost 3 was already final when popped.",
                        9,
                        compositeFrame("Relax A->C improves C from 7 down to 6", "Best C = 3 + 3 = 6!", "split", List.of(
                                nodeGraphFrame("GRAPH", "Final Shortest Path Tree", "",
                                        List.of(
                                                new Object[]{"S", "S", "0", 16, 50, "match"},
                                                new Object[]{"A", "A", "3", 50, 22, "goal"},
                                                new Object[]{"B", "B", "2", 50, 78, "match"},
                                                new Object[]{"C", "C", "6", 84, 50, "goal"}
                                        ),
                                        List.of(
                                                new Object[]{"S", "A", "4", "dim", true},
                                                new Object[]{"S", "B", "2", "goal", true},
                                                new Object[]{"B", "A", "1", "goal", true},
                                                new Object[]{"B", "C", "5", "dim", true},
                                                new Object[]{"A", "C", "3", "goal", true}
                                        )),
                                arrayFrame("Final Shortest Distances", "S:0, B:2, A:3, C:6",
                                        List.of(new String[]{"S", "0", "match"}, new String[]{"A", "3", "goal"}, new String[]{"B", "2", "match"}, new String[]{"C", "6", "goal"}),
                                        List.<Object[]>of(new Object[]{3, "Done = 6", "#10B981"}), null, null)
                        ))),
                stage("INVARIANT_TAKEAWAY", "Always Lock the Minimum Frontier Node Next", "Greedy choice + Edge relaxation",
                        "Each time you pick the cheapest frontier node from your min-heap scorecard, no detour using heavier future paths can ever beat it — so relax its neighbors and lock it in.",
                        "Synchronize graph exploration with a cheapest-next distance table.",
                        8,
                        compositeFrame("Complete shortest-path invariant across Graph + Scorecard", "Final: [0, 3, 2, 6]", "split", List.of(
                                nodeGraphFrame("GRAPH", "Locked Paths", "",
                                        List.of(
                                                new Object[]{"S", "S", "0", 16, 50, "goal"},
                                                new Object[]{"A", "A", "3", 50, 22, "goal"},
                                                new Object[]{"B", "B", "2", 50, 78, "goal"},
                                                new Object[]{"C", "C", "6", 84, 50, "goal"}
                                        ),
                                        List.of(
                                                new Object[]{"S", "B", "2", "goal", true},
                                                new Object[]{"B", "A", "1", "goal", true},
                                                new Object[]{"A", "C", "3", "goal", true}
                                        )),
                                arrayFrame("All Nodes Settled", "Every distance final",
                                        List.of(new String[]{"S", "0", "goal"}, new String[]{"A", "3", "goal"}, new String[]{"B", "2", "goal"}, new String[]{"C", "6", "goal"}),
                                        null, null, null)
                        )))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Watch the road network on the left and shortest-distance scorecard on the right update together.",
                stages,
                buildNarrationFromStages("Watch graph relaxation and distance updates side by side.", stages)
        );
        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "Why must all edge weights be non-negative before Dijkstra permanently locks the cheapest node popped from the heap?",
                List.of(
                        "Because any path through remaining frontier nodes costs at least as much as the node just popped",
                        "Because priority queues cannot store negative integers",
                        "Because undirected graphs always sum to zero",
                        "Because DFS visits nodes in alphabetical order"
                ),
                0,
                "With non-negative edge weights, adding extra hops can never reduce an already larger path distance."
        );
        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "Pop min (dist, u); for edge u->v(w): if (dist + w < d[v]) { d[v] = dist + w; pq.add(v); }",
                "O((V + E) log V)",
                "O(V + E)",
                """
                public int[] shortestPaths(int n, List<int[]>[] adj, int src) {
                    int[] dist = new int[n];
                    Arrays.fill(dist, Integer.MAX_VALUE);
                    dist[src] = 0;
                    PriorityQueue<int[]> pq = new PriorityQueue<>(Comparator.comparingInt(a -> a[0]));
                    pq.offer(new int[]{0, src});
                    while (!pq.isEmpty()) {
                        int[] cur = pq.poll();
                        if (cur[0] > dist[cur[1]]) continue;
                        for (int[] e : adj[cur[1]]) {
                            if (cur[0] + e[1] < dist[e[0]]) {
                                dist[e[0]] = cur[0] + e[1];
                                pq.offer(new int[]{dist[e[0]], e[0]});
                            }
                        }
                    }
                    return dist;
                }
                """
        );
        return new SpatialMentalModelDto("Shortest Path Dijkstra (Graph + Heap)", "GRAPH_NETWORK", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createDigitDpFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A table where rows are how many digits typed so far (1..3) and columns are the running digit sum (0..6).",
                "Grid tracking how many prefixes reach each digit sum.",
                "Count 3-digit positive numbers whose digits add up to 6.",
                List.of(
                        new SpatialComponentDto("First Digit", "1..9", "Cannot start with 0", "#38BDF8"),
                        new SpatialComponentDto("Final Target", "3 digits, sum 6", "Bottom-right cell = 21", "#10B981")
                ),
                List.of("1 digit: [1,1,1,1,1,1]", "2 digits: [1,2,3,4,5,6]", "3 digits: [1,3,6,10,15,21]")
        );
        prime.setSvgVisual(buildArchetypeSvg("Count N-Digit Numbers with Digit Sum", "GRID_MATRIX", "ways(len, sum) = sum of ways(len-1, sum-digit)"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Set Up Rows (Digits) × Columns (Sum)", "N=3 digits, Target Sum=6",
                        "Draw a small scoreboard with 3 rows (for 1-digit, 2-digit, and 3-digit prefixes) and columns for sums 1 through 6. Each cell holds how many numbers reach that sum.",
                        "Two numbers with the same length and same sum behave identically for future digits!",
                        8,
                        gridFrame("Scoreboard for 1..3 digits and sums 1..6", "Goal: bottom-right cell (3 digits, sum=6)",
                                List.of("1 digit", "2 digits", "3 digits"),
                                List.of("s=1", "s=2", "s=3", "s=4", "s=5", "s=6"),
                                new String[][][]{
                                        {{"?", "normal"}, {"?", "normal"}, {"?", "normal"}, {"?", "normal"}, {"?", "normal"}, {"?", "normal"}},
                                        {{"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}},
                                        {{"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "goal"}}
                                }, null)),
                stage("FIRST_EVALUATION", "Row 1: First Digit Can Be 1..6 (Never 0!)", "Row 1 = [1, 1, 1, 1, 1, 1]",
                        "For the first digit, leading zeros are forbidden, so only digits 1, 2, 3, 4, 5, and 6 are allowed. Each gives exactly 1 single-digit prefix with that sum!",
                        "Leading-zero rule simply sets Row 1 directly from digits 1..9.",
                        9,
                        gridFrame("Row 1 filled: 1 way each for single digits 1..6", "No leading zero -> only 1..6 start",
                                List.of("1 digit", "2 digits", "3 digits"),
                                List.of("s=1", "s=2", "s=3", "s=4", "s=5", "s=6"),
                                new String[][][]{
                                        {{"1", "start"}, {"1", "start"}, {"1", "start"}, {"1", "start"}, {"1", "start"}, {"1", "start"}},
                                        {{"?", "normal"}, {"?", "normal"}, {"?", "normal"}, {"?", "normal"}, {"?", "normal"}, {"?", "normal"}},
                                        {{"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "goal"}}
                                }, null)),
                stage("THE_MOVEMENT", "Row 2: Append Any Digit 0..9", "Row 2 = [1, 2, 3, 4, 5, 6]",
                        "For the 2nd digit, 0 IS allowed! To reach sum 3 with 2 digits, append 0 to sum 3 (1 way), 1 to sum 2 (1 way), or 2 to sum 1 (1 way) = 3 ways (numbers 12, 21, 30).",
                        "Every cell in Row 2 simply adds the Row 1 cells at or to its left.",
                        10,
                        gridFrame("Row 2 sums up valid predecessors from Row 1", "e.g., 2-digit sum=3 = 1+1+1 = 3 ways",
                                List.of("1 digit", "2 digits", "3 digits"),
                                List.of("s=1", "s=2", "s=3", "s=4", "s=5", "s=6"),
                                new String[][][]{
                                        {{"1", "match"}, {"1", "match"}, {"1", "match"}, {"1", "normal"}, {"1", "normal"}, {"1", "normal"}},
                                        {{"1", "normal"}, {"2", "normal"}, {"3", "active"}, {"4", "normal"}, {"5", "normal"}, {"6", "normal"}},
                                        {{"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "dim"}, {"?", "goal"}}
                                },
                                List.of(new Object[]{0, 0, 1, 2, "+2"}, new Object[]{0, 1, 1, 2, "+1"}, new Object[]{0, 2, 1, 2, "+0"}))),
                stage("THE_SNAP", "Row 3: Add All 6 Ways Into Sum 6", "1 + 2 + 3 + 4 + 5 + 6 = 21",
                        "To reach sum 6 on digit 3, append 0..5 to the Row 2 cells for sums 6 down to 1: 6 + 5 + 4 + 3 + 2 + 1 = 21 valid 3-digit numbers!",
                        "Adding one digit shifts the sum column right by that digit's value.",
                        9,
                        gridFrame("Row 3 at s=6 adds all Row 2 counts: 1+2+3+4+5+6 = 21", "Final answer = 21",
                                List.of("1 digit", "2 digits", "3 digits"),
                                List.of("s=1", "s=2", "s=3", "s=4", "s=5", "s=6"),
                                new String[][][]{
                                        {{"1", "normal"}, {"1", "normal"}, {"1", "normal"}, {"1", "normal"}, {"1", "normal"}, {"1", "normal"}},
                                        {{"1", "match"}, {"2", "match"}, {"3", "match"}, {"4", "match"}, {"5", "match"}, {"6", "match"}},
                                        {{"1", "normal"}, {"3", "normal"}, {"6", "normal"}, {"10", "normal"}, {"15", "normal"}, {"21", "goal"}}
                                },
                                List.<Object[]>of(new Object[]{1, 5, 2, 5, "+0"}))),
                stage("INVARIANT_TAKEAWAY", "Track Only (Length, Sum So Far)", "Same prefix sum = same future",
                        "Instead of generating all 900 three-digit numbers, group prefixes by (length, current sum) and try digits 0..9 to transition one row down.",
                        "Group numbers by their running sum instead of listing each number.",
                        8,
                        gridFrame("Complete 3×6 table yielding 21 at (3 digits, sum 6)", "Answer = 21",
                                List.of("1 digit", "2 digits", "3 digits"),
                                List.of("s=1", "s=2", "s=3", "s=4", "s=5", "s=6"),
                                new String[][][]{
                                        {{"1", "start"}, {"1", "normal"}, {"1", "normal"}, {"1", "normal"}, {"1", "normal"}, {"1", "normal"}},
                                        {{"1", "normal"}, {"2", "normal"}, {"3", "normal"}, {"4", "normal"}, {"5", "normal"}, {"6", "normal"}},
                                        {{"1", "normal"}, {"3", "normal"}, {"6", "normal"}, {"10", "normal"}, {"15", "normal"}, {"21", "goal"}}
                                }, null))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture a scoreboard tracking how many numbers reach each digit sum at each length.",
                stages,
                buildNarrationFromStages("Picture a scoreboard for N-digit numbers.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "Why can the first digit row (1 digit) NOT include digit 0 when building positive N-digit numbers?",
                List.of(
                        "Because positive N-digit numbers cannot start with a leading zero",
                        "Because digit 0 has value greater than 6",
                        "Because modulo 10^9+7 forbids zero",
                        "Because the table only has 3 rows"
                ),
                0,
                "A positive N-digit integer cannot start with a leading zero, so the first digit must be between 1 and 9."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "dp[i][j] = (dp[i][j] + dp[i-1][j-d]) % MOD;",
                "O(N * Sum * 10)",
                "O(N * Sum)",
                """
                public int countNDigitNumbers(int n, int sum) {
                    int MOD = 1_000_000_007;
                    int[][] dp = new int[n + 1][sum + 1];
                    for (int d = 1; d <= 9 && d <= sum; d++) dp[1][d] = 1;
                    for (int i = 2; i <= n; i++) {
                        for (int j = 1; j <= sum; j++) {
                            for (int d = 0; d <= 9 && d <= j; d++) {
                                dp[i][j] = (dp[i][j] + dp[i - 1][j - d]) % MOD;
                            }
                        }
                    }
                    return dp[n][sum];
                }
                """
        );

        return new SpatialMentalModelDto("Count N-Digit Numbers with Exact Digit Sum", "GRID_MATRIX", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createGridMatrixFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A 3x3 water channel grid on a table from top-left (0,0) to bottom-right (2,2), with a closed block at (1,1).",
                "2D pipe grid with Right and Down channels and one blocked cell.",
                "Count all distinct paths from (0,0) to (2,2) moving only Right and Down without touching (1,1).",
                List.of(
                        new SpatialComponentDto("Water Tap", "Tap", "Top-left (0,0)", "#38BDF8"),
                        new SpatialComponentDto("Closed Block", "X", "Center (1,1)", "#EF4444"),
                        new SpatialComponentDto("Exit Drain", "Drain", "Bottom-right (2,2)", "#10B981")
                ),
                List.of("0 0 0", "0 1 0", "0 0 0")
        );
        prime.setSvgVisual(buildArchetypeSvg("Unique Paths with Obstacles", "GRID_MATRIX", "Open tile = Top + Left; Blocked tile = 0"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Lay Out the 3×3 Channel Grid", "Tap at (0,0), Dam at (1,1), Drain at (2,2)",
                        "Picture a 3×3 grid of pipes on a table. Water enters at the top-left (0,0) and can only flow Right or Down toward the bottom-right exit (2,2). The center tile (1,1) is blocked by a solid plug.",
                        "Water splits and merges naturally across tiles, whereas a single walker gets confusing.",
                        8,
                        gridFrame("3×3 grid with start tap (0,0) and blocked center (1,1)", "Goal: reach (2,2) moving Right or Down",
                                List.of("r0", "r1", "r2"), List.of("c0", "c1", "c2"),
                                new String[][][]{
                                        {{"Tap=1", "start"}, {"?", "normal"}, {"?", "normal"}},
                                        {{"?", "normal"}, {"X (0)", "blocked"}, {"?", "normal"}},
                                        {{"?", "normal"}, {"?", "normal"}, {"Goal", "goal"}}
                                }, null)),
                stage("FIRST_EVALUATION", "Fill Top Edge & Left Edge With 1 Stream", "Edges receive 1 stream each",
                        "Turn on the tap at (0,0) = 1. Moving right along the top edge fills (0,1)=1 and (0,2)=1. Moving down the left edge fills (1,0)=1 and (2,0)=1.",
                        "Along the outer borders, there is only one straight direction to arrive from.",
                        9,
                        gridFrame("Top row and left column each receive 1 straight stream", "Outer edges = 1 path each",
                                List.of("r0", "r1", "r2"), List.of("c0", "c1", "c2"),
                                new String[][][]{
                                        {{"1", "start"}, {"1", "match"}, {"1", "match"}},
                                        {{"1", "match"}, {"X (0)", "blocked"}, {"?", "normal"}},
                                        {{"1", "match"}, {"?", "normal"}, {"Goal", "goal"}}
                                },
                                List.of(new Object[]{0, 0, 0, 1, "1"}, new Object[]{0, 0, 1, 0, "1"}))),
                stage("THE_MOVEMENT", "Blocked Center Forces Flow Around Edges", "(1,2) = 1 + 0 = 1; (2,1) = 0 + 1 = 1",
                        "Center (1,1) is blocked, so its flow is 0. Tile (1,2) receives 1 from above + 0 from the plug = 1. Tile (2,1) receives 0 from the plug + 1 from the left = 1.",
                        "An obstacle contributes zero paths to its right and bottom neighbors.",
                        10,
                        gridFrame("Streams route around blocked center (1,1) = 0", "(1,2) = 1 + 0 = 1; (2,1) = 0 + 1 = 1",
                                List.of("r0", "r1", "r2"), List.of("c0", "c1", "c2"),
                                new String[][][]{
                                        {{"1", "start"}, {"1", "normal"}, {"1", "match"}},
                                        {{"1", "normal"}, {"0 (X)", "blocked"}, {"1", "active"}},
                                        {{"1", "match"}, {"1", "active"}, {"Goal", "goal"}}
                                },
                                List.of(new Object[]{0, 2, 1, 2, "1"}, new Object[]{2, 0, 2, 1, "1"}))),
                stage("THE_SNAP", "Merge Both Streams Into Exit (2,2)", "1 + 1 = 2 total paths!",
                        "At the exit drain (2,2), 1 stream pours down from (1,2) and 1 stream flows right from (2,1). Merging them gives 1 + 1 = 2 unique paths!",
                        "Both paths literally arrive at the drain simultaneously.",
                        9,
                        gridFrame("Both streams merge at (2,2): 1 + 1 = 2", "Total unique paths = 2",
                                List.of("r0", "r1", "r2"), List.of("c0", "c1", "c2"),
                                new String[][][]{
                                        {{"1", "start"}, {"1", "normal"}, {"1", "normal"}},
                                        {{"1", "normal"}, {"0 (X)", "blocked"}, {"1", "match"}},
                                        {{"1", "normal"}, {"1", "match"}, {"2", "goal"}}
                                },
                                List.of(new Object[]{1, 2, 2, 2, "1"}, new Object[]{2, 1, 2, 2, "1"}))),
                stage("INVARIANT_TAKEAWAY", "Open Tile = Top + Left; Plug = 0", "Row-by-row addition",
                        "Every open cell simply adds the number directly above it and the number directly to its left. Any obstacle resets that cell to 0.",
                        "Tile = Top + Left; Blocked = 0.",
                        7,
                        gridFrame("Final solved 3×3 grid: answer = 2 at bottom-right", "Open = Top + Left | Obstacle = 0",
                                List.of("r0", "r1", "r2"), List.of("c0", "c1", "c2"),
                                new String[][][]{
                                        {{"1", "start"}, {"1", "normal"}, {"1", "normal"}},
                                        {{"1", "normal"}, {"0", "blocked"}, {"1", "normal"}},
                                        {{"1", "normal"}, {"1", "normal"}, {"2", "goal"}}
                                }, null))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture a 3x3 pipe grid on a table where water splits Right and Down.",
                stages,
                buildNarrationFromStages("Picture a 3x3 pipe grid on a table.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "At tile (1,2) immediately east of the obstacle at (1,1), why is the path count 1 instead of 2?",
                List.of(
                        "Because the obstacle at (1,1) contributes 0 paths, so (1,2) only receives 1 path from above (0,2)",
                        "Because tile (1,2) is also an obstacle",
                        "Because water cannot flow into row 1 at all",
                        "Because diagonal moves are required"
                ),
                0,
                "Tile (1,1) has 0 paths, so (1,2) receives 1 (top) + 0 (left) = 1."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "dp[r][c] = (grid[r][c] == 1) ? 0 : dp[r-1][c] + dp[r][c-1];",
                "O(M * N)",
                "O(N)",
                """
                public int uniquePathsWithObstacles(int[][] obstacleGrid) {
                    int m = obstacleGrid.length, n = obstacleGrid[0].length;
                    int[] dp = new int[n];
                    dp[0] = obstacleGrid[0][0] == 0 ? 1 : 0;
                    for (int r = 0; r < m; r++) {
                        for (int c = 0; c < n; c++) {
                            if (obstacleGrid[r][c] == 1) {
                                dp[c] = 0;
                            } else if (c > 0) {
                                dp[c] += dp[c - 1];
                            }
                        }
                    }
                    return dp[n - 1];
                }
                """
        );
        return new SpatialMentalModelDto("Unique Paths with Obstacles", "GRID_MATRIX", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createTwoPointerFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A sorted row of 6 number cards [2, 7, 11, 15, 18, 22] with one finger on each end.",
                "Sorted array with Left (L) and Right (R) fingers moving inward.",
                "Find two numbers in the sorted list that add up to 18.",
                List.of(
                        new SpatialComponentDto("Left Finger", "L", "Starts at 2 (smallest)", "#38BDF8"),
                        new SpatialComponentDto("Right Finger", "R", "Starts at 22 (largest)", "#F472B6")
                ),
                List.of("2", "7", "11", "15", "18", "22")
        );
        prime.setSvgVisual(buildArchetypeSvg("Two-Pointer Inward Convergence", "ARRAY_TRACK", "Too big -> move R left; Too small -> move L right"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Place Fingers on Both Ends: 2 and 22", "L=2, R=22 -> Sum = 24",
                        "Line up the sorted cards [2, 7, 11, 15, 18, 22] on a table. Put your left finger L on 2 and your right finger R on 22. Check their sum: 2 + 22 = 24.",
                        "Starting at opposite ends gives the largest possible contrast between small and large numbers.",
                        8,
                        arrayFrame("L starts at smallest (2) and R starts at largest (22)", "2 + 22 = 24 (Too big for 18)",
                                List.of(
                                        new String[]{"0", "2", "start", "Left finger L starts at the smallest number (2)."},
                                        new String[]{"1", "7", "normal"},
                                        new String[]{"2", "11", "normal"},
                                        new String[]{"3", "15", "normal"},
                                        new String[]{"4", "18", "normal"},
                                        new String[]{"5", "22", "active", "Right finger R starts at the largest number (22)."}
                                ),
                                List.of(new Object[]{0, "L", "#38BDF8"}, new Object[]{5, "R", "#F472B6"}),
                                null, null)),
                stage("FIRST_EVALUATION", "Sum 24 Is Too Big -> Slide R Left", "2 + 18 = 20, then 2 + 15 = 17",
                        "24 is larger than 18! Since 2 is already the smallest card available, 22 cannot pair with anything — drop 22 and slide R left to 18 (2+18=20, still too big), then to 15 (2+15=17).",
                        "Because the list is sorted, sliding R left is the ONLY way to shrink the sum.",
                        9,
                        arrayFrame("Sliding R left shrinks sum: 24 -> 20 -> 17", "2 + 15 = 17 (Too small for 18!)",
                                List.of(
                                        new String[]{"0", "2", "start", "Held at L while shrinking R leftward."},
                                        new String[]{"1", "7", "normal"},
                                        new String[]{"2", "11", "normal"},
                                        new String[]{"3", "15", "active", "R stops at 15 because 2 + 15 = 17 is now under target 18."},
                                        new String[]{"4", "18", "dim", "Ruled out: 2 + 18 = 20 > 18."},
                                        new String[]{"5", "22", "dim", "Ruled out: 2 + 22 = 24 > 18."}
                                ),
                                List.of(new Object[]{0, "L", "#38BDF8"}, new Object[]{3, "R", "#F472B6"}),
                                null, null)),
                stage("THE_MOVEMENT", "Sum 17 Is Too Small -> Slide L Right to 7", "7 + 15 = 22 (Too big)",
                        "Now 2 + 15 = 17 is smaller than 18. Because 15 couldn't even reach 18 with 2, drop 2 and slide L right to 7! Check 7 + 15 = 22 (too big again).",
                        "Every single step permanently rules out one impossible element.",
                        9,
                        arrayFrame("2 is ruled out -> L moves to 7; 7 + 15 = 22 > 18", "7 + 15 = 22 (Too big -> slide R left)",
                                List.of(
                                        new String[]{"0", "2", "dim", "Ruled out: pairing 2 with R (15) only reached 17 < 18."},
                                        new String[]{"1", "7", "active", "L advances right to 7 to increase the pair sum."},
                                        new String[]{"2", "11", "normal"},
                                        new String[]{"3", "15", "active", "Paired with L=7 gives 22, which is > 18."},
                                        new String[]{"4", "18", "dim"},
                                        new String[]{"5", "22", "dim"}
                                ),
                                List.of(new Object[]{1, "L", "#38BDF8"}, new Object[]{3, "R", "#F472B6"}),
                                null, null)),
                stage("THE_SNAP", "Slide R Left to 11 -> 7 + 11 = 18!", "Match Found: 7 + 11 = 18",
                        "Slide R one slot left from 15 onto 11. Add them up: 7 + 11 = 18! Exact target hit in just 5 quick finger slides instead of checking all 15 pairs.",
                        "L and R meet straight on the exact matching pair.",
                        8,
                        arrayFrame("L=7 and R=11 sum to exact target 18!", "7 + 11 = 18 (Found!)",
                                List.of(
                                        new String[]{"0", "2", "dim"},
                                        new String[]{"1", "7", "goal", "Selected! 7 + 11 hits exact target 18."},
                                        new String[]{"2", "11", "goal", "Selected! R slid left onto 11 to match 7 + 11 = 18."},
                                        new String[]{"3", "15", "dim", "Dropped after 7 + 15 = 22 exceeded target 18."},
                                        new String[]{"4", "18", "dim"},
                                        new String[]{"5", "22", "dim"}
                                ),
                                List.of(new Object[]{1, "L", "#10B981"}, new Object[]{2, "R", "#10B981"}),
                                null, List.<Object[]>of(new Object[]{1, 2, "7 + 11 = 18"}))),
                stage("INVARIANT_TAKEAWAY", "Too Big -> R Left; Too Small -> L Right", "Single O(N) inward sweep",
                        "Sorting lets one comparison rule out an entire row or column of pairs at once. Too big moves R left; too small moves L right.",
                        "Sorted order turns nested pair search into two inward fingers.",
                        7,
                        arrayFrame("Complete sorted array convergence rule", "Sum > target: R-- | Sum < target: L++",
                                List.of(
                                        new String[]{"0", "2", "normal"}, new String[]{"1", "7", "goal"},
                                        new String[]{"2", "11", "goal"}, new String[]{"3", "15", "normal"},
                                        new String[]{"4", "18", "normal"}, new String[]{"5", "22", "normal"}
                                ),
                                List.of(new Object[]{1, "L", "#10B981"}, new Object[]{2, "R", "#10B981"}),
                                null, null))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture two fingers starting at opposite ends of a sorted row of cards.",
                stages,
                buildNarrationFromStages("Picture two fingers on sorted cards.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When 2 + 22 = 24 was larger than target 18, which finger moved and why?",
                List.of(
                        "Right finger moved left because 22 paired with even the smallest element is already too large",
                        "Left finger moved right to make the sum larger",
                        "Both fingers moved outward",
                        "Right finger stayed on 22 and skipped 2"
                ),
                0,
                "In a sorted list, sliding the right pointer left monotonically decreases the sum."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "while (left < right) { int sum = arr[left] + arr[right]; if (sum == target) return ...; if (sum > target) right--; else left++; }",
                "O(N)",
                "O(1)",
                """
                public int[] twoSumSorted(int[] numbers, int target) {
                    int left = 0, right = numbers.length - 1;
                    while (left < right) {
                        int sum = numbers[left] + numbers[right];
                        if (sum == target) return new int[]{left, right};
                        if (sum > target) right--;
                        else left++;
                    }
                    return new int[]{-1, -1};
                }
                """
        );
        return new SpatialMentalModelDto("Two-Pointer Inward Convergence", "ARRAY_TRACK", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createStackFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A vertical glass cylinder holding descending blocks [30, 20]. New blocks drop in from the top.",
                "Vertical monotonic stack where larger incoming blocks pop smaller ones.",
                "Keep blocks strictly descending from bottom to top.",
                List.of(
                        new SpatialComponentDto("Stack Cylinder", "Top", "Vertical container", "#A855F7"),
                        new SpatialComponentDto("Incoming Block", "25", "Entering from top", "#F59E0B")
                ),
                List.of("30", "20", "-> 25")
        );
        prime.setSvgVisual(buildArchetypeSvg("Monotonic Stack", "STACK_VERTICAL", "Pop smaller top items until top >= incoming"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Vertical Cylinder Holding [30, 20]", "Bottom=30, Top=20",
                        "Picture a narrow vertical cylinder on your desk. Block 30 sits on the bottom, and smaller block 20 sits on top of it — strictly decreasing upward.",
                        "Only the top block is ever visible or removable.",
                        8,
                        stackFrame("Stack holds [30, 20] from bottom to top", "Incoming block 25 waits at the top",
                                List.of(new String[]{"30 (Bottom)", "match"}, new String[]{"20", "normal"}),
                                new String[]{"25", "active"}, null, 0, 0, "")),
                stage("FIRST_EVALUATION", "Block 25 Enters -> 20 Is Smaller!", "Compare 25 vs Top (20)",
                        "Drop block 25 in from the top. Before it can land, check the top block: 20 is smaller than 25! Keeping 20 underneath 25 would break descending order.",
                        "Incoming block removes every smaller block sitting in its way.",
                        8,
                        stackFrame("25 > 20 pops block 20 out of the cylinder", "20 < 25 -> Pop 20!",
                                List.<String[]>of(new String[]{"30", "match"}),
                                new String[]{"25", "active"},
                                List.<String[]>of(new String[]{"20", "Popped (20 < 25)"}), 0, 0, "")),
                stage("THE_MOVEMENT", "Block 25 Lands Cleanly on 30", "30 > 25 -> Stop popping & Push",
                        "With 20 gone, block 25 now faces block 30. Since 30 is larger than 25, 30 stays put and 25 rests right on top of it.",
                        "Stop popping the moment you meet a block bigger than or equal to the incoming block.",
                        8,
                        stackFrame("30 > 25 holds, so 25 settles onto 30", "Stack is now [30, 25]",
                                List.of(new String[]{"30 (Bottom)", "match"}, new String[]{"25", "goal"}),
                                null,
                                List.<String[]>of(new String[]{"20", "Popped"}), 0, 0, "")),
                stage("THE_SNAP", "Why It Runs in Linear Time", "Each block pushed & popped once",
                        "Even though there is a loop removing blocks, once block 20 pops out it NEVER re-enters. Every element enters at most once and leaves at most once!",
                        "Each item enters once and pops at most once -> fast single pass.",
                        8,
                        stackFrame("Final clean descending stack [30, 25]", "Descending rule preserved!",
                                List.of(new String[]{"30 (Bottom)", "match"}, new String[]{"25", "goal"}),
                                null, null, 0, 0, "")),
                stage("INVARIANT_TAKEAWAY", "While Top < Incoming, Pop; Then Push", "While top < x: pop(); push(x);",
                        "Whenever you want the next taller person or bigger number, keep a descending stack: pop anyone shorter than the newcomer, then push the newcomer on top.",
                        "Each newcomer resolves the waiting shorter items underneath it.",
                        7,
                        stackFrame("Monotonic descending stack invariant", "Pop smaller -> Push current",
                                List.of(new String[]{"30 (Bottom)", "match"}, new String[]{"25", "goal"}),
                                null, null, 0, 0, ""))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture a vertical cylinder where blocks must shrink from bottom to top.",
                stages,
                buildNarrationFromStages("Picture a vertical cylinder holding [30, 20].", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When block 25 dropped into the cylinder containing [30, 20], what happened to block 20?",
                List.of(
                        "Block 20 was popped/ejected because it was smaller than 25",
                        "Block 20 remained on top of block 25",
                        "Both blocks 20 and 30 were removed",
                        "Block 25 was discarded"
                ),
                0,
                "In a monotonic decreasing stack, an incoming larger item pops all smaller items until the top is >= incoming."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "while (!stack.isEmpty() && stack.peek() < x) { stack.pop(); } stack.push(x);",
                "O(N)",
                "O(N)",
                """
                public int[] nextGreaterElement(int[] nums) {
                    Deque<Integer> stack = new ArrayDeque<>();
                    for (int x : nums) {
                        while (!stack.isEmpty() && stack.peek() < x) {
                            stack.pop();
                        }
                        stack.push(x);
                    }
                    return nums;
                }
                """
        );
        return new SpatialMentalModelDto("Monotonic Stack Compression", "STACK_VERTICAL", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createTreeFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A sorted decision tree starting at root 50. Smaller keys branch left; larger keys branch right.",
                "Binary Search Tree where every comparison cuts the remaining tree in half.",
                "Search for target key 30 in the Binary Search Tree.",
                List.of(
                        new SpatialComponentDto("Root Node", "50", "Top entry point", "#38BDF8"),
                        new SpatialComponentDto("Left Branch", "< node", "Smaller keys", "#F59E0B"),
                        new SpatialComponentDto("Target Node", "30", "Goal key", "#10B981")
                ),
                List.of("50", "25", "75", "10", "30")
        );
        prime.setSvgVisual(buildArchetypeSvg("Binary Search Tree Lookup", "TREE_HIERARCHY", "Target < node -> Left | Target > node -> Right"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Start at Root 50 Looking for 30", "Compare 30 vs 50",
                        "Picture the Binary Search Tree rooted at 50: everything smaller than 50 sits in the left branch, and everything larger sits in the right branch. You are looking for 30.",
                        "One comparison at a node eliminates an entire half of the tree.",
                        8,
                        nodeGraphFrame("TREE", "Start at root 50 searching for target 30", "Compare target 30 with root 50",
                                List.of(
                                        new Object[]{"50", "50", "start", 50, 18, "start"},
                                        new Object[]{"25", "25", "", 28, 52, "normal"},
                                        new Object[]{"75", "75", "", 72, 52, "normal"},
                                        new Object[]{"10", "10", "", 16, 84, "normal"},
                                        new Object[]{"30", "30", "target?", 40, 84, "normal"}
                                ),
                                List.of(
                                        new Object[]{"50", "25", "< 50", "normal", false},
                                        new Object[]{"50", "75", "> 50", "normal", false},
                                        new Object[]{"25", "10", "< 25", "normal", false},
                                        new Object[]{"25", "30", "> 25", "normal", false}
                                ))),
                stage("FIRST_EVALUATION", "30 < 50 -> Go Left (Ignore All of 75)", "Discard right subtree",
                        "Compare 30 with 50. Since 30 is smaller than 50, 30 CANNOT exist anywhere on the right side (75 and up). Step down the left edge to 25.",
                        "Smaller always goes left; right side is completely ignored.",
                        8,
                        nodeGraphFrame("TREE", "30 < 50: take left branch to 25 and discard 75", "30 < 50 -> move left to 25",
                                List.of(
                                        new Object[]{"50", "50", "visited", 50, 18, "start"},
                                        new Object[]{"25", "25", "current", 28, 52, "active"},
                                        new Object[]{"75", "75", "ignored", 72, 52, "dim"},
                                        new Object[]{"10", "10", "", 16, 84, "normal"},
                                        new Object[]{"30", "30", "", 40, 84, "normal"}
                                ),
                                List.of(
                                        new Object[]{"50", "25", "30 < 50", "active", false},
                                        new Object[]{"50", "75", "", "dim", false},
                                        new Object[]{"25", "10", "", "normal", false},
                                        new Object[]{"25", "30", "", "normal", false}
                                ))),
                stage("THE_MOVEMENT", "At 25: 30 > 25 -> Go Right!", "Found 30!",
                        "At node 25, compare again: 30 is larger than 25! Step down the right branch and you land straight on 30.",
                        "Larger always goes right.",
                        8,
                        nodeGraphFrame("TREE", "30 > 25: take right branch -> landed on 30!", "30 > 25 -> Found 30!",
                                List.of(
                                        new Object[]{"50", "50", "", 50, 18, "match"},
                                        new Object[]{"25", "25", "30 > 25", 28, 52, "match"},
                                        new Object[]{"75", "75", "", 72, 52, "dim"},
                                        new Object[]{"10", "10", "ignored", 16, 84, "dim"},
                                        new Object[]{"30", "30", "FOUND!", 40, 84, "goal"}
                                ),
                                List.of(
                                        new Object[]{"50", "25", "left", "active", false},
                                        new Object[]{"50", "75", "", "dim", false},
                                        new Object[]{"25", "10", "", "dim", false},
                                        new Object[]{"25", "30", "right", "active", false}
                                ))),
                stage("INVARIANT_TAKEAWAY", "Follow One Root-to-Leaf Path", "Only visit H nodes",
                        "Every node acts like a signpost: go left if smaller, go right if larger. You only walk a single path straight down to the answer.",
                        "Signpost rule: smaller -> left, larger -> right.",
                        7,
                        nodeGraphFrame("TREE", "Single path 50 -> 25 -> 30 finds target in 3 comparisons", "Left < Node < Right",
                                List.of(
                                        new Object[]{"50", "50", "1", 50, 18, "start"},
                                        new Object[]{"25", "25", "2", 28, 52, "match"},
                                        new Object[]{"75", "75", "", 72, 52, "dim"},
                                        new Object[]{"10", "10", "", 16, 84, "dim"},
                                        new Object[]{"30", "30", "3 (Done)", 40, 84, "goal"}
                                ),
                                List.of(
                                        new Object[]{"50", "25", "left", "active", false},
                                        new Object[]{"50", "75", "", "dim", false},
                                        new Object[]{"25", "10", "", "dim", false},
                                        new Object[]{"25", "30", "right", "active", false}
                                )))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture a sorted tree rooted at 50 where smaller goes left and larger goes right.",
                stages,
                buildNarrationFromStages("Picture a sorted tree rooted at 50.", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When standing at node 25 searching for 30, which branch did you take and why?",
                List.of(
                        "Down the right branch, because 30 is greater than 25",
                        "Down the left branch, because 30 is less than 50",
                        "Back up to root 50",
                        "Across to node 75"
                ),
                0,
                "In a BST, any key larger than the current node lies in its right subtree."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "while (node != null && node.val != target) { node = (target < node.val) ? node.left : node.right; }",
                "O(log N)",
                "O(1)",
                """
                public TreeNode searchBST(TreeNode root, int val) {
                    while (root != null && root.val != val) {
                        root = (val < root.val) ? root.left : root.right;
                    }
                    return root;
                }
                """
        );
        return new SpatialMentalModelDto("Binary Search Tree Navigation", "TREE_HIERARCHY", prime, audio, probe, code);
    }

    private SpatialMentalModelDto createSlidingWindowFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A row of numbers [1, 3, 2, 5, 1, 1, 2] with an adjustable frame [L .. R] sliding across them.",
                "Expandable frame [L..R] growing right to reach sum >= 7, then shrinking left.",
                "Find the shortest contiguous window whose sum is >= 7.",
                List.of(
                        new SpatialComponentDto("Left Edge", "L", "Shrinks invalidating slack", "#EF4444"),
                        new SpatialComponentDto("Right Edge", "R", "Expands to reach sum >= 7", "#10B981")
                ),
                List.of("1", "3", "2", "5", "1", "1", "2")
        );
        prime.setSvgVisual(buildArchetypeSvg("Elastic Sliding Window", "ARRAY_TRACK", "Expand R to satisfy condition; shrink L to minimize length"));

        List<SpatialStageDto> stages = List.of(
                stage("ORIENTATION", "Stretch Right Edge R Until Sum >= 7", "Window [1, 3, 2, 5] -> sum = 11",
                        "Place a frame around [1, 3, 2, 5, 1, 1, 2] starting at the left. Stretch the right edge R across 1, 3, 2, and 5 until the total inside hits 11 (which is >= 7!).",
                        "Keep stretching right until the window finally meets the target.",
                        8,
                        arrayFrame("Right edge expands across [1, 3, 2, 5] -> sum = 11 >= 7", "Window len = 4, sum = 11",
                                List.of(
                                        new String[]{"0", "1", "active"}, new String[]{"1", "3", "active"},
                                        new String[]{"2", "2", "active"}, new String[]{"3", "5", "active"},
                                        new String[]{"4", "1", "normal"}, new String[]{"5", "1", "normal"}, new String[]{"6", "2", "normal"}
                                ),
                                List.of(new Object[]{0, "L", "#EF4444"}, new Object[]{3, "R", "#10B981"}),
                                new int[]{0, 3}, null)),
                stage("FIRST_EVALUATION", "Now Shrink Left Edge L to Trim Extra", "Drop 1 -> [3, 2, 5] sum = 10",
                        "Sum 11 has slack! Pull the left edge L right by one slot to drop the 1. The window [3, 2, 5] has sum 10 (still >= 7) and length 3!",
                        "Once valid, pull L inward to see if a shorter window still passes.",
                        8,
                        arrayFrame("Drop leftmost 1: [3, 2, 5] has sum 10 >= 7 (length 3)", "Best len = 3",
                                List.of(
                                        new String[]{"0", "1", "dim"}, new String[]{"1", "3", "match"},
                                        new String[]{"2", "2", "match"}, new String[]{"3", "5", "match"},
                                        new String[]{"4", "1", "normal"}, new String[]{"5", "1", "normal"}, new String[]{"6", "2", "normal"}
                                ),
                                List.of(new Object[]{1, "L", "#EF4444"}, new Object[]{3, "R", "#10B981"}),
                                new int[]{1, 3}, null)),
                stage("THE_MOVEMENT", "Shrink L Again -> [2, 5] Hits Exact Sum 7!", "Length shrinks to 2!",
                        "Pull L past 3! Now the window is just [2, 5] with sum 7 (>= 7) and length 2. Pulling L again leaves [5] (sum 5 < 7), so L stops.",
                        "Stop shrinking the moment the window drops below the target.",
                        9,
                        arrayFrame("Drop 3 -> [2, 5] gives sum = 7 with length 2!", "New best length = 2",
                                List.of(
                                        new String[]{"0", "1", "dim"}, new String[]{"1", "3", "dim"},
                                        new String[]{"2", "2", "goal"}, new String[]{"3", "5", "goal"},
                                        new String[]{"4", "1", "normal"}, new String[]{"5", "1", "normal"}, new String[]{"6", "2", "normal"}
                                ),
                                List.of(new Object[]{2, "L", "#EF4444"}, new Object[]{3, "R", "#10B981"}),
                                new int[]{2, 3}, null)),
                stage("INVARIANT_TAKEAWAY", "Expand R to Explore, Shrink L to Tighten", "Both edges only move right -> O(N)",
                        "Neither edge ever moves backward. R walks once from left to right; L walks once behind it — checking every minimal window in one fast pass.",
                        "R expands to qualify; L shrinks to optimize.",
                        7,
                        arrayFrame("Shortest valid subarray found: [2, 5] (length 2)", "Minimum length = 2",
                                List.of(
                                        new String[]{"0", "1", "normal"}, new String[]{"1", "3", "normal"},
                                        new String[]{"2", "2", "goal"}, new String[]{"3", "5", "goal"},
                                        new String[]{"4", "1", "normal"}, new String[]{"5", "1", "normal"}, new String[]{"6", "2", "normal"}
                                ),
                                List.of(new Object[]{2, "L", "#10B981"}, new Object[]{3, "R", "#10B981"}),
                                new int[]{2, 3}, null))
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture an adjustable window frame expanding right and shrinking left.",
                stages,
                buildNarrationFromStages("Picture an adjustable frame on [1, 3, 2, 5, 1, 1, 2].", stages)
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When the sliding window satisfies sum >= 7, why do we advance the left edge L instead of resetting?",
                List.of(
                        "To shrink away extra elements on the left and find the shortest valid window ending at R without recounting",
                        "Because R must move backwards",
                        "To reset the running sum to zero",
                        "To double the window size"
                ),
                0,
                "Both L and R only move forward, keeping the total work linear O(N)."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "for (int r = 0; r < n; r++) { sum += nums[r]; while (sum >= target) { minLen = Math.min(minLen, r - l + 1); sum -= nums[l++]; } }",
                "O(N)",
                "O(1)",
                """
                public int minSubArrayLen(int target, int[] nums) {
                    int left = 0, sum = 0, minLen = Integer.MAX_VALUE;
                    for (int right = 0; right < nums.length; right++) {
                        sum += nums[right];
                        while (sum >= target) {
                            minLen = Math.min(minLen, right - left + 1);
                            sum -= nums[left++];
                        }
                    }
                    return minLen == Integer.MAX_VALUE ? 0 : minLen;
                }
                """
        );

        return new SpatialMentalModelDto("Elastic Sliding Window", "ARRAY_TRACK", prime, audio, probe, code);
    }

    private String buildNarrationFromStages(String intro, List<SpatialStageDto> stages) {
        StringBuilder sb = new StringBuilder(intro != null ? intro.trim() : "");
        for (SpatialStageDto s : stages) {
            if (s.getInstruction() != null && !s.getInstruction().isBlank()) {
                if (sb.length() > 0) sb.append(" ");
                sb.append(s.getInstruction().trim());
            }
        }
        return sb.toString().trim();
    }

    private String buildArchetypeSvg(SpatialMentalModelDto dto) {
        String topic = dto != null && dto.getTopic() != null ? dto.getTopic() : "Algorithm Visualization";
        String archetype = dto != null && dto.getArchetype() != null ? dto.getArchetype() : "ARRAY_TRACK";
        String constraint = dto != null && dto.getSpatialPrime() != null && dto.getSpatialPrime().getTargetOrConstraint() != null
                ? dto.getSpatialPrime().getTargetOrConstraint() : "Visual Invariant";
        return buildArchetypeSvg(topic, archetype, constraint);
    }

    private String buildArchetypeSvg(String rawTopic, String rawArchetype, String rawConstraint) {
        String topic = escapeXml(rawTopic);
        String archetype = rawArchetype != null ? rawArchetype.toUpperCase(Locale.ROOT) : "ARRAY_TRACK";
        String constraint = escapeXml(rawConstraint);

        if (archetype.contains("GRID") || archetype.contains("MATRIX")) {
            return String.format("""
                <svg viewBox="0 0 600 220" width="100%%" height="auto" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">
                  <rect width="600" height="220" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <text x="24" y="28" fill="#E5E5E5" font-size="13" font-weight="700">%s</text>
                  <text x="24" y="195" fill="#A8A29E" font-size="11">%s</text>
                </svg>
                """, topic, constraint);
        }

        return String.format("""
            <svg viewBox="0 0 600 220" width="100%%" height="auto" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">
              <rect width="600" height="220" rx="8" fill="#141413" stroke="#2B2A27"/>
              <text x="24" y="28" fill="#E5E5E5" font-size="13" font-weight="700">%s</text>
              <text x="24" y="195" fill="#A8A29E" font-size="11">%s</text>
            </svg>
            """, topic, constraint);
    }

    private String escapeXml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
