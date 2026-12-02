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

    @Value("${groq.api.model:qwen/qwen3.8-27b}")
    private String groqModel = "qwen/qwen3.8-27b";

    @Value("${groq.api.backup-model:openai/gpt-oss-120b}")
    private String groqBackupModel = "openai/gpt-oss-120b";

    @Value("${groq.api.timeout-seconds:25}")
    private int groqTimeoutSeconds = 25;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    // In-memory cache for ultra-fast response
    private final Map<String, SpatialMentalModelDto> cache = new ConcurrentHashMap<>();

    private boolean isValidSvg(String svg) {
        if (svg == null || svg.isBlank()) return false;
        String trimmed = svg.trim();
        if (!trimmed.contains("<svg") || !trimmed.contains("</svg>")) return false;
        if (trimmed.length() < 450) return false;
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
        if (content.isEmpty()) {
            return generateFallback("Algorithm / Data Structure", "Two Pointer or Traversal Concept");
        }

        String cacheKey = ("v8|" + content + "|" + (request.getDocumentTitle() != null ? request.getDocumentTitle() : "")).toLowerCase(Locale.ROOT);
        SpatialMentalModelDto cached = cache.get(cacheKey);
        if (cached != null && cached.getSpatialPrime() != null 
                && isValidSvg(cached.getSpatialPrime().getSvgVisual())) {
            log.info("SpatialMentalModelService: Valid SVG Cache hit for snippet (length={})", content.length());
            return cached;
        }

        // Try primary Groq model
        try {
            SpatialMentalModelDto dto = callGroq(content, request.getContext(), request.getDocumentTitle(), groqModel);
            if (dto != null) {
                cache.put(cacheKey, dto);
                return dto;
            }
        } catch (Exception e1) {
            log.warn("SpatialMentalModelService: Primary Groq model {} failed: {}", groqModel, e1.getMessage());
            // Try backup model
            try {
                SpatialMentalModelDto backupDto = callGroq(content, request.getContext(), request.getDocumentTitle(), groqBackupModel);
                if (backupDto != null) {
                    cache.put(cacheKey, backupDto);
                    return backupDto;
                }
            } catch (Exception e2) {
                log.warn("SpatialMentalModelService: Backup Groq model {} failed: {}", groqBackupModel, e2.getMessage());
            }
        }

        // Graceful domain-specific fallback
        SpatialMentalModelDto fallback = generateFallback(content, request.getContext());
        cache.put(cacheKey, fallback);
        return fallback;
    }

    private SpatialMentalModelDto callGroq(String content, String context, String docTitle, String model) throws Exception {
        ObjectNode reqBody = objectMapper.createObjectNode();
        reqBody.put("model", model);
        reqBody.put("temperature", 0.25);
        reqBody.put("max_tokens", 1800);

        ObjectNode responseFormat = reqBody.putObject("response_format");
        responseFormat.put("type", "json_object");

        String systemPrompt = """
                You are a world-class teacher and visual thinker (in the style of Richard Feynman and 3Blue1Brown).
                The developer has selected an excerpt, algorithm, or problem from a technical computer science book or problem workspace.
                Your job is to identify the ENTIRE algorithmic problem and build an intuitive, crystal-clear, plain-English MENTAL SIMULATION STORY for the human brain to visualize effortlessly in 15 seconds.

                ### 5 ABSOLUTE LAWS FOR INTUITIVE VISUAL SIMULATION (MANDATORY):
                1. STRICTLY FORBIDDEN: NO CODE SYNTAX OR PROGRAMMING JARGON IN THE STORY!
                   - NEVER write: 'dp', 'dp[i]', 'dp[r][c]', 'dp[0]=0', 'matrix[i][j]', 'nums[k]', 'O(N)', 'modulo', '10^9+7', 'base case', 'recurrence relation'.
                   - Code syntax is completely un-visualizable in human imagination and feels robotic. Step 4 handles code. Step 2 is STRICTLY for the mind's eye!
                2. STRICTLY FORBIDDEN: NO ARTIFICIAL FANTASY OR SCI-FI CLICHES!
                   - NEVER write about: 'colossal stone staircases', 'dark abyss', 'golden bridges', 'low resonant frequencies', 'energy accumulation', 'cosmic gateways', 'gravity chambers', 'mystical runes'.
                   - Keep everything grounded in physical, everyday reality that anyone can picture.
                3. STRICT MANDATE FOR GRIDS & PATH COUNTING (Unique Paths, Obstacles, Grid DP):
                   - NEVER USE A SINGLE ROBOT, WALKER, OR PERSON WALKING FOR COUNTING PATHS! A single walker takes one path and cannot be in multiple places at once, making 'summing incoming paths on each tile' baffling and unnatural to visualize.
                   - ALWAYS USE WATER FLOW / FLUID CHANNELS / PIPE NETWORKS:
                     * A water tap turns on at the start tile (1 continuous stream = 1 path).
                     * Gravity channels water only Right and Down along channels.
                     * Obstacles, potholes, or walls are CLOSED VALVES or SOLID BLOCKS that stop water completely (flow = 0).
                     * At every open junction/tile, incoming water streams MERGE: `Flow = Top Channel + Left Channel`.
                     * The exit drain collects the total water volume: that is the exact number of unique paths!
                4. MANDATORY CONCRETE ARITHMETIC (SHOW THE MATH PHYSICALLY):
                   - NEVER use vague evasions like: 'the number written on the tile tells you', 'it accumulates routes', 'it calculates the total ways'.
                   - YOU MUST CALCULATE AND STATE THE CONCRETE NUMBERS ON THE SAMPLE!
                     * Example: 'The tile right of the obstacle receives 1 from above + 0 from the blocked rock = 1. The tile below receives 0 + 1 = 1. Both streams pour into the exit drain: 1 + 1 = 2!'
                     * The learner must see the actual numbers calculate before their eyes in 15 seconds!
                5. PLAIN, SIMPLE, DAY-TO-DAY ENGLISH & REAL-WORLD METAPHORS:
                   - Number/Digit/Count DP -> Typing a PIN on a keypad with a running scoreboard, or rolling dice to hit a target.
                   - Knapsack / Coin Change -> Packing a backpack with fixed weight limits, or buying items with coins from a vending machine.
                   - Grids & Paths -> Water pipes/channels flowing Right and Down, merging at junctions; obstacles block flow to 0.
                   - Two Pointers -> Two sliding bookends on a bookshelf moving inward toward each other.
                   - Monotonic Stack -> People in a movie theater ticket line where tall people block the view of shorter people behind them.
                   - Trees / Graphs -> Water pipes branching into rooms, or delivery couriers fanning out along roads.

                ### CINEMATIC 5-ACT STORY DIRECTING (PLAIN ENGLISH):
                - Act I · THE SETUP: The tangible physical layout on a table, the start tap, the exit drain, and any obstacles (e.g. 3x3 channel grid, tap at (0,0), exit drain at (2,2), stone block at (1,1)).
                - Act II · THE FIRST MOVE: The tap turns on (1 stream), splitting along the initial open channels (e.g. 1 stream East, 1 stream South).
                - Act III · THE STEP-BY-STEP FLOW: Concrete numbers! How water bypasses the obstacle (0 flow) and side channels accumulate (1 + 0 = 1).
                - Act IV · THE CONVERGENCE LOCK: Streams pour into the destination drain, adding up to the exact final answer (e.g. 1 + 1 = 2 paths!).
                - Act V · THE GOLDEN TAKEAWAY: The memorable 1-sentence physical rule of thumb (e.g. 'Tile = Top + Left; Obstacle = 0').

                Keep each act to 2-3 clear, punchy, everyday sentences. Talk like an expert friend explaining over coffee.
                For actionHighlight: Provide a crisp 3-6 word caption describing the physical action and key number (e.g. 'Tap splits: 1 East, 1 South' or 'Exit merges: 1 + 1 = 2 paths'). NEVER write robotic exercise instructions like 'Locate start and goal' or 'First move options'.

                You MUST return STRICT JSON adhering to this exact schema:
                {
                  "topic": "<Concise name of the pattern, e.g. Unique Paths II (Grid with Obstacles)>",
                  "archetype": "<ARRAY_TRACK | STACK_VERTICAL | TREE_HIERARCHY | GRID_MATRIX | GRAPH_NETWORK | CONCURRENCY_PIPELINE>",
                  "spatialPrime": {
                    "visualAnchor": "<1-2 sentences describing the physical coordinate space>",
                    "geometrySummary": "<Short summary of the visual representation>",
                    "targetOrConstraint": "<The key constraint, goal, or target>",
                    "components": [
                      { "name": "<e.g. Water Tap>", "symbol": "Tap", "initialPosition": "<e.g. Tile (0,0)>", "color": "#38BDF8" },
                      { "name": "<e.g. Exit Drain>", "symbol": "Exit", "initialPosition": "<e.g. Tile (2,2)>", "color": "#10B981" }
                    ],
                    "svgVisual": "<Optional concise SVG, or leave as empty string '' — server synthesizes a pixel-perfect archetype diagram automatically>",
                    "initialElements": ["Base=0", "Step 1", "..."]
                  },
                  "audioScript": {
                    "intro": "Picture the physical space in front of you. Take a slow breath and ground your senses.",
                    "stages": [
                      {
                        "phase": "ORIENTATION",
                        "instruction": "<Sensory visual setup with physical dimensions, coordinates, and textures>",
                        "durationSeconds": 8,
                        "actionHighlight": "<Crisp 3-6 word physical caption>"
                      },
                      {
                        "phase": "FIRST_EVALUATION",
                        "instruction": "<Initial physical step and directional vector rules with concrete quantities>",
                        "durationSeconds": 9,
                        "actionHighlight": "<Initial split / first step>"
                      },
                      {
                        "phase": "THE_MOVEMENT",
                        "instruction": "<Concrete physical trace of updates, barriers, or compounding flow with exact numbers (e.g. 1 + 0 = 1)>",
                        "durationSeconds": 11,
                        "actionHighlight": "<Compounding movement / arithmetic>"
                      },
                      {
                        "phase": "THE_SNAP",
                        "instruction": "<Convergence into destination with the exact final physical count (e.g. 1 + 1 = 2) and snap of resolution>",
                        "durationSeconds": 10,
                        "actionHighlight": "<Target reached with exact count>"
                      },
                      {
                        "phase": "INVARIANT_TAKEAWAY",
                        "instruction": "<Universal physical rule and invariant in plain English. End with a memorable takeaway.>",
                        "durationSeconds": 8,
                        "actionHighlight": "<Invariant takeaway>"
                      }
                    ],
                    "fullNarrationText": ""
                  },
                  "realityProbe": {
                    "question": "<A sharp question testing a specific state or mechanic during the walkthrough>",
                    "options": [
                      "<Option A (Correct)>",
                      "<Option B>",
                      "<Option C>",
                      "<Option D>"
                    ],
                    "correctOptionIndex": 0,
                    "explanation": "<Why option A is correct based on the spatial invariants>"
                  },
                  "codeBridge": {
                    "invariantSummary": "<Mathematical recurrence condition>",
                    "timeComplexity": "<e.g. O(m * n)>",
                    "spaceComplexity": "<e.g. O(n)>",
                    "starterSnippet": "<Concise 4-6 line implementation snippet>"
                  }
                }
                """;

        String userPrompt = String.format(
                """
                Document Title: %s
                Selected User Excerpt / Anchor:
                \"\"\"
                %s
                \"\"\"

                Expanded Textbook / Document Context (Use this to reconstruct the entire problem statement, inputs, and constraints):
                \"\"\"
                %s
                \"\"\"

                EXECUTION DIRECTIVE:
                1. Reconstruct the complete concrete problem setup with a concrete sample input (e.g. for grid/path problems, use a 3x3 grid with start (0,0), goal (2,2), and obstacle at (1,1); for coin problems, use coins [1, 2, 5] targeting 11).
                2. In spatialPrime, describe the physical coordinate anchor, initial components, and target constraint.
                3. In audioScript stages, write an intuitive, crystal-clear story across the 5 acts in PLAIN, SIMPLE, DAY-TO-DAY ENGLISH:
                   - For grid/path counting: USE WATER FLOW / PIPE CHANNELS. FORBIDDEN: Single robot/walker.
                   - CALCULATE CONCRETE NUMBERS explicitly in the story (e.g. state 1 + 0 = 1, 0 + 1 = 1, 1 + 1 = 2). NO vague phrases like 'the number written on the tile tells you'.
                   - actionHighlight must be a punchy 3-6 word caption (e.g. 'Exit merges: 1 + 1 = 2 paths'), NOT instructions like 'Locate start and goal'.
                   - NO fantasy/sci-fi cliches (no 'abyss', 'stone staircases', 'energy', 'golden bridges'). NO code syntax (no 'dp', 'modulo', 'recurrence').
                4. In realityProbe, write a sharp multiple-choice question testing the reader's mental simulation.
                5. In codeBridge, provide the formal mathematical recurrence, complexities, and starter code.
                6. Leave fullNarrationText as an empty string "" (the server auto-generates full narration text from the stages).

                Synthesize the complete Spatial Mental Model for the entire problem.
                """,
                docTitle != null && !docTitle.isBlank() ? docTitle : "Computer Science Curriculum",
                content,
                context != null && !context.isBlank() ? context : "N/A"
        );

        ArrayNode messages = reqBody.putArray("messages");
        ObjectNode sysMsg = messages.addObject();
        sysMsg.put("role", "system");
        sysMsg.put("content", systemPrompt);

        ObjectNode usrMsg = messages.addObject();
        usrMsg.put("role", "user");
        usrMsg.put("content", userPrompt);

        String requestJson = objectMapper.writeValueAsString(reqBody);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(groqApiUrl))
                .timeout(Duration.ofSeconds(groqTimeoutSeconds > 0 ? groqTimeoutSeconds : 25))
                .header("Authorization", "Bearer " + groqApiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", "BuildStackLab-SpatialMemory/1.0")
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
        return normalizeModel(dto, content);
    }

    private SpatialMentalModelDto normalizeModel(SpatialMentalModelDto dto, String content) {
        if (dto == null) {
            return generateFallback(content, "");
        }

        // Ensure SpatialPrime & Dynamic SVG
        if (dto.getSpatialPrime() == null) {
            SpatialMentalModelDto fb = generateFallback(content, "");
            dto.setSpatialPrime(fb.getSpatialPrime());
        } else if (!isValidSvg(dto.getSpatialPrime().getSvgVisual())) {
            dto.getSpatialPrime().setSvgVisual(buildArchetypeSvg(dto));
        }

        // Ensure AudioScript & Full Narration
        if (dto.getAudioScript() == null) {
            SpatialMentalModelDto fb = generateFallback(content, "");
            dto.setAudioScript(fb.getAudioScript());
        } else {
            if (dto.getAudioScript().getFullNarrationText() == null || dto.getAudioScript().getFullNarrationText().isBlank()) {
                StringBuilder sb = new StringBuilder();
                if (dto.getAudioScript().getIntro() != null && !dto.getAudioScript().getIntro().isBlank()) {
                    sb.append(dto.getAudioScript().getIntro().trim()).append(" ");
                }
                if (dto.getAudioScript().getStages() != null) {
                    for (SpatialStageDto stage : dto.getAudioScript().getStages()) {
                        if (stage.getInstruction() != null && !stage.getInstruction().isBlank()) {
                            sb.append(stage.getInstruction().trim()).append(" ");
                        }
                    }
                }
                dto.getAudioScript().setFullNarrationText(sb.toString().trim());
            }
        }

        // Ensure RealityProbe
        if (dto.getRealityProbe() == null || dto.getRealityProbe().getOptions() == null || dto.getRealityProbe().getOptions().isEmpty()) {
            SpatialMentalModelDto fb = generateFallback(content, "");
            dto.setRealityProbe(fb.getRealityProbe());
        }

        // Ensure CodeBridge
        if (dto.getCodeBridge() == null) {
            SpatialMentalModelDto fb = generateFallback(content, "");
            dto.setCodeBridge(fb.getCodeBridge());
        }

        return dto;
    }

    public SpatialMentalModelDto generateFallback(String content, String context) {
        String lower = (content + " " + (context != null ? context : "")).toLowerCase(Locale.ROOT);

        if (lower.contains("digit") || lower.contains("n-digit") || (lower.contains("sum") && lower.contains("count") && !lower.contains("coin"))) {
            return createDigitDpFallback();
        } else if (lower.contains("coin") || lower.contains("amount") || lower.contains("knapsack")) {
            return createCoinChangeFallback();
        } else if (lower.contains("graph") || lower.contains("dag") || lower.contains("all paths")) {
            return createGraphFallback();
        } else if (lower.contains("grid") || lower.contains("matrix") || lower.contains("path") || lower.contains("obstacle") || lower.contains("robot") || lower.contains("maze")) {
            return createGridMatrixFallback();
        } else if (lower.contains("stack") || lower.contains("monotonic")) {
            return createStackFallback();
        } else if (lower.contains("tree") || lower.contains("bst") || lower.contains("binary search tree")) {
            return createTreeFallback();
        } else if (lower.contains("window") || lower.contains("sliding")) {
            return createSlidingWindowFallback();
        } else {
            return createTwoPointerFallback();
        }
    }

    private String buildArchetypeSvg(SpatialMentalModelDto dto) {
        String topic = dto != null && dto.getTopic() != null ? escapeXml(dto.getTopic()) : "Dynamic Spatial Model";
        String archetype = dto != null && dto.getArchetype() != null ? dto.getArchetype().toUpperCase(Locale.ROOT) : "ARRAY_TRACK";
        String constraint = dto != null && dto.getSpatialPrime() != null && dto.getSpatialPrime().getTargetOrConstraint() != null 
                ? escapeXml(dto.getSpatialPrime().getTargetOrConstraint()) : "Algorithmic Invariant Flow";

        if (archetype.contains("GRID") || archetype.contains("MATRIX")) {
            return String.format("""
                <svg viewBox="0 0 600 240" width="100%%" height="auto" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#F59E0B"/></marker></defs>
                  <text x="30" y="30" fill="#E5E5E5" font-size="13" font-weight="700">%s</text>
                  <text x="570" y="30" text-anchor="end" fill="#F59E0B" font-size="11">GRID MATRIX TRANSITION</text>
                  <g transform="translate(60, 60)">
                    <rect x="0" y="0" width="80" height="48" rx="6" fill="rgba(56,189,248,0.2)" stroke="#38BDF8" stroke-width="2"/>
                    <text x="40" y="28" fill="#38BDF8" font-size="11" font-weight="700" text-anchor="middle">ORIGIN (0,0)</text>
                    <rect x="100" y="0" width="80" height="48" rx="6" fill="#1F1E1B" stroke="#383838"/>
                    <text x="140" y="28" fill="#A8A29E" font-size="11" text-anchor="middle">(0,1)</text>
                    <rect x="200" y="0" width="80" height="48" rx="6" fill="#1F1E1B" stroke="#383838"/>
                    <text x="240" y="28" fill="#A8A29E" font-size="11" text-anchor="middle">(0,2)</text>
                    <line x1="80" y1="24" x2="98" y2="24" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                    <line x1="180" y1="24" x2="198" y2="24" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                    <rect x="0" y="65" width="80" height="48" rx="6" fill="#1F1E1B" stroke="#383838"/>
                    <text x="40" y="93" fill="#A8A29E" font-size="11" text-anchor="middle">(1,0)</text>
                    <rect x="100" y="65" width="80" height="48" rx="6" fill="rgba(239,68,68,0.2)" stroke="#EF4444"/>
                    <text x="140" y="93" fill="#EF4444" font-size="11" font-weight="700" text-anchor="middle">BARRIER</text>
                    <rect x="200" y="65" width="80" height="48" rx="6" fill="rgba(16,185,129,0.25)" stroke="#10B981" stroke-width="2"/>
                    <text x="240" y="93" fill="#10B981" font-size="11" font-weight="700" text-anchor="middle">GOAL</text>
                    <line x1="40" y1="48" x2="40" y2="63" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  </g>
                  <rect x="380" y="60" width="190" height="135" rx="6" fill="#1A1917" stroke="#2B2A27"/>
                  <text x="400" y="85" fill="#F59E0B" font-size="11" font-weight="700">INVARIANT RULE</text>
                  <text x="400" y="110" fill="#38BDF8" font-size="10">● Start value = 1</text>
                  <text x="400" y="135" fill="#E5E5E5" font-size="9.5">● dp[r][c] = dp[r-1][c] + dp[r][c-1]</text>
                  <text x="400" y="160" fill="#10B981" font-size="10">★ Minimal/Total path snap</text>
                </svg>
                """, topic);
        }

        // Default: ARRAY_TRACK / LINEAR DP (Coin Change, Two Pointers, Substrings)
        return String.format("""
            <svg viewBox="0 0 600 240" width="100%%" height="auto" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">
              <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
              <defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#F59E0B"/></marker></defs>
              <text x="30" y="30" fill="#E5E5E5" font-size="13" font-weight="700">%s</text>
              <text x="570" y="30" text-anchor="end" fill="#F59E0B" font-size="11">MEMORY TRACK · LINEAR FLOW</text>
              <g transform="translate(40, 75)">
                <rect x="0" y="0" width="60" height="42" rx="4" fill="rgba(56,189,248,0.2)" stroke="#38BDF8" stroke-width="2"/>
                <text x="30" y="25" fill="#38BDF8" font-size="11" font-weight="700" text-anchor="middle">0</text>
                <text x="30" y="55" fill="#8A8784" font-size="9" text-anchor="middle">idx 0</text>
                <rect x="75" y="0" width="60" height="42" rx="4" fill="#1F1E1B" stroke="#383838"/>
                <text x="105" y="25" fill="#E5E5E5" font-size="11" text-anchor="middle">1</text>
                <text x="105" y="55" fill="#8A8784" font-size="9" text-anchor="middle">idx 1</text>
                <rect x="150" y="0" width="60" height="42" rx="4" fill="#1F1E1B" stroke="#383838"/>
                <text x="180" y="25" fill="#E5E5E5" font-size="11" text-anchor="middle">2</text>
                <text x="180" y="55" fill="#8A8784" font-size="9" text-anchor="middle">idx 2</text>
                <text x="235" y="25" fill="#666" font-size="14" text-anchor="middle">···</text>
                <rect x="260" y="0" width="60" height="42" rx="4" fill="#1F1E1B" stroke="#383838"/>
                <text x="290" y="25" fill="#A8A29E" font-size="11" text-anchor="middle">k</text>
                <text x="290" y="55" fill="#8A8784" font-size="9" text-anchor="middle">idx k</text>
                <text x="345" y="25" fill="#666" font-size="14" text-anchor="middle">···</text>
                <rect x="370" y="0" width="70" height="42" rx="4" fill="rgba(16,185,129,0.25)" stroke="#10B981" stroke-width="2"/>
                <text x="405" y="25" fill="#34D399" font-size="11" font-weight="700" text-anchor="middle">TARGET</text>
                <text x="405" y="55" fill="#8A8784" font-size="9" text-anchor="middle">final</text>
                <path d="M 30 -10 Q 105 -35 175 -10" fill="none" stroke="#F59E0B" stroke-width="1.8" marker-end="url(#arrow)"/>
              </g>
              <rect x="30" y="165" width="540" height="50" rx="6" fill="#191816" stroke="#2B2A27"/>
              <text x="45" y="185" fill="#F59E0B" font-size="10" font-weight="700">INVARIANT LAW</text>
              <text x="45" y="202" fill="#A8A29E" font-size="10">%s</text>
            </svg>
            """, topic, constraint);
    }

    private String escapeXml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    private SpatialMentalModelDto createCoinChangeFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A 12-slot illuminated memory track indexed 0 to 11. Slot 0 glows cyan at cost 0. Slot 11 glows emerald at cost 3.",
                "A linear memory track with coins [1, 2, 5] hovering above as jump vectors.",
                "Find the minimum number of coins to make total amount 11 using denominations [1, 2, 5].",
                List.of(
                        new SpatialComponentDto("Coin Denominations", "Coins", "[1, 2, 5]", "#F59E0B"),
                        new SpatialComponentDto("Start Base Case", "dp[0]", "Slot 0 = 0", "#38BDF8"),
                        new SpatialComponentDto("Destination Target", "dp[11]", "Slot 11 = 3", "#10B981")
                ),
                List.of("0", "1", "1", "2", "2", "1", "2", "2", "3", "3", "2", "3")
        );
        prime.setSvgVisual("""
                <svg viewBox="0 0 600 240" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#F59E0B"/></marker></defs>
                  <text x="30" y="30" fill="#E5E5E5" font-size="13" font-weight="700">COIN CHANGE · MINIMAL DENOMINATIONS TRACK</text>
                  <text x="570" y="30" text-anchor="end" fill="#F59E0B" font-size="11">COINS: [1, 2, 5] · TARGET: 11</text>
                  <g transform="translate(35, 65)">
                    <rect x="0" y="0" width="40" height="42" rx="4" fill="rgba(56,189,248,0.2)" stroke="#38BDF8" stroke-width="2"/>
                    <text x="20" y="24" fill="#38BDF8" font-size="11" font-weight="700" text-anchor="middle">0</text>
                    <text x="20" y="55" fill="#8A8784" font-size="9" text-anchor="middle">i=0</text>
                    <rect x="45" y="0" width="40" height="42" rx="4" fill="#1F1E1B" stroke="#383838"/>
                    <text x="65" y="24" fill="#FFFFFF" font-size="11" text-anchor="middle">1</text>
                    <text x="65" y="55" fill="#8A8784" font-size="9" text-anchor="middle">i=1</text>
                    <rect x="90" y="0" width="40" height="42" rx="4" fill="#1F1E1B" stroke="#383838"/>
                    <text x="110" y="24" fill="#FFFFFF" font-size="11" text-anchor="middle">1</text>
                    <text x="110" y="55" fill="#8A8784" font-size="9" text-anchor="middle">i=2</text>
                    <rect x="150" y="0" width="45" height="42" rx="4" fill="rgba(56,189,248,0.15)" stroke="#38BDF8"/>
                    <text x="172" y="24" fill="#38BDF8" font-size="11" font-weight="700" text-anchor="middle">1</text>
                    <text x="172" y="55" fill="#8A8784" font-size="9" text-anchor="middle">i=5</text>
                    <rect x="205" y="0" width="45" height="42" rx="4" fill="#1F1E1B" stroke="#383838"/>
                    <text x="227" y="24" fill="#FFFFFF" font-size="11" text-anchor="middle">2</text>
                    <text x="227" y="55" fill="#8A8784" font-size="9" text-anchor="middle">i=6</text>
                    <rect x="280" y="0" width="45" height="42" rx="4" fill="#1F1E1B" stroke="#383838"/>
                    <text x="302" y="24" fill="#FFFFFF" font-size="11" text-anchor="middle">2</text>
                    <text x="302" y="55" fill="#8A8784" font-size="9" text-anchor="middle">i=10</text>
                    <rect x="350" y="0" width="55" height="42" rx="4" fill="rgba(16,185,129,0.25)" stroke="#10B981" stroke-width="2"/>
                    <text x="377" y="24" fill="#34D399" font-size="12" font-weight="700" text-anchor="middle">3</text>
                    <text x="377" y="55" fill="#10B981" font-size="9" font-weight="700" text-anchor="middle">TARGET</text>
                    <path d="M 172 -10 Q 275 -35 377 -10" fill="none" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                    <text x="275" y="-22" fill="#F59E0B" font-size="10" text-anchor="middle">+ 5 coin (from i=6)</text>
                  </g>
                  <rect x="35" y="150" width="530" height="65" rx="6" fill="#1A1917" stroke="#2B2A27"/>
                  <text x="50" y="172" fill="#F59E0B" font-size="10" font-weight="700">DP RECURRENCE INVARIANT</text>
                  <text x="50" y="195" fill="#38BDF8" font-size="10">● dp[i] = 1 + min(dp[i - c]) for all c in {1, 2, 5} where i >= c</text>
                  <text x="50" y="210" fill="#10B981" font-size="10">★ Result: 5 + 5 + 1 = 11 snaps into exactly 3 coins (O(N * amount))</text>
                </svg>
                """);

        List<SpatialStageDto> stages = List.of(
                new SpatialStageDto("ORIENTATION", "Picture a 12-foot stone staircase stretching upward in front of you, with marked steps from zero to eleven. Beside you rest three spring-loaded jumping boots with fixed leaps of one foot, two feet, and five feet. Step zero glows cyan beneath your feet at cost zero.", 8, "Staircase 0..11 and boots [1, 2, 5]"),
                new SpatialStageDto("FIRST_EVALUATION", "You slip on the one-foot boot and step to step one in a single bound. To reach step two, you could take two small one-foot steps, or strap on the two-foot boot and leap directly in one effortless stride. The single leap locks step two.", 9, "First strides: 1 foot and 2 feet"),
                new SpatialStageDto("THE_MOVEMENT", "Leap forward to step five with a single five-foot bound. At step six, looking back reveals two options: leap five feet from step one, or take a one-foot hop from step five—both require exactly two leaps. At step ten, two consecutive five-foot bounds summit with just two strides.", 11, "Strides compound: step 5, 6, and 10"),
                new SpatialStageDto("THE_SNAP", "Now set your sights on the summit ledge at step eleven. From step ten, one quick one-foot hop finishes the climb in three strides. From step six, a massive five-foot launch also summits in three strides: 5 plus 5 plus 1. Both feet plant firmly onto the summit in exactly THREE leaps.", 10, "Summit reached in 3 strides (5 + 5 + 1)"),
                new SpatialStageDto("INVARIANT_TAKEAWAY", "The golden invariant locks in: to reach any height with the fewest strides, query the best known counts at your possible takeoff points and add a single leap. The minimal path compounds upward.", 8, "Minimal leap recurrence invariant")
        );

        String narration = "Picture a 12-foot stone staircase stretching upward in front of you, with marked steps from zero to eleven. " +
                "Beside you rest three spring-loaded jumping boots with fixed leaps of one foot, two feet, and five feet. Step zero glows cyan beneath your feet. " +
                "Step to step one with a single pace. To reach step two, strap on the two-foot boot and leap directly in one stride. " +
                "Leap forward to step five with a single five-foot bound. At step six, look back: a five-foot leap from step one or a one-foot hop from step five both take two strides. " +
                "Now set your sights on the summit at step eleven: two five-foot leaps plus one single-foot step land you squarely on the ledge in exactly THREE moves. " +
                "The golden invariant locks in: to reach any height with the fewest strides, look back by each leap size and add one move to the best prior landing.";

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto("Picture a 12-foot stone staircase in front of you. Ground your senses.", stages, narration);
        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "Why is the minimum number of leaps to reach step 11 equal to 3 instead of 4?",
                List.of(
                        "Because taking two 5-foot leaps and one 1-foot leap (5 + 5 + 1) summits in exactly 3 strides",
                        "Because step 11 cannot be divided by 2",
                        "Because taking three 2-foot leaps and one 5-foot leap is faster",
                        "Because the staircase has fewer than 11 steps"
                ),
                0,
                "The optimal combination is 5 + 5 + 1 = 11, which uses two 5-foot boots and one 1-foot boot for a total of 3 strides."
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
                "A directed acyclic graph network with nodes 0, 1, 2, and 3 suspended in dark space. Arrows flow from left to right.",
                "A 4-node DAG network where Source 0 splits into nodes 1 and 2, which both converge into Target 3.",
                "Find all possible distinct paths from Source node 0 to Target node 3.",
                List.of(
                        new SpatialComponentDto("Source Node", "0", "Left origin (100, 120)", "#38BDF8"),
                        new SpatialComponentDto("Branch Node A", "1", "Upper branch (260, 70)", "#E5E5E5"),
                        new SpatialComponentDto("Branch Node B", "2", "Lower branch (260, 170)", "#E5E5E5"),
                        new SpatialComponentDto("Target Destination", "3", "Right goal (420, 120)", "#10B981")
                ),
                List.of("[0, 1, 3]", "[0, 2, 3]")
        );
        prime.setSvgVisual("""
                <svg viewBox="0 0 600 240" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <defs><marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="#F59E0B"/></marker></defs>
                  <text x="30" y="30" fill="#E5E5E5" font-size="13" font-weight="700">DAG NETWORK · ALL PATHS TRAVERSAL</text>
                  <text x="570" y="30" text-anchor="end" fill="#F59E0B" font-size="11">SOURCE: 0 · TARGET: 3</text>
                  <!-- Node 0 -->
                  <circle cx="100" cy="120" r="22" fill="rgba(56,189,248,0.2)" stroke="#38BDF8" stroke-width="2"/>
                  <text x="100" y="125" fill="#38BDF8" font-size="13" font-weight="700" text-anchor="middle">0</text>
                  <text x="100" y="155" fill="#8A8784" font-size="9" text-anchor="middle">START</text>
                  <!-- Node 1 -->
                  <circle cx="260" cy="70" r="22" fill="#1F1E1B" stroke="#383838" stroke-width="2"/>
                  <text x="260" y="75" fill="#FFFFFF" font-size="13" font-weight="700" text-anchor="middle">1</text>
                  <!-- Node 2 -->
                  <circle cx="260" cy="170" r="22" fill="#1F1E1B" stroke="#383838" stroke-width="2"/>
                  <text x="260" y="175" fill="#FFFFFF" font-size="13" font-weight="700" text-anchor="middle">2</text>
                  <!-- Node 3 -->
                  <circle cx="420" cy="120" r="22" fill="rgba(16,185,129,0.25)" stroke="#10B981" stroke-width="2"/>
                  <text x="420" y="125" fill="#34D399" font-size="13" font-weight="700" text-anchor="middle">3</text>
                  <text x="420" y="155" fill="#10B981" font-size="9" font-weight="700" text-anchor="middle">GOAL</text>
                  <!-- Directed Edges -->
                  <line x1="122" y1="110" x2="238" y2="78" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  <line x1="122" y1="130" x2="238" y2="162" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  <line x1="282" y1="78" x2="398" y2="110" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  <line x1="282" y1="162" x2="398" y2="130" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  <!-- Result Box -->
                  <rect x="470" y="65" width="115" height="120" rx="6" fill="#1A1917" stroke="#2B2A27"/>
                  <text x="527" y="88" fill="#F59E0B" font-size="10" font-weight="700" text-anchor="middle">ALL PATHS</text>
                  <text x="480" y="115" fill="#38BDF8" font-size="10">● [0, 1, 3]</text>
                  <text x="480" y="140" fill="#10B981" font-size="10">● [0, 2, 3]</text>
                  <text x="480" y="168" fill="#A8A29E" font-size="9">Total: 2 paths</text>
                </svg>
                """);

        List<SpatialStageDto> stages = List.of(
                new SpatialStageDto("ORIENTATION", "Picture a sleek dark network suspended in space. On the left, source node 0 glows cyan. In the center, two intermediate nodes, 1 and 2, hover above and below. On the right, destination node 3 glows emerald. Four directed amber edges channel the flow forward.", 8, "Network layout: 0 -> {1, 2} -> 3"),
                new SpatialStageDto("FIRST_EVALUATION", "Place a single explorer token at source node 0. The rule of the DAG states tokens only travel forward along outgoing vectors. From node 0, the token splits into two parallel streams: one heading northeast toward node 1, the other heading southeast toward node 2.", 9, "Initial fork at node 0"),
                new SpatialStageDto("THE_MOVEMENT", "Trace stream A arriving at node 1: with current path prefix [0, 1], its only outgoing edge points to node 3. Now trace stream B arriving at node 2: with path prefix [0, 2], its sole outgoing edge points directly to node 3. No cycles exist to trap the explorer.", 11, "Branch propagation: [0, 1] and [0, 2]"),
                new SpatialStageDto("THE_SNAP", "Both streams pour simultaneously into destination node 3. They snap together into the complete solution set: exactly two valid monotonic paths, [0, 1, 3] and [0, 2, 3]. Feel the crisp click of resolution as the traversal terminates.", 10, "Target convergence: [[0, 1, 3], [0, 2, 3]]"),
                new SpatialStageDto("INVARIANT_TAKEAWAY", "Lock this invariant into your cortex: Paths(u) = Union_{v in graph[u]} (u prepended to Paths(v)). With no cycles present, recursion or backtracking explores every path in O(V + E) without visiting any state twice. Now open your eyes.", 8, "DAG path recurrence invariant")
        );

        String narration = "Close your eyes. Breathe in slowly... and let it out. Picture a sleek dark network suspended in space. " +
                "On the left, source node 0 glows cyan. In the center, two intermediate nodes, 1 and 2, hover above and below. On the right, destination node 3 glows emerald. " +
                "Place a token at node 0. It splits into two forward streams: [0, 1] and [0, 2]. " +
                "From node 1, the stream flows directly to 3. From node 2, the stream flows directly to 3. " +
                "Both streams converge into destination node 3, snapping into exactly two paths: [0, 1, 3] and [0, 2, 3]. Feel the click of resolution. " +
                "Lock this universal law into your cortex: Paths(u) = Union of Paths(v) prepended with u. Now open your eyes.";

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto("Close your eyes. Breathe in slowly... and let it out.", stages, narration);
        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "Why can this graph traversal never get stuck in an infinite loop?",
                List.of(
                        "Because the graph is a Directed Acyclic Graph (DAG) with no cycles",
                        "Because node 3 has no incoming edges",
                        "Because DFS always visits every node only once",
                        "Because the graph only contains 4 nodes"
                ),
                0,
                "A Directed Acyclic Graph (DAG) is mathematically guaranteed to contain no directed cycles, preventing any infinite loops during path enumeration."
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

    private SpatialMentalModelDto createDigitDpFallback() {
        SpatialPrimeDto prime = new SpatialPrimeDto(
                "A 4-row by 7-column lattice where rows represent the digit index (0 to 3) and columns represent accumulated digit sum (0 to 6).",
                "A 4x7 grid of rounded tiles with Start at (0,0) cyan and Destination at (3,6) emerald.",
                "Count how many 3-digit positive integers have a digit sum of exactly 6 (mod 1,000,000,007).",
                List.of(
                        new SpatialComponentDto("Start Origin", "S", "Row 0, Column 0", "#38BDF8"),
                        new SpatialComponentDto("Goal Destination", "G", "Row 3, Column 6", "#10B981")
                ),
                List.of("1 0 0 0 0 0 0", "0 1 1 1 1 1 1", "0 1 2 3 4 5 6", "0 1 3 6 10 15 21")
        );
        prime.setSvgVisual("""
                <svg viewBox="0 0 600 240" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace">
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <defs>
                    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="#F59E0B"/>
                    </marker>
                  </defs>
                  <text x="30" y="28" fill="#E5E5E5" font-size="12" font-weight="700">DIGIT DP LATTICE · 4×7 DIGIT SUM MATRIX</text>
                  <text x="570" y="28" text-anchor="end" fill="#F59E0B" font-size="11">TARGET: N=3, SUM=6</text>
                  <!-- Column headers (Sum 0..6) -->
                  <g fill="#8A8784" font-size="10" text-anchor="middle">
                    <text x="85" y="48">s=0</text><text x="145" y="48">s=1</text><text x="205" y="48">s=2</text><text x="265" y="48">s=3</text><text x="325" y="48">s=4</text><text x="385" y="48">s=5</text><text x="445" y="48">s=6</text>
                  </g>
                  <!-- Row 0: Start at (0,0) -->
                  <text x="40" y="77" fill="#8A8784" font-size="10">d0</text>
                  <rect x="60" y="60" width="50" height="28" rx="4" fill="rgba(56,189,248,0.2)" stroke="#38BDF8" stroke-width="2"/>
                  <text x="85" y="78" fill="#38BDF8" font-size="11" font-weight="700" text-anchor="middle">S (1)</text>
                  <rect x="120" y="60" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>
                  <rect x="180" y="60" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>
                  <rect x="240" y="60" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>
                  <rect x="300" y="60" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>
                  <rect x="360" y="60" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>
                  <rect x="420" y="60" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>

                  <!-- Row 1: First digit (1..9) -->
                  <text x="40" y="117" fill="#8A8784" font-size="10">d1</text>
                  <rect x="60" y="100" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>
                  <rect x="120" y="100" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#38BDF8"/>
                  <text x="145" y="118" fill="#FFFFFF" font-size="11" text-anchor="middle">1</text>
                  <rect x="180" y="100" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#38BDF8"/>
                  <text x="205" y="118" fill="#FFFFFF" font-size="11" text-anchor="middle">1</text>
                  <rect x="240" y="100" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#38BDF8"/>
                  <text x="265" y="118" fill="#FFFFFF" font-size="11" text-anchor="middle">1</text>
                  <rect x="300" y="100" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#38BDF8"/>
                  <text x="325" y="118" fill="#FFFFFF" font-size="11" text-anchor="middle">1</text>
                  <rect x="360" y="100" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#38BDF8"/>
                  <text x="385" y="118" fill="#FFFFFF" font-size="11" text-anchor="middle">1</text>
                  <rect x="420" y="100" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#38BDF8"/>
                  <text x="445" y="118" fill="#FFFFFF" font-size="11" text-anchor="middle">1</text>

                  <!-- Row 2: Second digit -->
                  <text x="40" y="157" fill="#8A8784" font-size="10">d2</text>
                  <rect x="60" y="140" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>
                  <rect x="120" y="140" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="145" y="158" fill="#A8A29E" font-size="11" text-anchor="middle">1</text>
                  <rect x="180" y="140" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="205" y="158" fill="#A8A29E" font-size="11" text-anchor="middle">2</text>
                  <rect x="240" y="140" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="265" y="158" fill="#A8A29E" font-size="11" text-anchor="middle">3</text>
                  <rect x="300" y="140" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="325" y="158" fill="#A8A29E" font-size="11" text-anchor="middle">4</text>
                  <rect x="360" y="140" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="385" y="158" fill="#A8A29E" font-size="11" text-anchor="middle">5</text>
                  <rect x="420" y="140" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="445" y="158" fill="#A8A29E" font-size="11" text-anchor="middle">6</text>

                  <!-- Row 3: Third digit & Goal -->
                  <text x="40" y="197" fill="#8A8784" font-size="10">d3</text>
                  <rect x="60" y="180" width="50" height="28" rx="4" fill="#1C1B19" stroke="#33322E"/>
                  <rect x="120" y="180" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="145" y="198" fill="#A8A29E" font-size="11" text-anchor="middle">1</text>
                  <rect x="180" y="180" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="205" y="198" fill="#A8A29E" font-size="11" text-anchor="middle">3</text>
                  <rect x="240" y="180" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="265" y="198" fill="#A8A29E" font-size="11" text-anchor="middle">6</text>
                  <rect x="300" y="180" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="325" y="198" fill="#A8A29E" font-size="11" text-anchor="middle">10</text>
                  <rect x="360" y="180" width="50" height="28" rx="4" fill="#1F1E1B" stroke="#383838"/>
                  <text x="385" y="198" fill="#A8A29E" font-size="11" text-anchor="middle">15</text>
                  <rect x="420" y="180" width="50" height="28" rx="4" fill="rgba(16,185,129,0.25)" stroke="#10B981" stroke-width="2"/>
                  <text x="445" y="198" fill="#34D399" font-size="11" font-weight="700" text-anchor="middle">G (21)</text>

                  <!-- Downward transition arrows -->
                  <line x1="85" y1="88" x2="140" y2="100" stroke="#F59E0B" stroke-width="1.5" marker-end="url(#arrow)"/>
                  <line x1="85" y1="88" x2="200" y2="100" stroke="#F59E0B" stroke-width="1.5" marker-end="url(#arrow)"/>
                  <line x1="85" y1="88" x2="260" y2="100" stroke="#F59E0B" stroke-width="1.5" marker-end="url(#arrow)"/>
                  <line x1="385" y1="168" x2="440" y2="180" stroke="#F59E0B" stroke-width="1.5" marker-end="url(#arrow)"/>

                  <!-- Invariant Summary Panel -->
                  <rect x="485" y="60" width="105" height="148" rx="6" fill="#1A1917" stroke="#2B2A27"/>
                  <text x="537" y="80" fill="#F59E0B" font-size="10" font-weight="700" text-anchor="middle">INVARIANT</text>
                  <text x="495" y="105" fill="#38BDF8" font-size="9">● pos=0: dp=1</text>
                  <text x="495" y="125" fill="#E5E5E5" font-size="9">● pos=1..N</text>
                  <text x="495" y="145" fill="#E5E5E5" font-size="9">  d: 0..9</text>
                  <text x="495" y="170" fill="#10B981" font-size="9">★ dp[3][6]=21</text>
                  <text x="495" y="192" fill="#A8A29E" font-size="8">O(N × Sum)</text>
                </svg>
                """);

        List<SpatialStageDto> stages = List.of(
                new SpatialStageDto("ORIENTATION", "Picture a grand counting chamber with four horizontal tiers for digit positions zero through three, and seven glass basins along each tier representing sums from zero to six. The origin basin at position zero and sum zero glows with a single golden seed. The goal basin at three digits and sum six shines emerald.", 8, "Tiered counting chamber (N=3, Sum=6)"),
                new SpatialStageDto("FIRST_EVALUATION", "Drop the first digit. Because positive numbers cannot begin with zero, digits one through six each branch into tier one, placing exactly one golden seed into each sum basin from one to six.", 9, "First non-zero digit distribution"),
                new SpatialStageDto("THE_MOVEMENT", "Advance to the second tier. Adding the second digit distributes seeds across the basins as branches overlap: sum basin one holds one combination, sum two holds two, and sum six accumulates six combinations.", 11, "Overlapping combinations accumulate in tier 2"),
                new SpatialStageDto("THE_SNAP", "Now step down into the third tier and converge upon sum six. Seeds cascade in from all combinations of the previous tier that can reach six: six plus five plus four plus three plus two plus one. Exactly TWENTY-ONE golden seeds settle into the goal basin with a resonant chime!", 10, "Goal basin fills with 21 seeds"),
                new SpatialStageDto("INVARIANT_TAKEAWAY", "The invariant holds: every state is the accumulated sum of predecessor states shifted by the value of the chosen digit. The entire count resolves in smooth cascading tiers.", 8, "Cascading digit sum invariant")
        );

        String narration = "Picture a grand counting chamber with four horizontal tiers for digits zero to three, and seven glass basins representing sums zero to six. " +
                "The origin basin at position zero and sum zero holds a single golden seed, and the goal basin at three digits and sum six shines emerald. " +
                "Drop the first digit: because numbers cannot start with zero, digits one through six each place one seed into sum basins one through six. " +
                "Advance to the second tier: adding the second digit distributes seeds across the basins, compounding combinations up to six. " +
                "Finally converge upon the third tier at sum six: seeds cascade in from all valid previous combinations (6 + 5 + 4 + 3 + 2 + 1). Exactly twenty-one golden seeds settle into the goal basin with a resonant chime! " +
                "The invariant holds: every state is the accumulated sum of predecessor states shifted by the chosen digit.";

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture a grand counting chamber in dark space.",
                stages,
                narration
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "Why can the first digit row (d1) NOT transition from column 0 into column 0 with a digit 0?",
                List.of(
                        "Because positive numbers cannot have a leading zero",
                        "Because digit 0 has value greater than 6",
                        "Because modulo 10^9+7 forbids zero",
                        "Because the matrix only has 4 rows"
                ),
                0,
                "A positive N-digit integer cannot start with a leading zero, so the first digit is constrained to 1..9."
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
                "A 3x3 water channel grid laid out flat on a table. Coordinates run from (0,0) top-left to (2,2) bottom-right.",
                "2D pipe grid with a solid stone barrier at (1,1).",
                "Count all distinct paths from (0,0) to (2,2) moving only Right and Down without touching (1,1).",
                List.of(
                        new SpatialComponentDto("Water Tap", "Tap", "Row 0, Column 0", "#38BDF8"),
                        new SpatialComponentDto("Solid Block", "X", "Row 1, Column 1", "#EF4444"),
                        new SpatialComponentDto("Exit Drain", "Drain", "Row 2, Column 2", "#10B981")
                ),
                List.of("0 0 0", "0 1 0", "0 0 0")
        );
        prime.setSvgVisual("""
                <svg viewBox="0 0 600 240" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#F59E0B"/>
                    </marker>
                  </defs>
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <text x="30" y="32" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="13" font-weight="700">GRID MATRIX · WATER PIPELINE CHANNELS</text>
                  <text x="570" y="32" text-anchor="end" fill="#F59E0B" font-family="JetBrains Mono, monospace" font-size="11">RIGHT &amp; DOWN FLOW</text>
                  <rect x="70" y="55" width="85" height="50" rx="6" fill="rgba(56,189,248,0.15)" stroke="#38BDF8" stroke-width="2"/>
                  <text x="78" y="72" fill="#38BDF8" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">(0,0)</text>
                  <text x="112" y="86" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">TAP (1)</text>
                  <rect x="175" y="55" width="85" height="50" rx="6" fill="#1F1E1B" stroke="#383838"/>
                  <text x="183" y="72" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">(0,1)</text>
                  <text x="217" y="86" text-anchor="middle" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="12">1 stream</text>
                  <rect x="280" y="55" width="85" height="50" rx="6" fill="#1F1E1B" stroke="#383838"/>
                  <text x="288" y="72" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">(0,2)</text>
                  <text x="322" y="86" text-anchor="middle" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="12">1 stream</text>
                  <rect x="70" y="115" width="85" height="50" rx="6" fill="#1F1E1B" stroke="#383838"/>
                  <text x="78" y="132" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">(1,0)</text>
                  <text x="112" y="146" text-anchor="middle" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="12">1 stream</text>
                  <rect x="175" y="115" width="85" height="50" rx="6" fill="rgba(239,68,68,0.2)" stroke="#EF4444" stroke-width="2"/>
                  <line x1="175" y1="115" x2="260" y2="165" stroke="#EF4444" stroke-width="1.5" stroke-dasharray="4,4"/>
                  <line x1="175" y1="165" x2="260" y2="115" stroke="#EF4444" stroke-width="1.5" stroke-dasharray="4,4"/>
                  <text x="183" y="132" fill="#F87171" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">(1,1)</text>
                  <text x="217" y="146" text-anchor="middle" fill="#EF4444" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">DAM (0)</text>
                  <rect x="280" y="115" width="85" height="50" rx="6" fill="#1F1E1B" stroke="#383838"/>
                  <text x="288" y="132" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">(1,2)</text>
                  <text x="322" y="146" text-anchor="middle" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="12">1 stream</text>
                  <rect x="70" y="175" width="85" height="50" rx="6" fill="#1F1E1B" stroke="#383838"/>
                  <text x="78" y="192" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">(2,0)</text>
                  <text x="112" y="206" text-anchor="middle" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="12">1 stream</text>
                  <rect x="175" y="175" width="85" height="50" rx="6" fill="#1F1E1B" stroke="#383838"/>
                  <text x="183" y="192" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">(2,1)</text>
                  <text x="217" y="206" text-anchor="middle" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="12">1 stream</text>
                  <rect x="280" y="175" width="85" height="50" rx="6" fill="rgba(16,185,129,0.18)" stroke="#10B981" stroke-width="2"/>
                  <text x="288" y="192" fill="#34D399" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">(2,2)</text>
                  <text x="322" y="206" text-anchor="middle" fill="#10B981" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">DRAIN (2 streams)</text>
                  <line x1="155" y1="80" x2="173" y2="80" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  <line x1="112" y1="105" x2="112" y2="113" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  <line x1="322" y1="165" x2="322" y2="173" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  <line x1="260" y1="200" x2="278" y2="200" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrow)"/>
                  <rect x="390" y="55" width="185" height="170" rx="6" fill="#1A1917" stroke="#2B2A27"/>
                  <text x="405" y="78" fill="#F59E0B" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">FLOW INVARIANTS</text>
                  <text x="405" y="105" fill="#38BDF8" font-family="JetBrains Mono, monospace" font-size="11">● (0,0) Tap: 1 stream</text>
                  <text x="405" y="130" fill="#EF4444" font-family="JetBrains Mono, monospace" font-size="11">■ (1,1) Dam: 0 stream</text>
                  <text x="405" y="155" fill="#10B981" font-family="JetBrains Mono, monospace" font-size="11">★ (2,2) Drain: 1+1 = 2</text>
                  <line x1="405" y1="172" x2="560" y2="172" stroke="#33322E"/>
                  <text x="405" y="194" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">Flow = Top + Left</text>
                  <text x="405" y="210" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">Blocked Tile = 0</text>
                </svg>
                """);

        List<SpatialStageDto> stages = List.of(
                new SpatialStageDto("ORIENTATION", "Picture a 3 by 3 grid of water channels laid out flat on a table. The water tap at the top-left (0,0) is ready to turn on, and the exit drain is at the bottom-right (2,2). Right in the center at (1,1), a solid stone block completely dams the channel.", 8, "3×3 channel grid with blocked center (1,1)"),
                new SpatialStageDto("FIRST_EVALUATION", "Turn on the tap at (0,0): 1 continuous stream of water flows out. Gravity allows it to flow only East and South. It splits into two: 1 stream flows East along the top channel to (0,1), and 1 stream flows South along the left channel to (1,0).", 9, "Tap splits: 1 East, 1 South"),
                new SpatialStageDto("THE_MOVEMENT", "Water flows around the perimeter: the top stream enters (0,2), and the left stream enters (2,0). The center stone block at (1,1) completely shuts off flow (0 streams). So tile (1,2) gets 1 from above + 0 from the center = 1 stream. Tile (2,1) gets 0 from the center + 1 from the left = 1 stream.", 11, "Center block = 0; sides receive 1 + 0 = 1"),
                new SpatialStageDto("THE_SNAP", "Both streams pour into the exit drain at (2,2): exactly 1 stream cascades in from above (1,2) and 1 stream glides in from the left (2,1). The two streams merge (1 + 1 = 2), delivering exactly 2 complete paths into the drain!", 10, "Exit merges: 1 + 1 = 2 paths"),
                new SpatialStageDto("INVARIANT_TAKEAWAY", "The golden water rule: every open tile sums incoming water from the top and left (Top + Left). A blocked tile yields zero (0). That is why the answer is 2.", 8, "Tile = Top + Left; Blocked = 0")
        );

        String narration = "Picture a 3 by 3 grid of water channels laid out flat on a table. " +
                "The water tap at the top-left (0,0) is open, and the exit drain is at the bottom-right (2,2). " +
                "Right in the center at (1,1), a solid stone block completely dams the channel. " +
                "Turn on the tap at (0,0): 1 continuous stream of water flows out and splits: 1 stream flows East along the top channel to (0,1), and 1 stream flows South along the left channel to (1,0). " +
                "The center stone block at (1,1) completely shuts off flow (0 streams). So tile (1,2) gets 1 stream from above plus 0 from the center block, equaling 1. Similarly, tile (2,1) gets 0 from the center plus 1 from the left, equaling 1. " +
                "Both streams pour into the exit drain at (2,2): 1 stream from above plus 1 stream from the left merge into exactly 2 complete paths! " +
                "The golden water rule: every open tile sums incoming water from the top and left, while blocked tiles contribute zero.";

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Picture a 3 by 3 grid of water channels laid out flat on a table.",
                stages,
                narration
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "At tile (1,2) immediately east of the obstacle at (1,1), why is the path count exactly 1 instead of 2?",
                List.of(
                        "Because the obstacle at (1,1) contributes 0 paths, so (1,2) only receives the 1 path from above (0,2)",
                        "Because tile (1,2) is also an obstacle",
                        "Because the water cannot flow into row 1 at all",
                        "Because diagonal moves are required to reach (1,2)"
                ),
                0,
                "Tile (1,1) is an obstacle with 0 paths. The incoming flow is from above (0,2) with 1 path and from left (1,1) with 0 paths: 1 + 0 = 1."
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
                "A horizontal glass track suspended in dark space with sorted integers: [2, 7, 11, 15, 18, 22].",
                "Sorted numeric rail with two magnetic boundary markers.",
                "Find two numbers that sum up to 18.",
                List.of(
                        new SpatialComponentDto("Left Pointer", "L", "Slot 0 (Val 2)", "#38BDF8"),
                        new SpatialComponentDto("Right Pointer", "R", "Slot 5 (Val 22)", "#F472B6")
                ),
                List.of("2", "7", "11", "15", "18", "22")
        );
        prime.setSvgVisual("""
                <svg viewBox="0 0 600 240" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <marker id="arrowAmber" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#F59E0B"/>
                    </marker>
                  </defs>
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <text x="30" y="32" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="13" font-weight="700">ARRAY TRACK · TWO-POINTER CONVERGENCE</text>
                  <text x="570" y="32" text-anchor="end" fill="#F59E0B" font-family="JetBrains Mono, monospace" font-size="11">TARGET SUM = 18</text>
                  <g transform="translate(45, 95)">
                    <rect x="0" y="0" width="75" height="55" rx="6" fill="rgba(56,189,248,0.15)" stroke="#38BDF8" stroke-width="2"/>
                    <text x="37" y="-12" text-anchor="middle" fill="#38BDF8" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">L (0)</text>
                    <text x="37" y="33" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="16" font-weight="700">2</text>
                    <text x="37" y="72" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">idx 0</text>
                    <rect x="85" y="0" width="75" height="55" rx="6" fill="#1F1E1B" stroke="#383838"/>
                    <text x="122" y="33" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="16" font-weight="700">7</text>
                    <text x="122" y="72" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">idx 1</text>
                    <rect x="170" y="0" width="75" height="55" rx="6" fill="#1F1E1B" stroke="#383838"/>
                    <text x="207" y="33" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="16" font-weight="700">11</text>
                    <text x="207" y="72" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">idx 2</text>
                    <rect x="255" y="0" width="75" height="55" rx="6" fill="#1F1E1B" stroke="#383838"/>
                    <text x="292" y="33" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="16" font-weight="700">15</text>
                    <text x="292" y="72" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">idx 3</text>
                    <rect x="340" y="0" width="75" height="55" rx="6" fill="#1F1E1B" stroke="#383838"/>
                    <text x="377" y="33" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="16" font-weight="700">18</text>
                    <text x="377" y="72" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">idx 4</text>
                    <rect x="425" y="0" width="75" height="55" rx="6" fill="rgba(244,114,182,0.15)" stroke="#F472B6" stroke-width="2"/>
                    <text x="462" y="-12" text-anchor="middle" fill="#F472B6" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">R (5)</text>
                    <text x="462" y="33" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="16" font-weight="700">22</text>
                    <text x="462" y="72" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">idx 5</text>
                  </g>
                  <line x1="82" y1="65" x2="140" y2="65" stroke="#38BDF8" stroke-width="2" marker-end="url(#arrowAmber)"/>
                  <line x1="507" y1="65" x2="445" y2="65" stroke="#F472B6" stroke-width="2" marker-end="url(#arrowAmber)"/>
                  <text x="300" y="215" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="11">Current Sum: 2 + 22 = 24 &gt; 18 → Shift Right pointer inward (R--)</text>
                </svg>
                """);

        List<SpatialStageDto> stages = List.of(
                new SpatialStageDto("ORIENTATION", "See the horizontal glass track glowing softly in front of you. On the far left, marker L sits on 2. On the far right, marker R sits on 22.", 8, "Locate L on 2, R on 22"),
                new SpatialStageDto("FIRST_EVALUATION", "Feel both ends simultaneously. Two plus twenty-two is twenty-four. That is greater than eighteen. The right end is pulling too much weight.", 9, "Sum = 24 (Too High)"),
                new SpatialStageDto("THE_MOVEMENT", "Mentally slide your right marker one slot left to 18. Two plus eighteen is twenty. Still above eighteen. Slide right marker left once more to 15.", 9, "Right slides left to 15"),
                new SpatialStageDto("THE_SNAP", "Now two plus fifteen is seventeen. Too light! Nudge your left marker right onto 7. Seven plus eleven... wait, slide right to 11. Seven plus eleven snaps to eighteen! A warm pulse of light locks both slots.", 11, "L=7, R=11 -> Sum 18 Lock"),
                new SpatialStageDto("INVARIANT_TAKEAWAY", "Notice the physical law: when sum is too high, only the heavy right side can move left. When too low, only the light left side moves right. Now open your eyes.", 8, "Inward Convergence Law")
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Close your eyes. Breathe in slowly... and let it out. Picture the dark space in front of you.",
                stages,
                "Close your eyes. Breathe in slowly and let it out. Picture the dark space in front of you. " +
                "See the horizontal glass track glowing softly. On the far left, marker L sits on 2. On the far right, marker R sits on 22. " +
                "Feel both ends simultaneously. Two plus twenty-two is twenty-four. That is greater than eighteen. The right end is pulling too much weight. " +
                "Mentally slide your right marker one slot left to 18. Two plus eighteen is twenty. Still above eighteen. Slide right marker left once more to 11. " +
                "Now add: two plus eleven is thirteen. Too light! Nudge your left marker right onto 7. Seven plus eleven... Snap! Exactly eighteen. A warm pulse of light locks both slots into place. " +
                "Notice the physical law: when sum is too high, only the heavy right side can move left. When too low, only the light left side moves right. Now open your eyes."
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When the sum was 24 (too heavy for target 18), which marker did you slide, and in which direction?",
                List.of(
                        "Right marker slid left to decrease the total sum",
                        "Left marker slid right to increase the total sum",
                        "Both markers moved outward away from each other",
                        "Right marker remained fixed while left marker moved twice"
                ),
                0,
                "In a sorted array, moving the right pointer to the left reduces the sum monotonically, bringing 24 closer to the target 18."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "while (left < right) { int sum = arr[left] + arr[right]; if (sum == target) return true; if (sum > target) right--; else left++; }",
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
                "A transparent vertical glass cylinder with a heavy magnetic base. Elements enter from the top.",
                "Vertical gravity chamber where incoming heavier elements crush smaller ones.",
                "Maintain monotonically increasing height from bottom to top.",
                List.of(
                        new SpatialComponentDto("Stack Chamber", "Top", "Vertical Aperture", "#A855F7"),
                        new SpatialComponentDto("Incoming Element", "Next", "Hovering at Top", "#F59E0B")
                ),
                List.of("10", "15", "8", "25", "12")
        );
        prime.setSvgVisual("""
                <svg viewBox="0 0 600 240" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <marker id="arrowDown" viewBox="0 0 10 10" refX="5" refY="6" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 1 0 L 5 10 L 9 0 z" fill="#F59E0B"/>
                    </marker>
                  </defs>
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <text x="30" y="32" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="13" font-weight="700">VERTICAL CYLINDER · MONOTONIC STACK</text>
                  <text x="570" y="32" text-anchor="end" fill="#F59E0B" font-family="JetBrains Mono, monospace" font-size="11">INCOMING ELEMENT: 25</text>
                  <rect x="80" y="55" width="140" height="165" rx="8" fill="#161514" stroke="#A855F7" stroke-width="2"/>
                  <rect x="95" y="165" width="110" height="45" rx="5" fill="rgba(16,185,129,0.2)" stroke="#10B981" stroke-width="2"/>
                  <text x="150" y="193" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="15" font-weight="700">30</text>
                  <rect x="95" y="110" width="110" height="45" rx="5" fill="rgba(239,68,68,0.2)" stroke="#EF4444" stroke-width="2" stroke-dasharray="3,3"/>
                  <text x="150" y="138" text-anchor="middle" fill="#F87171" font-family="JetBrains Mono, monospace" font-size="14" font-weight="700">20 (POPPED)</text>
                  <rect x="270" y="70" width="90" height="45" rx="5" fill="rgba(245,158,11,0.25)" stroke="#F59E0B" stroke-width="2"/>
                  <text x="315" y="98" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="15" font-weight="700">25</text>
                  <path d="M 270 92 Q 225 92 195 92" fill="none" stroke="#F59E0B" stroke-width="2" marker-end="url(#arrowDown)"/>
                  <rect x="390" y="55" width="185" height="165" rx="6" fill="#1A1917" stroke="#2B2A27"/>
                  <text x="405" y="78" fill="#F59E0B" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">STACK INVARIANT</text>
                  <text x="405" y="105" fill="#A855F7" font-family="JetBrains Mono, monospace" font-size="11">● Descending from base</text>
                  <text x="405" y="130" fill="#EF4444" font-family="JetBrains Mono, monospace" font-size="11">■ 25 &gt; 20 → Pop 20</text>
                  <text x="405" y="155" fill="#10B981" font-family="JetBrains Mono, monospace" font-size="11">★ 30 &gt; 25 → Push 25</text>
                  <line x1="405" y1="170" x2="560" y2="170" stroke="#33322E"/>
                  <text x="405" y="195" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="10">Result Stack: [30, 25]</text>
                </svg>
                """);

        List<SpatialStageDto> stages = List.of(
                new SpatialStageDto("ORIENTATION", "Picture a tall vertical glass cylinder. At the bottom lies a heavy stone numbered 30. Above it, a stone numbered 20. The stack is strictly descending.", 8, "Vertical cylinder with [30, 20]"),
                new SpatialStageDto("THE_CRUSH", "Now drop a heavy stone numbered 25 into the cylinder. It falls with immense weight. Because 25 is heavier than 20, stone 20 gets crushed and flies out!", 9, "Stone 20 popped by heavier 25"),
                new SpatialStageDto("SETTLING", "Stone 25 now rests directly on stone 30. Thirty is stronger than twenty-five, so it holds. The invariant is restored.", 8, "25 rests securely on 30"),
                new SpatialStageDto("INVARIANT_TAKEAWAY", "Every time an element enters, all weaker elements above its resting floor are eliminated. Now open your eyes.", 7, "Monotonic stack invariant")
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Close your eyes and breathe. Picture a tall vertical glass cylinder.",
                stages,
                "Close your eyes and breathe. Picture a tall vertical glass cylinder in dark space. At the bottom lies a heavy stone numbered 30. Above it, a stone numbered 20. The stack is strictly descending. " +
                "Now drop a heavy stone numbered 25 into the cylinder. It falls with immense weight. Because 25 is heavier than 20, stone 20 is crushed and ejected from the cylinder! " +
                "Stone 25 now settles directly onto stone 30. Thirty is heavier than twenty-five, so the foundation holds. " +
                "Feel the law: an incoming element purges every smaller element beneath it until it finds a stronger foundation. Now open your eyes."
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When stone 25 dropped into the cylinder containing [30, 20], what happened to stone 20?",
                List.of(
                        "Stone 20 was popped/ejected because it was smaller than 25",
                        "Stone 20 remained at the top above stone 25",
                        "Both stone 20 and 30 were destroyed",
                        "Stone 25 bounced off the top of stone 20"
                ),
                0,
                "In a monotonic decreasing stack, an incoming element larger than the top will pop all smaller elements to maintain the invariant."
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
                "A balanced branching mobile hanging from a celestial wire in dark space.",
                "Hierarchical binary decision mobile where smaller values branch left, larger branch right.",
                "Binary Search Tree property: Left < Root < Right.",
                List.of(
                        new SpatialComponentDto("Root Node", "50", "Center Balance Point", "#10B981"),
                        new SpatialComponentDto("Left Branch", "L", "Angled Down-Left", "#38BDF8"),
                        new SpatialComponentDto("Right Branch", "R", "Angled Down-Right", "#F59E0B")
                ),
                List.of("50", "25", "75", "10", "30", "60", "90")
        );
        prime.setSvgVisual("""
                <svg viewBox="0 0 600 240" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg">
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <text x="30" y="32" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="13" font-weight="700">BINARY SEARCH TREE · DECISION MOBILE</text>
                  <text x="570" y="32" text-anchor="end" fill="#F59E0B" font-family="JetBrains Mono, monospace" font-size="11">SEARCH FOR KEY: 30</text>
                  <line x1="300" y1="75" x2="190" y2="135" stroke="#38BDF8" stroke-width="2"/>
                  <line x1="300" y1="75" x2="410" y2="135" stroke="#383838" stroke-width="2"/>
                  <line x1="190" y1="135" x2="130" y2="190" stroke="#383838" stroke-width="2"/>
                  <line x1="190" y1="135" x2="250" y2="190" stroke="#10B981" stroke-width="2.5"/>
                  <circle cx="300" cy="75" r="22" fill="#1F1E1B" stroke="#38BDF8" stroke-width="2"/>
                  <text x="300" y="80" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="13" font-weight="700">50</text>
                  <circle cx="190" cy="135" r="20" fill="rgba(56,189,248,0.2)" stroke="#38BDF8" stroke-width="2"/>
                  <text x="190" y="140" text-anchor="middle" fill="#38BDF8" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">25</text>
                  <circle cx="410" cy="135" r="20" fill="#1F1E1B" stroke="#383838" stroke-width="1.5"/>
                  <text x="410" y="140" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="12">75</text>
                  <circle cx="250" cy="190" r="20" fill="rgba(16,185,129,0.25)" stroke="#10B981" stroke-width="2.5"/>
                  <text x="250" y="195" text-anchor="middle" fill="#10B981" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">30</text>
                  <circle cx="130" cy="190" r="18" fill="#1F1E1B" stroke="#383838" stroke-width="1.5"/>
                  <text x="130" y="195" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="11">10</text>
                  <text x="450" y="195" text-anchor="middle" fill="#10B981" font-family="JetBrains Mono, monospace" font-size="12" font-weight="700">Target 30 Found (L &gt; R)</text>
                </svg>
                """);

        List<SpatialStageDto> stages = List.of(
                new SpatialStageDto("ORIENTATION", "Picture a glowing celestial sphere in front of you with the number 50. Two silver cables hang down: left leads to cooler blue spheres, right leads to warmer amber spheres.", 8, "Center sphere 50 with two cables"),
                new SpatialStageDto("THE_DESCENT", "You are searching for 30. Touch the root sphere 50. Thirty is smaller than fifty, so you slide down the left cable to sphere 25.", 9, "Descend left: 30 < 50 to node 25"),
                new SpatialStageDto("THE_TURN", "At sphere 25, feel its weight. Thirty is greater than twenty-five, so you veer down its right cable. Snap! You arrive at sphere 30.", 9, "Turn right: 30 > 25 -> Found 30"),
                new SpatialStageDto("INVARIANT_TAKEAWAY", "Every decision cuts the remaining universe in half. Left is strictly lesser; right is strictly greater. Now open your eyes.", 7, "Logarithmic halving invariant")
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Close your eyes. Picture a glowing celestial sphere numbered 50.",
                stages,
                "Close your eyes. Picture a glowing celestial sphere numbered 50 hanging in dark space. Two silver cables branch down: left leads to cooler blue spheres, right leads to warm amber spheres. " +
                "You are searching for thirty. Place your hand on fifty. Thirty is smaller than fifty, so gravity slides you down the left cable to sphere 25. " +
                "Feel sphere 25. Thirty is greater than twenty-five, so you veer down its right cable. Snap! You lock onto sphere thirty. " +
                "Every single choice cuts the remaining universe in half. Now open your eyes."
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When standing at node 25 searching for 30, which direction did you travel and why?",
                List.of(
                        "Down the right branch, because 30 is greater than 25",
                        "Down the left branch, because 30 is less than 50",
                        "Back up to the root node 50",
                        "Directly across horizontally to node 75"
                ),
                0,
                "In a BST, any key greater than the current node must reside in its right subtree."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "while (node != null && node.val != target) { if (target < node.val) node = node.left; else node = node.right; }",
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
                "A glowing tape of numbers with an illuminated physical frame (accordion) expanding and contracting.",
                "Dynamic elastic frame sliding across continuous memory cells.",
                "Maintain longest valid contiguous subsegment.",
                List.of(
                        new SpatialComponentDto("Left Frame Edge", "L", "Index 0", "#EF4444"),
                        new SpatialComponentDto("Right Frame Edge", "R", "Index 0", "#10B981")
                ),
                List.of("1", "3", "2", "5", "1", "1", "2")
        );
        prime.setSvgVisual("""
                <svg viewBox="0 0 600 240" width="100%" height="auto" xmlns="http://www.w3.org/2000/svg">
                  <rect width="600" height="240" rx="8" fill="#141413" stroke="#2B2A27"/>
                  <text x="30" y="32" fill="#E5E5E5" font-family="JetBrains Mono, monospace" font-size="13" font-weight="700">SLIDING WINDOW · ELASTIC FRAME</text>
                  <text x="570" y="32" text-anchor="end" fill="#F59E0B" font-family="JetBrains Mono, monospace" font-size="11">TARGET SUM &gt;= 7</text>
                  <g transform="translate(30, 95)">
                    <rect x="0" y="0" width="60" height="50" rx="5" fill="#1F1E1B" stroke="#383838"/>
                    <text x="30" y="30" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="14">1</text>
                    <rect x="68" y="0" width="60" height="50" rx="5" fill="rgba(16,185,129,0.15)" stroke="#383838"/>
                    <text x="98" y="30" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="14" font-weight="700">3</text>
                    <rect x="136" y="0" width="60" height="50" rx="5" fill="rgba(16,185,129,0.15)" stroke="#383838"/>
                    <text x="166" y="30" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="14" font-weight="700">2</text>
                    <rect x="204" y="0" width="60" height="50" rx="5" fill="rgba(16,185,129,0.15)" stroke="#383838"/>
                    <text x="234" y="30" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="14" font-weight="700">5</text>
                    <rect x="272" y="0" width="60" height="50" rx="5" fill="#1F1E1B" stroke="#383838"/>
                    <text x="302" y="30" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="14">1</text>
                    <rect x="340" y="0" width="60" height="50" rx="5" fill="#1F1E1B" stroke="#383838"/>
                    <text x="370" y="30" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="14">1</text>
                    <rect x="408" y="0" width="60" height="50" rx="5" fill="#1F1E1B" stroke="#383838"/>
                    <text x="438" y="30" text-anchor="middle" fill="#A8A29E" font-family="JetBrains Mono, monospace" font-size="14">2</text>
                    <rect x="64" y="-8" width="204" height="66" rx="8" fill="none" stroke="#10B981" stroke-width="2.5" stroke-dasharray="6,3"/>
                    <text x="64" y="-14" fill="#EF4444" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">L (idx 1)</text>
                    <text x="268" y="-14" text-anchor="end" fill="#10B981" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">R (idx 3)</text>
                  </g>
                  <text x="300" y="200" text-anchor="middle" fill="#F59E0B" font-family="JetBrains Mono, monospace" font-size="11">Current Subarray [3, 2, 5] sum = 10 ≥ 7 → Contract L to minimize length</text>
                </svg>
                """);

        List<SpatialStageDto> stages = List.of(
                new SpatialStageDto("ORIENTATION", "Picture a horizontal conveyor belt of numbers. Resting on top is a glowing elastic rectangular window frame with a left and right border.", 8, "Elastic frame on conveyor belt"),
                new SpatialStageDto("EXPANSION", "Stretch the right edge of the frame to the right. As it expands, it swallows elements one by one, gathering momentum.", 8, "Right edge stretches forward"),
                new SpatialStageDto("CONTRACTION", "Suddenly a constraint breaks: the sum exceeds the threshold. Feel the tension! The right edge halts. Now pull the left edge inward like an accordion, shrinking the frame until the rule holds again.", 10, "Left edge contracts until valid"),
                new SpatialStageDto("INVARIANT_TAKEAWAY", "The window breathes: right expands to explore, left contracts to satisfy invariants. Now open your eyes.", 7, "Caterpillar expansion/contraction")
        );

        SpatialAudioScriptDto audio = new SpatialAudioScriptDto(
                "Close your eyes. Picture a horizontal conveyor belt of numbers.",
                stages,
                "Close your eyes. Picture a horizontal conveyor belt of numbers in front of you. Resting on top is a glowing elastic rectangular frame with left and right edges. " +
                "Stretch the right edge forward. As it expands, it swallows numbers one by one, gathering sum. " +
                "Suddenly a constraint breaks: the sum exceeds the limit. The right edge halts. Now pull the left edge inward like an accordion, shrinking the frame and discarding old elements until the balance is restored. " +
                "The window breathes like a caterpillar: right edge expands to explore, left edge contracts to preserve invariants. Now open your eyes."
        );

        SpatialRealityProbeDto probe = new SpatialRealityProbeDto(
                "When the sliding window violates the sum constraint, what mechanical action restores validity?",
                List.of(
                        "Left boundary moves inward to eject elements until valid",
                        "Right boundary immediately moves backwards",
                        "The entire window is reset to length 0",
                        "Both boundaries move outward simultaneously"
                ),
                0,
                "In sliding window techniques, the left boundary contracts inward to purge invalidating items while maintaining O(N) amortized time."
        );

        SpatialCodeBridgeDto code = new SpatialCodeBridgeDto(
                "for (int r = 0; r < n; r++) { add(arr[r]); while (invalid()) { remove(arr[l++]); } maxLen = Math.max(maxLen, r - l + 1); }",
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
}
