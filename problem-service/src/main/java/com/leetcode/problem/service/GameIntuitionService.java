package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.dto.GameIntuitionDto;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TrackType;
import com.leetcode.problem.repository.ProblemRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

@Service
public class GameIntuitionService {

    private static final Logger log = LoggerFactory.getLogger(GameIntuitionService.class);

    private final ProblemRepository problemRepository;
    private final ObjectMapper objectMapper;

    @Value("${groq.api.key:}")
    private String groqApiKey;

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String groqApiUrl;

    @Value("${groq.api.model:openai/gpt-oss-120b}")
    private String groqModel;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public GameIntuitionService(ProblemRepository problemRepository, ObjectMapper objectMapper) {
        this.problemRepository = problemRepository;
        this.objectMapper = objectMapper;
    }

    /**
     * Retrieves existing Game Intuition from database or synthesizes and persists it dynamically.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public String getOrGenerateGameIntuition(Problem problem) {
        GameIntuitionDto dto = resolveGameIntuitionDto(problem);
        return serializeQuietly(dto);
    }

    /**
     * Retrieves existing Game Intuition DTO or synthesizes and persists a fresh one.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public GameIntuitionDto resolveGameIntuitionDto(Problem problem) {
        if (problem == null) return null;

        if (problem.getGameIntuition() != null && !problem.getGameIntuition().trim().isEmpty()) {
            try {
                return objectMapper.readValue(problem.getGameIntuition(), GameIntuitionDto.class);
            } catch (Exception e) {
                log.warn("Stored Game Intuition JSON for problem '{}' could not be parsed, regenerating: {}",
                        problem.getId(), e.getMessage());
            }
        }

        GameIntuitionDto dto = generateGameIntuition(problem);
        persistDto(problem, dto, "Persisted dynamic Game Intuition");
        return dto;
    }

    /**
     * Force regenerate and persist new Game Intuition in database.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public String regenerateAndSave(Problem problem) {
        return serializeQuietly(regenerateAndSaveDto(problem));
    }

    /**
     * Force regenerate and return structured GameIntuitionDto.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public GameIntuitionDto regenerateAndSaveDto(Problem problem) {
        if (problem == null) return null;

        GameIntuitionDto dto = generateGameIntuition(problem);
        persistDto(problem, dto, "Regenerated and persisted Game Intuition");
        return dto;
    }

    private void persistDto(Problem problem, GameIntuitionDto dto, String actionLabel) {
        String json = serializeQuietly(dto);
        if (json == null) return;
        problem.setGameIntuition(json);
        problemRepository.save(problem);
        log.info("{} to database for problem '{}' ({})", actionLabel, problem.getTitle(), problem.getId());
    }

    private String serializeQuietly(GameIntuitionDto dto) {
        if (dto == null) return null;
        try {
            return objectMapper.writeValueAsString(dto);
        } catch (Exception e) {
            log.warn("Failed to serialize GameIntuitionDto to JSON: {}", e.getMessage());
            return null;
        }
    }

    private GameIntuitionDto generateGameIntuition(Problem problem) {
        // 1. If Groq API key is available, attempt real AI synthesis
        if (groqApiKey != null && !groqApiKey.isBlank()) {
            try {
                GameIntuitionDto aiGenerated = generateViaGroq(problem);
                if (aiGenerated != null) {
                    return aiGenerated;
                }
            } catch (Exception e) {
                log.warn("Groq AI Game Intuition synthesis failed, falling back to domain heuristics: {}", e.getMessage());
            }
        }

        // 2. Fallback to specialized domain heuristic synthesizer
        return generateHeuristicIntuition(problem);
    }

    /**
     * Synthesizes Game Intuition via Groq LLM
     */
    private GameIntuitionDto generateViaGroq(Problem problem) {
        String systemPrompt = """
            You are a Master Algorithm Pedagogy Game Designer.
            Transform any algorithmic coding problem into an intuitive, physical game metaphor (Chess, Mario platformer, Caterpillar two-pointers, Cinema Queue stack, RPG backpack knapsack, Tortoise & Hare racetrack).
            
            Return ONLY valid JSON matching this schema:
            {
              "gameTitle": "Title of the Game Metaphor",
              "gameArchetype": "PLATFORMER | CHESS | CATERPILLAR | CINEMA_QUEUE | KNAPSACK | RACETRACK | HIGHER_LOWER | PUZZLE",
              "tagline": "A 1-sentence physical summary of the game mechanics.",
              "gamePiece": {
                "name": "Name of the piece / player",
                "description": "Where it starts and what it represents"
              },
              "legalMoves": {
                "title": "Controls & Legal Moves",
                "description": "Exact step transitions allowed"
              },
              "winCondition": {
                "title": "Goal / Win Condition",
                "description": "What defines victory"
              },
              "revelation": {
                "title": "The Game Master Revelation",
                "forwardTrap": "The rookie mistake from staring forward",
                "backwardTrick": "The mental trick that instantly solves it"
              },
              "codeBlueprint": [
                { "phase": "1. Spawn / Base Case", "code": "code snippet" },
                { "phase": "2. State Transition", "code": "code snippet" },
                { "phase": "3. Victory Return", "code": "code snippet" }
              ],
              "simulationConfig": {
                "type": "PLATFORMER_STAIRS | GRID_CHESS | TWO_POINTER_ARRAY | STACK_QUEUE",
                "defaultN": 4,
                "defaultK": 2,
                "nLabel": "Label for N",
                "kLabel": "Label for K"
              }
            }
            """;

        String userPrompt = String.format("""
            Problem Title: %s
            Track: %s
            Difficulty: %s
            Description: %s
            Tags: %s
            Constraints: %s
            """,
                problem.getTitle(),
                problem.getTrack(),
                problem.getDifficulty(),
                problem.getDescription(),
                problem.getTags() != null ? String.join(", ", problem.getTags()) : "None",
                problem.getConstraints() != null ? String.join(", ", problem.getConstraints()) : "None"
        );

        try {
            String requestBody = objectMapper.writeValueAsString(new GroqChatRequest(
                    groqModel,
                    List.of(
                            new GroqMessage("system", systemPrompt),
                            new GroqMessage("user", userPrompt)
                    ),
                    0.2,
                    1200
            ));

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(groqApiUrl))
                    .header("Authorization", "Bearer " + groqApiKey)
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(8))
                    .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 200) {
                String raw = response.body();
                com.fasterxml.jackson.databind.JsonNode root = objectMapper.readTree(raw);
                String content = root.path("choices").path(0).path("message").path("content").asText();
                if (content != null && !content.isBlank()) {
                    String cleanJson = extractJson(content);
                    return objectMapper.readValue(cleanJson, GameIntuitionDto.class);
                }
            }
        } catch (Exception e) {
            log.warn("Groq request failed: {}", e.getMessage());
        }
        return null;
    }

    /**
     * Domain Heuristic Generator: produces rich, tailored Game Intuition for any algorithm
     */
    public GameIntuitionDto generateHeuristicIntuition(Problem problem) {
        String title = problem.getTitle() != null ? problem.getTitle().toLowerCase() : "";
        String desc = problem.getDescription() != null ? problem.getDescription().toLowerCase() : "";
        List<String> tags = problem.getTags() != null ? problem.getTags() : List.of();
        String tagsJoined = String.join(" ", tags).toLowerCase();

        // Archetype 1: Platformer Jumper (Climbing Stairs, Staircase, Jump Game)
        if (title.contains("climbing") || title.contains("stair") || desc.contains("staircase") ||
                title.contains("jump game") || (title.contains("step") && !title.contains("two-step"))) {
            GameIntuitionDto dto = new GameIntuitionDto(
                    "The Super Mario Stair Climber",
                    "PLATFORMER",
                    "A vertical 1D platformer where each platform accumulates the momentum of legal jump reach."
            );
            dto.setGamePiece(new GameIntuitionDto.ComponentInfo(
                    "Mario / The Runner",
                    "Starts at Tile 0 (Ground). Stands on one platform index i at a time."
            ));
            dto.setLegalMoves(new GameIntuitionDto.ComponentInfo(
                    "Jump 1 to K Steps",
                    "From platform i, jump forward by 1, 2, ..., up to K platforms."
            ));
            dto.setWinCondition(new GameIntuitionDto.ComponentInfo(
                    "Flagpole at Step N",
                    "Count all distinct jump trajectories that land exactly on the top platform N."
            ));
            dto.setRevelation(new GameIntuitionDto.RevelationInfo(
                    "Look Behind Mario's Feet!",
                    "Standing at Tile 0 and branching forward creates an explosive O(K^N) duplicate decision tree.",
                    "Stand on platform i and ask: 'From which tiles could Mario have launched directly here?' Sum the ways of the previous K platforms: dp[i] = sum(dp[i-step])."
            ));
            dto.setCodeBlueprint(List.of(
                    new GameIntuitionDto.CodeBlueprintStep("1. Ground Spawn", "dp[0] = 1; // 1 way to be at start"),
                    new GameIntuitionDto.CodeBlueprintStep("2. Advance Platforms", "for (int i = 1; i <= n; i++) {"),
                    new GameIntuitionDto.CodeBlueprintStep("3. Check Jump Reach", "    for (int s = 1; s <= k && i - s >= 0; s++) {"),
                    new GameIntuitionDto.CodeBlueprintStep("4. Aggregate Score", "        dp[i] = (dp[i] + dp[i - s]) % MOD;"),
                    new GameIntuitionDto.CodeBlueprintStep("5. Top Victory", "return dp[n]; // Reached Flagpole!")
            ));
            dto.setSimulationConfig(new GameIntuitionDto.SimulationConfig("PLATFORMER_STAIRS", 4, 2, "Steps (N)", "Max Jump (K)"));
            return dto;
        }

        // Archetype 1b: Fibonacci & Recurrence Sequence (Relay Runners / Caterpillar Crawl)
        if (title.contains("fibonacci") || title.contains("tribonacci") || title.contains("sequence") ||
                title.contains("lucas") || desc.contains("fibonacci")) {
            GameIntuitionDto dto = new GameIntuitionDto(
                    "The Fibonacci Relay Runners",
                    "CATERPILLAR",
                    "A baton-passing relay on a sequence of leaves where the next runner's energy is the sum of the previous two."
            );
            dto.setGamePiece(new GameIntuitionDto.ComponentInfo(
                    "Runner A & Runner B",
                    "Runner A holds F(i-2) and Runner B holds F(i-1). They leap forward together across the sequence."
            ));
            dto.setLegalMoves(new GameIntuitionDto.ComponentInfo(
                    "Pass the Baton & Slide",
                    "Sum the energies of Runner A + Runner B to form the new leaf F(i), then slide: A takes B's spot, B takes the new sum."
            ));
            dto.setWinCondition(new GameIntuitionDto.ComponentInfo(
                    "Reach Leaf N",
                    "Arrive at generation N and report the final runner's accumulated value F(N)."
            ));
            dto.setRevelation(new GameIntuitionDto.RevelationInfo(
                    "Only Keep 2 Batons!",
                    "Calling fib(n-1) + fib(n-2) recursively creates an explosive O(2^N) redundant calculation tree.",
                    "Slide 'a, b = b, a + b'. You only need the last two numbers at any time, reducing exponential work to O(N) time and O(1) space!"
            ));
            dto.setCodeBlueprint(List.of(
                    new GameIntuitionDto.CodeBlueprintStep("1. Base Cases", "if (n <= 1) return n;"),
                    new GameIntuitionDto.CodeBlueprintStep("2. Spawn Runners", "int a = 0, b = 1;"),
                    new GameIntuitionDto.CodeBlueprintStep("3. Slide Relay Window", "for (int i = 2; i <= n; i++) {\n    int next = a + b;\n    a = b;\n    b = next;\n}"),
                    new GameIntuitionDto.CodeBlueprintStep("4. Victory Hand-off", "return b; // F(n) reached!")
            ));
            dto.setSimulationConfig(new GameIntuitionDto.SimulationConfig("SEQUENCE_SLIDER", 6, 2, "Terms (N)", "Lookback (K)"));
            return dto;
        }

        // Archetype 1c: Knapsack & Coin Vault (Backpack, Perfect Squares, Coin Change)
        if (title.contains("square") || title.contains("coin") || title.contains("knapsack") ||
                title.contains("backpack") || title.contains("change") || tagsJoined.contains("knapsack")) {
            GameIntuitionDto dto = new GameIntuitionDto(
                    "The Minimal Tile Backpack",
                    "KNAPSACK",
                    "Pack square tiles or coins into an exact target vault using the minimum number of items."
            );
            dto.setGamePiece(new GameIntuitionDto.ComponentInfo(
                    "Adventurer Backpack",
                    "A knapsack with remaining capacity matching target sum N."
            ));
            dto.setLegalMoves(new GameIntuitionDto.ComponentInfo(
                    "Deposit Tile if Capacity Allows",
                    "For each candidate item (1, 4, 9, ...), pack it if its weight fits within remaining capacity."
            ));
            dto.setWinCondition(new GameIntuitionDto.ComponentInfo(
                    "Exact Capacity with Minimum Items",
                    "Fill the vault to exactly N using the fewest items possible."
            ));
            dto.setRevelation(new GameIntuitionDto.RevelationInfo(
                    "Subtract Item Weight from Current State!",
                    "Greedily picking the largest item first doesn't always yield the global minimum.",
                    "Look at dp[capacity - item_weight] + 1 to find the globally optimal sub-assembly!"
            ));
            dto.setCodeBlueprint(List.of(
                    new GameIntuitionDto.CodeBlueprintStep("1. Initialize Vault", "int[] dp = new int[n + 1];\nArrays.fill(dp, Integer.MAX_VALUE);\ndp[0] = 0;"),
                    new GameIntuitionDto.CodeBlueprintStep("2. Evaluate Items", "for (int i = 1; i <= n; i++) {\n    for (int s = 1; s * s <= i; s++) {\n        dp[i] = Math.min(dp[i], dp[i - s * s] + 1);\n    }\n}"),
                    new GameIntuitionDto.CodeBlueprintStep("3. Victory Minimum", "return dp[n];")
            ));
            dto.setSimulationConfig(new GameIntuitionDto.SimulationConfig("KNAPSACK_CAPACITY", 12, 3, "Target (N)", "Options"));
            return dto;
        }

        // Archetype 2: Chess & Grid Quest (Matrix, BFS, DFS, Word Search, N-Queens)
        if (title.contains("chess") || title.contains("knight") || title.contains("grid") || title.contains("island") ||
                title.contains("maze") || tagsJoined.contains("graph") || tagsJoined.contains("breadth-first search") || tagsJoined.contains("backtracking")) {
            GameIntuitionDto dto = new GameIntuitionDto(
                    "The Chess Knight's Grid Quest",
                    "CHESS",
                    "A 2D coordinate board where squares represent states and legal moves ripple outwards in waves."
            );
            dto.setGamePiece(new GameIntuitionDto.ComponentInfo(
                    "White Knight / Grid Explorer",
                    "Starts at coordinate (0, 0). Moves through valid board squares without crossing boundaries."
            ));
            dto.setLegalMoves(new GameIntuitionDto.ComponentInfo(
                    "Cardinals & Jumps",
                    "Transitions to neighboring unblocked cells (Up, Down, Left, Right or L-shaped Knight steps)."
            ));
            dto.setWinCondition(new GameIntuitionDto.ComponentInfo(
                    "Capture Target in Shortest Moves",
                    "Find the minimal move trajectory to reach the target cell (R, C) or visit every accessible region."
            ));
            dto.setRevelation(new GameIntuitionDto.RevelationInfo(
                    "Color Your Breadcrumbs (Visited Set)!",
                    "Wandering without memory causes endless circular loops and infinite recursion.",
                    "Explore in concentric ripples (Queue / BFS). The first time your ripple touches the target square is guaranteed to be the shortest path!"
            ));
            dto.setCodeBlueprint(List.of(
                    new GameIntuitionDto.CodeBlueprintStep("1. Place Starting Piece", "Queue<int[]> q = new LinkedList<>(); q.offer(start);"),
                    new GameIntuitionDto.CodeBlueprintStep("2. Mark Breadcrumbs", "boolean[][] visited = new boolean[R][C]; visited[r][c] = true;"),
                    new GameIntuitionDto.CodeBlueprintStep("3. Ripple Outward", "while (!q.isEmpty()) { int[] curr = q.poll(); ... }"),
                    new GameIntuitionDto.CodeBlueprintStep("4. Capture Target", "if (curr[0] == targetR && curr[1] == targetC) return dist;")
            ));
            dto.setSimulationConfig(new GameIntuitionDto.SimulationConfig("GRID_CHESS", 4, 4, "Rows", "Cols"));
            return dto;
        }

        // Archetype 3: The Caterpillar & Rubber Band (Two Pointers, Sliding Window)
        if (title.contains("two sum") || title.contains("substring") || title.contains("window") ||
                tagsJoined.contains("two pointers") || tagsJoined.contains("sliding window")) {
            GameIntuitionDto dto = new GameIntuitionDto(
                    "The Caterpillar & Rubber Band",
                    "CATERPILLAR",
                    "A hungry caterpillar crawling on a number line: the head stretches forward, and the tail pulls up to digest."
            );
            dto.setGamePiece(new GameIntuitionDto.ComponentInfo(
                    "The Two-Pointer Caterpillar",
                    "Head pointer (Right) and Tail pointer (Left) bounding an active subarray."
            ));
            dto.setLegalMoves(new GameIntuitionDto.ComponentInfo(
                    "Stretch & Contract",
                    "Head crawls right to ingest new elements. If constraints break, tail crawls right to shrink."
            ));
            dto.setWinCondition(new GameIntuitionDto.ComponentInfo(
                    "Max Window or Exact Target Match",
                    "Maximize the size of a valid window or locate the exact pair that sums to the target."
            ));
            dto.setRevelation(new GameIntuitionDto.RevelationInfo(
                    "Never Restart from Zero!",
                    "Re-scanning every window from the beginning wastes O(N^2) quadratic effort.",
                    "Monotonic motion: Both the Head and Tail only move forward. What you learned from the previous window stays valid for the next!"
            ));
            dto.setCodeBlueprint(List.of(
                    new GameIntuitionDto.CodeBlueprintStep("1. Initialize Caterpillar", "int left = 0;"),
                    new GameIntuitionDto.CodeBlueprintStep("2. Stretch Head", "for (int right = 0; right < n; right++) {"),
                    new GameIntuitionDto.CodeBlueprintStep("3. Shrink Tail on Violation", "    while (windowInvalid(left, right)) { left++; }"),
                    new GameIntuitionDto.CodeBlueprintStep("4. Record Best Length", "    maxLen = Math.max(maxLen, right - left + 1);")
            ));
            dto.setSimulationConfig(new GameIntuitionDto.SimulationConfig("TWO_POINTER_ARRAY", 6, 2, "Array Size", "Constraint"));
            return dto;
        }

        // Archetype 4: The Cinema Queue / Line of Sight (Monotonic Stack)
        if (title.contains("stack") || title.contains("greater") || title.contains("temperature") ||
                title.contains("histogram") || tagsJoined.contains("stack") || tagsJoined.contains("monotonic stack")) {
            GameIntuitionDto dto = new GameIntuitionDto(
                    "The Cinema Queue Spectator Game",
                    "CINEMA_QUEUE",
                    "Spectators standing in line at a movie theater where tall players obstruct the view of everyone shorter behind them."
            );
            dto.setGamePiece(new GameIntuitionDto.ComponentInfo(
                    "The Queue Spectators",
                    "Elements in an array entering a stack in order of arrival."
            ));
            dto.setLegalMoves(new GameIntuitionDto.ComponentInfo(
                    "Step in & Obstruct",
                    "New person steps up. Pop every shorter person ahead of them because their view is permanently blocked."
            ));
            dto.setWinCondition(new GameIntuitionDto.ComponentInfo(
                    "Find the First Taller Player",
                    "Determine for every element the first future element that is strictly greater."
            ));
            dto.setRevelation(new GameIntuitionDto.RevelationInfo(
                    "Shorter Players Are Irrelevant!",
                    "Scanning forward for each person takes O(N^2) redundant comparisons.",
                    "Maintain a descending stack: if a new element is taller, it resolves the question for all smaller elements waiting on the stack in O(1) amortized time."
            ));
            dto.setCodeBlueprint(List.of(
                    new GameIntuitionDto.CodeBlueprintStep("1. Open Theater Line", "Stack<Integer> stack = new Stack<>();"),
                    new GameIntuitionDto.CodeBlueprintStep("2. Next Person Steps Up", "for (int i = 0; i < n; i++) {"),
                    new GameIntuitionDto.CodeBlueprintStep("3. Discard Obstructed", "    while (!stack.isEmpty() && arr[stack.peek()] < arr[i]) {"),
                    new GameIntuitionDto.CodeBlueprintStep("4. Answer Found", "        res[stack.pop()] = arr[i];"),
                    new GameIntuitionDto.CodeBlueprintStep("5. Join Line", "    stack.push(i);")
            ));
            dto.setSimulationConfig(new GameIntuitionDto.SimulationConfig("STACK_QUEUE", 5, 0, "Spectators", ""));
            return dto;
        }

        // Archetype 5: Default General Game Archetype (Puzzle / Level Quest)
        GameIntuitionDto dto = new GameIntuitionDto(
                problem.getTitle() + " - The State Strategy Game",
                "PUZZLE",
                "Model the inputs as game pieces on a board with precise rules of movement toward a verified winning state."
        );
        dto.setGamePiece(new GameIntuitionDto.ComponentInfo(
                "Input Data Pieces",
                "The initial values given in the problem representing the starting state of the board."
        ));
        dto.setLegalMoves(new GameIntuitionDto.ComponentInfo(
                "Transformation Moves",
                "Operations permitted by the constraints that transform the state without violating invariants."
        ));
        dto.setWinCondition(new GameIntuitionDto.ComponentInfo(
                "Optimal Goal State",
                "Produce the verified result (minimum cost, maximum elements, or exact boolean condition)."
        ));
        dto.setRevelation(new GameIntuitionDto.RevelationInfo(
                "Break Down the Sub-Games!",
                "Trying to solve the whole problem all at once is overwhelming.",
                "Identify the smallest sub-puzzle (Base Case), solve it, and build momentum inductively toward the final answer."
        ));
        dto.setCodeBlueprint(List.of(
                new GameIntuitionDto.CodeBlueprintStep("1. State Setup", "Initialize verified baseline and edge-case guards."),
                new GameIntuitionDto.CodeBlueprintStep("2. Core Transition Loop", "Execute optimal state transformations according to rules."),
                new GameIntuitionDto.CodeBlueprintStep("3. Win Condition", "Return calculated optimal result.")
        ));
        dto.setSimulationConfig(new GameIntuitionDto.SimulationConfig("PUZZLE", 4, 2, "Items (N)", "Target"));
        return dto;
    }

    private String extractJson(String text) {
        text = text.trim();
        if (text.startsWith("```json")) {
            text = text.substring(7);
        } else if (text.startsWith("```")) {
            text = text.substring(3);
        }
        if (text.endsWith("```")) {
            text = text.substring(0, text.length() - 3);
        }
        return text.trim();
    }

    // Helper POJOs for Groq chat completion API
    private record GroqChatRequest(String model, List<GroqMessage> messages, double temperature, int max_tokens) {}
    private record GroqMessage(String role, String content) {}
}
