package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class AiProblemGeneratorService {

    private static final Logger log = LoggerFactory.getLogger(AiProblemGeneratorService.class);

    private final ProblemService problemService;
    private final TestCaseService testCaseService;
    private final NodeHarnessRunner nodeHarnessRunner;
    private final Map<TrackType, LabTrackPlugin> trackPlugins = new EnumMap<>(TrackType.class);
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${groq.api.key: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}")
    private String groqApiKey;

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String groqApiUrl;

    @Value("${groq.api.model:openai/gpt-oss-120b}")
    private String groqModel;

    @Value("${groq.api.backup-model:openai/gpt-oss-20b}")
    private String groqBackupModel;

    @Value("${groq.api.timeout-seconds:45}")
    private int groqTimeoutSeconds;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    public AiProblemGeneratorService(ProblemService problemService, TestCaseService testCaseService) {
        this(problemService, testCaseService, new NodeHarnessRunner(new ObjectMapper()), List.of());
    }

    public AiProblemGeneratorService(ProblemService problemService,
                                     TestCaseService testCaseService,
                                     NodeHarnessRunner nodeHarnessRunner) {
        this(problemService, testCaseService, nodeHarnessRunner, List.of());
    }

    @Autowired
    public AiProblemGeneratorService(ProblemService problemService,
                                     TestCaseService testCaseService,
                                     NodeHarnessRunner nodeHarnessRunner,
                                     List<LabTrackPlugin> plugins) {
        this.problemService = problemService;
        this.testCaseService = testCaseService;
        this.nodeHarnessRunner = nodeHarnessRunner;
        if (plugins != null) {
            for (LabTrackPlugin p : plugins) {
                if (p != null && p.track() != null) {
                    trackPlugins.put(p.track(), p);
                }
            }
        }
    }

    /**
     * Analyzes course document text and generates requested problems (configurable Easy, Medium, Hard)
     * using the real AI LLM agent (Groq API / agy CLI) when available,
     * with graceful fallback to heuristic domain generation if offline.
     */
    public List<Problem> generateProblemsForDocument(String courseId, String documentId, String documentTitle, String content) {
        return generateProblemsForDocument(courseId, documentId, documentTitle, content, "ALGORITHMS", 1, 1, 0);
    }

    public List<Problem> generateProblemsForDocument(String courseId, String documentId, String documentTitle, String content, int easyCount, int mediumCount, int hardCount) {
        return generateProblemsForDocument(courseId, documentId, documentTitle, content, "ALGORITHMS", easyCount, mediumCount, hardCount);
    }

    public List<Problem> generateProblemsForDocument(String courseId, String documentId, String documentTitle, String content, String track, int easyCount, int mediumCount, int hardCount) {
        int safeEasy = Math.max(0, easyCount);
        int safeMedium = Math.max(0, mediumCount);
        int safeHard = Math.max(0, hardCount);
        if (safeEasy + safeMedium + safeHard == 0) {
            safeEasy = 1;
            safeMedium = 1;
        }

        TrackType trackType = TrackType.fromString(track);

        log.info("AI Problem Generator triggered for document: '{}' (courseId: {}, track: {}) with config: {} Easy, {} Medium, {} Hard",
                documentTitle, courseId, trackType, safeEasy, safeMedium, safeHard);

        // 1. Attempt Real AI Generation via Groq API (Primary)
        if (groqApiKey != null && !groqApiKey.isBlank()) {
            try {
                List<Problem> groqProblems = invokeGroqLlm(courseId, documentId, documentTitle, content, trackType, safeEasy, safeMedium, safeHard);
                if (groqProblems != null && !groqProblems.isEmpty()) {
                    log.info("Successfully generated {} REAL AI problems via Groq API ({}) for document '{}' on track {}",
                            groqProblems.size(), groqModel, documentTitle, trackType);
                    return groqProblems;
                }
            } catch (Exception e) {
                log.warn("Groq API problem generation encountered an issue: {}. Attempting fallback to agy CLI.", e.getMessage());
            }
        }

        // 2. Secondary fallback: Attempt Real AI Generation via agy LLM CLI
        File agyBin = new File("/home/pavan/.local/bin/agy");
        if (agyBin.exists() && agyBin.canExecute()) {
            try {
                List<Problem> realAiProblems = invokeAgyLlm(courseId, documentId, documentTitle, content, trackType, safeEasy, safeMedium, safeHard);
                if (realAiProblems != null && !realAiProblems.isEmpty()) {
                    log.info("Successfully generated {} REAL AI problems via agy LLM for document '{}' on track {}", realAiProblems.size(), documentTitle, trackType);
                    return realAiProblems;
                }
            } catch (Exception e) {
                log.warn("Real AI LLM problem generation encountered an issue: {}. Falling back to domain heuristic.", e.getMessage());
            }
        } else {
            log.info("agy LLM CLI not available at {}. Using domain heuristic generator.", agyBin.getAbsolutePath());
        }

        // 3. Fallback to Domain Heuristic Generator
        return generateFallbackForTrack(trackType, courseId, documentId, documentTitle, content, safeEasy, safeMedium, safeHard);
    }

    private List<Problem> generateFallbackForTrack(TrackType trackType, String courseId, String documentId,
                                                   String documentTitle, String content,
                                                   int easyCount, int mediumCount, int hardCount) {
        LabTrackPlugin plugin = trackPlugins.get(trackType);
        if (plugin != null) {
            return plugin.generateFallbackProblems(courseId, documentId, documentTitle, content, easyCount, mediumCount, hardCount);
        }
        return switch (trackType) {
            case SYSTEMS -> generateSystemsFallbackProblems(courseId, documentId, documentTitle, content, easyCount, mediumCount, hardCount);
            case DATABASE -> generateDatabaseFallbackProblems(courseId, documentId, documentTitle, content, easyCount, mediumCount, hardCount);
            case SYS_DESIGN -> generateSysDesignFallbackProblems(courseId, documentId, documentTitle, content, easyCount, mediumCount, hardCount);
            case SDK -> generateSdkFallbackProblems(courseId, documentId, documentTitle, content, easyCount, mediumCount, hardCount);
            default -> generateFallbackProblems(courseId, documentId, documentTitle, content, easyCount, mediumCount, hardCount);
        };
    }

    private List<Problem> invokeGroqLlm(String courseId, String documentId, String documentTitle, String content, TrackType trackType, int easyCount, int mediumCount, int hardCount) throws Exception {
        String prompt = buildPromptForTrack(trackType, documentTitle, content, 8000, easyCount, mediumCount, hardCount);

        try {
            return callGroqEndpoint(groqModel, prompt, courseId, documentId, documentTitle, content, trackType, easyCount, mediumCount, hardCount);
        } catch (Exception e) {
            if (groqBackupModel != null && !groqBackupModel.isBlank() && !groqBackupModel.equals(groqModel)) {
                log.warn("Groq model {} failed ({}), retrying with backup model {}...", groqModel, e.getMessage(), groqBackupModel);
                return callGroqEndpoint(groqBackupModel, prompt, courseId, documentId, documentTitle, content, trackType, easyCount, mediumCount, hardCount);
            }
            throw e;
        }
    }

    String buildPromptForTrack(TrackType trackType, String documentTitle, String content,
                               int maxChars, int easyCount, int mediumCount, int hardCount) {
        String excerpt = extractPromptExcerpt(content, trackType, maxChars);
        LabTrackPlugin plugin = trackPlugins.get(trackType);
        if (plugin != null) {
            return plugin.buildGenerationPrompt(documentTitle, excerpt, easyCount, mediumCount, hardCount);
        }
        return switch (trackType) {
            case SYSTEMS -> buildSystemsAgyPrompt(documentTitle, excerpt, easyCount, mediumCount, hardCount);
            case DATABASE -> buildDatabaseAgyPrompt(documentTitle, excerpt, easyCount, mediumCount, hardCount);
            case SYS_DESIGN -> buildSysDesignAgyPrompt(documentTitle, excerpt, easyCount, mediumCount, hardCount);
            case SDK -> buildSdkAgyPrompt(documentTitle, excerpt, easyCount, mediumCount, hardCount);
            default -> buildAgyPrompt(documentTitle, excerpt, easyCount, mediumCount, hardCount);
        };
    }

    String extractPromptExcerpt(String content, TrackType trackType, int maxChars) {
        if (content == null || content.isBlank()) return "";
        String trimmed = content.trim();
        LabTrackPlugin plugin = trackPlugins.get(trackType);
        if (plugin != null) {
            return plugin.extractPromptExcerpt(trimmed, maxChars);
        }
        if (trackType == TrackType.SDK && trimmed.startsWith("{")
                && (trimmed.contains("\"openapi\"") || trimmed.contains("\"swagger\""))
                && trimmed.contains("\"paths\"")) {
            String summary = summarizeOpenApiJson(trimmed, maxChars);
            if (summary != null && !summary.isBlank()) {
                return summary;
            }
        }
        return trimmed.length() > maxChars ? trimmed.substring(0, maxChars) : trimmed;
    }

    private String summarizeOpenApiJson(String json, int maxChars) {
        try {
            JsonNode root = objectMapper.readTree(json);
            StringBuilder sb = new StringBuilder();
            JsonNode info = root.path("info");
            sb.append("OpenAPI Specification: ").append(info.path("title").asText("API Spec"))
                    .append(" (v").append(info.path("version").asText("1")).append(")\n");

            JsonNode schemes = root.path("components").path("securitySchemes");
            if (schemes.isObject() && schemes.size() > 0) {
                sb.append("SecuritySchemes: ");
                schemes.fieldNames().forEachRemaining(name -> sb.append(name).append(" (")
                        .append(schemes.get(name).path("type").asText())
                        .append(" ").append(schemes.get(name).path("scheme").asText("")).append(") "));
                sb.append("\n");
            }

            sb.append("\nEndpoints:\n");
            JsonNode paths = root.path("paths");
            Iterator<String> pathIt = paths.fieldNames();
            while (pathIt.hasNext() && sb.length() < maxChars - 500) {
                String path = pathIt.next();
                JsonNode ops = paths.get(path);
                if (!ops.isObject()) continue;
                Iterator<String> methodIt = ops.fieldNames();
                while (methodIt.hasNext() && sb.length() < maxChars - 300) {
                    String method = methodIt.next();
                    if (Set.of("parameters", "servers").contains(method)) continue;
                    JsonNode op = ops.get(method);
                    sb.append("- ").append(method.toUpperCase(Locale.ROOT)).append(" ").append(path);
                    String opId = op.path("operationId").asText("");
                    String summary = op.path("summary").asText("");
                    if (!opId.isBlank()) sb.append(" [").append(opId).append("]");
                    if (!summary.isBlank()) sb.append(": ").append(summary);
                    if (op.has("parameters") && op.get("parameters").isArray() && op.get("parameters").size() > 0) {
                        List<String> pNames = new ArrayList<>();
                        op.get("parameters").forEach(pr -> pNames.add(pr.path("name").asText() + "(" + pr.path("in").asText() + ")"));
                        sb.append(" | params: ").append(String.join(", ", pNames));
                    }
                    sb.append("\n");
                }
            }

            JsonNode schemas = root.path("components").path("schemas");
            if (schemas.isObject() && schemas.size() > 0 && sb.length() < maxChars - 300) {
                sb.append("\nSchemas:\n");
                Iterator<String> sIt = schemas.fieldNames();
                while (sIt.hasNext() && sb.length() < maxChars - 120) {
                    String sName = sIt.next();
                    JsonNode props = schemas.get(sName).path("properties");
                    List<String> fields = new ArrayList<>();
                    if (props.isObject()) {
                        props.fieldNames().forEachRemaining(fields::add);
                    }
                    sb.append("- ").append(sName).append(": ").append(String.join(", ", fields)).append("\n");
                }
            }
            return sb.length() > maxChars ? sb.substring(0, maxChars) : sb.toString();
        } catch (Exception e) {
            return null;
        }
    }

    private List<Problem> callGroqEndpoint(String model, String prompt, String courseId, String documentId, String documentTitle, String content, TrackType trackType, int easyCount, int mediumCount, int hardCount) throws Exception {
        log.info("Sending prompt to Groq API (model: {}) for document: '{}' (Track: {}, {} Easy, {} Med, {} Hard)...",
                model, documentTitle, trackType, easyCount, mediumCount, hardCount);

        ObjectNode reqBody = objectMapper.createObjectNode();
        reqBody.put("model", model);
        reqBody.put("temperature", 0.2);
        reqBody.put("max_tokens", 8192);

        ObjectNode responseFormat = reqBody.putObject("response_format");
        responseFormat.put("type", "json_object");

        ArrayNode messages = reqBody.putArray("messages");
        ObjectNode userMsg = messages.addObject();
        userMsg.put("role", "user");
        userMsg.put("content", prompt);

        String requestJson = objectMapper.writeValueAsString(reqBody);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(groqApiUrl))
                .timeout(Duration.ofSeconds(groqTimeoutSeconds > 0 ? groqTimeoutSeconds : 75))
                .header("Authorization", "Bearer " + groqApiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", "BuildStackLab/1.0")
                .POST(HttpRequest.BodyPublishers.ofString(requestJson, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));

        if (response.statusCode() != 200) {
            log.warn("Groq API returned HTTP {}: {}", response.statusCode(), response.body());
            throw new RuntimeException("Groq API returned HTTP " + response.statusCode() + ": " + response.body());
        }

        JsonNode responseJson = objectMapper.readTree(response.body());
        JsonNode choices = responseJson.get("choices");
        if (choices == null || !choices.isArray() || choices.isEmpty()) {
            throw new RuntimeException("Groq API returned no choices in response");
        }

        String contentText = choices.get(0).path("message").path("content").asText();
        if (contentText == null || contentText.isBlank()) {
            throw new RuntimeException("Groq API returned empty message content");
        }

        String jsonStr = extractJsonBlock(contentText);
        return parseAndPersistGeneratedProblems(jsonStr, courseId, documentId, documentTitle, content, trackType, easyCount, mediumCount, hardCount);
    }

    private List<Problem> invokeAgyLlm(String courseId, String documentId, String documentTitle, String content, TrackType trackType, int easyCount, int mediumCount, int hardCount) throws Exception {
        String prompt = buildPromptForTrack(trackType, documentTitle, content, 4000, easyCount, mediumCount, hardCount);

        log.info("Sending prompt to agy LLM agent (--effort low) for document: '{}' (Track: {}, {} Easy, {} Med, {} Hard)...",
                documentTitle, trackType, easyCount, mediumCount, hardCount);
        ProcessBuilder pb = new ProcessBuilder("/home/pavan/.local/bin/agy", "--effort", "low", "-p", prompt);
        pb.redirectErrorStream(false);
        Process proc = pb.start();

        ByteArrayOutputStream stdoutBaos = new ByteArrayOutputStream();
        ByteArrayOutputStream stderrBaos = new ByteArrayOutputStream();

        Thread outThread = new Thread(() -> {
            try {
                proc.getInputStream().transferTo(stdoutBaos);
            } catch (Exception ignored) {}
        });
        Thread errThread = new Thread(() -> {
            try {
                proc.getErrorStream().transferTo(stderrBaos);
            } catch (Exception ignored) {}
        });
        outThread.start();
        errThread.start();

        boolean finished = proc.waitFor(120, TimeUnit.SECONDS);
        if (!finished) {
            proc.destroyForcibly();
            throw new RuntimeException("agy LLM process timed out after 120s");
        }
        outThread.join(2000);
        errThread.join(2000);

        String stdout = stdoutBaos.toString(StandardCharsets.UTF_8).trim();
        if (stdout.isEmpty()) {
            String stderr = stderrBaos.toString(StandardCharsets.UTF_8).trim();
            throw new RuntimeException("agy returned empty stdout. stderr: " + stderr);
        }

        String jsonStr = extractJsonBlock(stdout);
        return parseAndPersistGeneratedProblems(jsonStr, courseId, documentId, documentTitle, content, trackType, easyCount, mediumCount, hardCount);
    }

    public static String cleanLatexMath(String raw) {
        if (raw == null || raw.isBlank()) return raw;
        String s = raw;
        s = s.replaceAll("\\\\(text|mathrm|mathbf)\\{\\s*([^}]+?)\\s*\\}", " $2 ");
        s = s.replaceAll("\\\\frac\\{([^}]+)\\}\\{([^}]+)\\}", "($1 / $2)");
        s = s.replaceAll("\\\\lfloor\\s*(.*?)\\s*\\\\rfloor", "floor($1)");
        s = s.replaceAll("\\\\lceil\\s*(.*?)\\s*\\\\rceil", "ceil($1)");
        s = s.replaceAll("\\\\log\\b", "log");
        s = s.replaceAll("\\\\Delta\\b", "Δ");
        s = s.replaceAll("\\\\sum\\b", "∑");
        s = s.replaceAll("\\\\infty\\b", "∞");
        s = s.replaceAll("\\\\le\\b|\\\\leq\\b", "<=");
        s = s.replaceAll("\\\\ge\\b|\\\\geq\\b", ">=");
        s = s.replaceAll("\\\\ne\\b|\\\\neq\\b", "!=");
        s = s.replaceAll("\\\\times\\b", "*");
        s = s.replaceAll("\\\\cdot\\b", "*");
        s = s.replaceAll("\\\\approx\\b", "~");
        s = s.replaceAll("\\\\pm\\b", "+/-");
        s = s.replaceAll("\\\\to\\b", "->");
        s = s.replaceAll("\\\\mu\\s*s?", "us");
        s = s.replaceAll("\\\\_", "_");
        s = s.replaceAll("\\\\(\\{|\\})", "$1");
        s = s.replaceAll("\\$\\$([\\s\\S]*?)\\$\\$", "$1");
        s = s.replaceAll("\\$([^$\\n]+)\\$", "$1");
        s = s.replaceAll(" +", " ");
        s = s.replaceAll(" ([.,;:!?)])", "$1");
        return s.trim();
    }

    private String buildSystemsAgyPrompt(String documentTitle, String excerpt, int easyCount, int mediumCount, int hardCount) {
        int total = easyCount + mediumCount + hardCount;
        StringBuilder diffReqs = new StringBuilder();
        if (easyCount > 0) diffReqs.append(String.format("- Exactly %d EASY systems lab(s) (marked with \"difficulty\": \"EASY\") (e.g., thread-safe atomic counter, bounded barrier, single-lock token bucket rate limiter)\n", easyCount));
        if (mediumCount > 0) diffReqs.append(String.format("- Exactly %d MEDIUM systems lab(s) (marked with \"difficulty\": \"MEDIUM\") (e.g., bounded blocking queue with condition variables, fair read-write lock, virtual memory LRU page replacement cache)\n", mediumCount));
        if (hardCount > 0) diffReqs.append(String.format("- Exactly %d HARD systems lab(s) (marked with \"difficulty\": \"HARD\") (e.g., lock-free Treiber stack using CAS/atomic references, dining philosophers deadlock-free resource hierarchy, work-stealing deque)\n", hardCount));

        return """
            You are a Principal Operating Systems and Concurrency Systems Engineer (like Linus Torvalds). Based STRICTLY on the following course/academic document:
            Title: %s
            Excerpt:
            %s

            CRITICAL COUNT AND DIFFICULTY REQUIREMENT:
            You MUST create an array of EXACTLY %d OS & Systems Internals multi-threaded coding challenges in the "problems" array.
            The requested breakdown is:
            %s
            Total items in "problems" MUST BE EXACTLY %d. Do NOT stop early. Do NOT return fewer than %d problems!
            Under no circumstances should any requested difficulty tier be omitted.

            Requirements:
            - Track: OS & SYSTEMS INTERNALS. Focus strictly on multi-threaded concurrency, mutexes, locks, kernel synchronization, memory models, and race condition elimination.
            - Respond ONLY with valid, parseable JSON. Do not include introductory or concluding conversational text.
            - Write problem descriptions in clear, intuitive systems engineering style explaining the concurrency invariants and thread safety contract.
            - DO NOT use raw LaTeX dollar signs ($ or $$). Instead, use clean formatting (`capacity`, `O(1)`, `while-loop`).
            - Each problem's "difficulty" MUST strictly match the requested tier ("EASY", "MEDIUM", or "HARD").
            - Specify clear "invariants": [3-4 strict systems constraints like "Capacity: 1 <= capacity <= 1000", "Thread safety: Up to 32 concurrent worker threads", "Zero deadlocks", "No busy-waiting spinlocks; await condition variables"].
            - "category": e.g., "Concurrency", "Memory Management", "Kernel Primitives", "I/O & Scheduling".
            - starterTemplates: MUST contain well-structured, multi-line STARTER BOILERPLATE (scaffolding/stubs) for all 5 languages: "Java", "Python3", "C++", "TypeScript", and "JavaScript".
              FORMATTING & DESIGN RULES:
              * NEVER collapse a class, method, or function body onto a single line! Always format with explicit \n line breaks and 4-space indentation.
              * Use a descriptive domain class name matching the problem (never generic "ProblemClass" or "Solution").
              * CRITICAL: DO NOT PROVIDE THE SOLUTION in starterTemplates! Provide ONLY the class structure, synchronization/state field placeholders, constructor, empty method stubs with "// TODO: Implement thread-safe synchronization", and compiling placeholder return values (e.g., return false;, return null;, return 0;, return [];, or pass).
            - testHarnessCode: A comprehensive executable verification harness or stress-test snippet demonstrating concurrent safety with explicit assertions (e.g., verifying mutual exclusion, zero deadlock, race-free throughput, or simulated thread run results).

            Exact JSON Schema:
            {
              "problems": [
                {
                  "title": "Problem Title",
                  "difficulty": "EASY",
                  "category": "Concurrency",
                  "description": "Full Markdown systems specification...",
                  "invariants": [
                    "Capacity: 1 <= capacity <= 1000",
                    "Thread safety: Up to 32 concurrent worker threads",
                    "Zero deadlock guarantee under high contention"
                  ],
                  "starterTemplates": {
                    "Java": "import java.util.concurrent.locks.*;\\n\\npublic class DomainCoordinator {\\n    // TODO: Declare synchronization primitives (locks, conditions, atomics)\\n\\n    public DomainCoordinator(int capacity) {\\n        // TODO: Initialize synchronization state\\n    }\\n\\n    public boolean execute() {\\n        // TODO: Implement thread-safe synchronization\\n        return false;\\n    }\\n}",
                    "Python3": "import threading\\n\\nclass DomainCoordinator:\\n    def __init__(self, capacity: int):\\n        # TODO: Initialize synchronization primitives\\n        pass\\n\\n    def execute(self) -> bool:\\n        # TODO: Implement thread-safe synchronization\\n        return False",
                    "C++": "#include <mutex>\\n#include <condition_variable>\\n\\nclass DomainCoordinator {\\n    // TODO: Declare synchronization primitives\\npublic:\\n    DomainCoordinator(int capacity) {\\n        // TODO: Initialize synchronization state\\n    }\\n\\n    bool execute() {\\n        // TODO: Implement thread-safe synchronization\\n        return false;\\n    }\\n};",
                    "TypeScript": "class DomainCoordinator {\\n    constructor(capacity: number) {\\n        // TODO: Initialize concurrency structures\\n    }\\n\\n    execute(): boolean {\\n        // TODO: Implement thread-safe synchronization\\n        return false;\\n    }\\n}",
                    "JavaScript": "class DomainCoordinator {\\n    constructor(capacity) {\\n        // TODO: Initialize concurrency structures\\n    }\\n\\n    execute() {\\n        // TODO: Implement thread-safe synchronization\\n        return false;\\n    }\\n}"
                  },
                  "testHarnessCode": "Threads: 16 producers, 16 consumers\\nDeadlocks: 0\\nStatus: PASSED"
                }
              ]
            }
            """.formatted(documentTitle, excerpt, total, diffReqs.toString(), total, total);
    }

    private String buildDatabaseAgyPrompt(String documentTitle, String excerpt, int easyCount, int mediumCount, int hardCount) {
        int total = easyCount + mediumCount + hardCount;
        StringBuilder diffReqs = new StringBuilder();
        if (easyCount > 0) diffReqs.append(String.format("- Exactly %d EASY database engine lab(s) (marked with \"difficulty\": \"EASY\") (e.g., in-memory page buffer pool with CLOCK eviction, row-to-columnar serialization, hash index scanner)\n", easyCount));
        if (mediumCount > 0) diffReqs.append(String.format("- Exactly %d MEDIUM database engine lab(s) (marked with \"difficulty\": \"MEDIUM\") (e.g., append-only Write-Ahead Logging (WAL) with ARIES crash recovery redo/undo, strict two-phase locking SS2PL concurrency manager, cost-based query access path optimizer)\n", mediumCount));
        if (hardCount > 0) diffReqs.append(String.format("- Exactly %d HARD database engine lab(s) (marked with \"difficulty\": \"HARD\") (e.g., B+ Tree page split & leaf range scan, LSM-tree MemTable to SSTable compaction with tombstones, MVCC snapshot isolation transaction engine)\n", hardCount));

        return """
            You are a Principal Database Kernel and Storage Engine Engineer (like Jim Gray or Michael Stonebraker). Based STRICTLY on the following course/academic document:
            Title: %s
            Excerpt:
            %s

            CRITICAL COUNT AND DIFFICULTY REQUIREMENT:
            You MUST create an array of EXACTLY %d Database & Storage Engine coding challenges in the "problems" array.
            The requested breakdown is:
            %s
            Total items in "problems" MUST BE EXACTLY %d. Do NOT stop early. Do NOT return fewer than %d problems!
            Under no circumstances should any requested difficulty tier be omitted.

            Requirements:
            - Track: DATABASE & STORAGE ENGINES. Focus strictly on storage structures (B+ Trees, LSM-Trees, Page Buffers), durability & recovery (WAL, ARIES, Checkpoints), transaction isolation (2PL, MVCC, Serializable), and query engine execution.
            - Respond ONLY with valid, parseable JSON. Do not include introductory or concluding conversational text.
            - Write problem descriptions in clear, intuitive database kernel engineering style explaining the storage invariants and ACID rules.
            - DO NOT use raw LaTeX dollar signs ($ or $$). Instead, use clean formatting (`capacity`, `O(log N)`, `O(1)`).
            - Each problem's "difficulty" MUST strictly match the requested tier ("EASY", "MEDIUM", or "HARD").
            - Specify clear "invariants": [3-4 strict database storage constraints like "Log Sequence Number (LSN) strictly monotonically increasing", "All leaf pages must reside at identical depth", "Zero dirty frames unwritten before commit", "Compaction guarantees sorted non-overlapping runs"].
            - "category": e.g., "Indexing & Storage", "Durability & ACID", "Caching & In-Memory", "Transaction Isolation", "Storage Engines", "Query Engine".
            - starterTemplates: MUST contain well-structured, multi-line STARTER BOILERPLATE (scaffolding/stubs) for all 5 languages: "Java", "Python3", "C++", "TypeScript", and "JavaScript".
              FORMATTING & DESIGN RULES:
              * NEVER collapse a class, method, or function body onto a single line! Always format with explicit \n line breaks and 4-space indentation.
              * Use a descriptive storage component class name matching the problem (never generic "ProblemClass" or "Solution").
              * CRITICAL: DO NOT PROVIDE THE SOLUTION in starterTemplates! Provide ONLY the class structure, storage field declarations, constructor, empty method stubs containing "// TODO: Implement storage engine logic", and compiling placeholder return values (e.g., return false;, return null;, return 0;, return [];, or pass).
            - testHarnessCode: A comprehensive executable verification harness or simulation demonstrating storage correctness with explicit assertions (e.g., verifying monotonic LSN, crash recovery redo/undo, compaction tombstone purging, or operations run results).

            Exact JSON Schema:
            {
              "problems": [
                {
                  "title": "Problem Title",
                  "difficulty": "EASY",
                  "category": "Indexing & Storage",
                  "description": "Full Markdown database storage specification...",
                  "invariants": [
                    "Order M: 3 <= M <= 128",
                    "All leaf pages reside at identical depth",
                    "Monotonic LSN guarantees zero data loss"
                  ],
                  "starterTemplates": {
                    "Java": "import java.util.*;\\n\\npublic class StorageEngine {\\n    // TODO: Declare storage structures\\n\\n    public StorageEngine(int capacity) {\\n        // TODO: Initialize storage state\\n    }\\n\\n    public boolean execute() {\\n        // TODO: Implement storage engine logic\\n        return false;\\n    }\\n}",
                    "Python3": "class StorageEngine:\\n    def __init__(self, capacity: int):\\n        # TODO: Initialize storage state\\n        pass\\n\\n    def execute(self) -> bool:\\n        # TODO: Implement storage engine logic\\n        return False",
                    "C++": "#include <vector>\\n#include <unordered_map>\\n\\nclass StorageEngine {\\n    // TODO: Declare storage structures\\npublic:\\n    StorageEngine(int capacity) {\\n        // TODO: Initialize storage state\\n    }\\n\\n    bool execute() {\\n        // TODO: Implement storage engine logic\\n        return false;\\n    }\\n};",
                    "TypeScript": "class StorageEngine {\\n    constructor(capacity: number) {\\n        // TODO: Initialize storage state\\n    }\\n\\n    execute(): boolean {\\n        // TODO: Implement storage engine logic\\n        return false;\\n    }\\n}",
                    "JavaScript": "class StorageEngine {\\n    constructor(capacity) {\\n        // TODO: Initialize storage state\\n    }\\n\\n    execute() {\\n        // TODO: Implement storage engine logic\\n        return false;\\n    }\\n}"
                  },
                  "testHarnessCode": "Operations: 10,000\\nInvariants: VERIFIED\\nStatus: PASSED"
                }
              ]
            }
            """.formatted(documentTitle, excerpt, total, diffReqs.toString(), total, total);
    }

    private String buildSysDesignAgyPrompt(String documentTitle, String excerpt, int easyCount, int mediumCount, int hardCount) {
        int total = easyCount + mediumCount + hardCount;
        StringBuilder diffReqs = new StringBuilder();
        if (easyCount > 0) diffReqs.append(String.format("- Exactly %d EASY problem(s) on Low-Level Design (LLD) (marked with \"difficulty\": \"EASY\") (e.g., in-memory rate limiter, sliding window, LRU buffer, circuit breaker)\n", easyCount));
        if (mediumCount > 0) diffReqs.append(String.format("- Exactly %d MEDIUM problem(s) on High-Level Architecture (HLD) & Distributed Coordination (marked with \"difficulty\": \"MEDIUM\") (e.g., distributed ID generator, pub/sub dispatcher, sharded counter, idempotency gateway)\n", mediumCount));
        if (hardCount > 0) diffReqs.append(String.format("- Exactly %d HARD problem(s) on Global Scale Architecture (marked with \"difficulty\": \"HARD\") (e.g., global multi-region CDN, event-driven ledger, real-time telemetry streaming)\n", hardCount));

        return """
            You are a Principal Distributed Systems & System Design Architect at Google/Netflix/Meta.
            Based on the following architecture whitepaper or systems literature:
            Title: %s
            Excerpt:
            %s

            CRITICAL COUNT AND DIFFICULTY REQUIREMENT:
            You MUST create an array of EXACTLY %d System Design High-Level Design (HLD) and Low-Level Design (LLD) problems in the "problems" array.
            The requested breakdown is:
            %s
            Total items in "problems" MUST BE EXACTLY %d. Do NOT stop early. Do NOT return fewer than %d problems!
            Under no circumstances should any requested difficulty tier be omitted.

            Requirements:
            - Track: SYS_DESIGN (System Design HLD & LLD).
            - Respond ONLY with valid, parseable JSON. Do not include conversational text.
            - Write comprehensive markdown descriptions detailing functional and non-functional requirements (QPS, SLA, availability).
            - DO NOT use raw LaTeX dollar signs ($ or $$). Instead, use clean formatting (`capacity`, `O(1)`, `O(log N)`, `< 1 ms`).
            - Each problem's "difficulty" MUST strictly match the requested tier ("EASY", "MEDIUM", or "HARD").
            - "testHarnessCode": MUST be a valid JSON string (escaped) containing:
              {
                "scale": "500,000 QPS @ < 5ms P99",
                "defaultDau": 20000000,
                "defaultReadsPerUser": 50,
                "defaultWritesPerUser": 5,
                "defaultPayloadKb": 1.0,
                "retentionYears": 3,
                "architectureNodes": [
                  {"name": "Edge LB", "role": "TLS termination & routing", "tech": "Envoy / Cloudflare", "icon": "Globe"},
                  {"name": "API Gateway", "role": "Auth & Rate Limiting", "tech": "Kong / Spring Gateway", "icon": "Server"},
                  {"name": "Cache Cluster", "role": "In-memory caching", "tech": "Redis Cluster", "icon": "Zap"},
                  {"name": "Primary Database", "role": "Durable partitioned storage", "tech": "PostgreSQL / ScyllaDB", "icon": "Database"}
                ],
                "keyTradeoffs": [
                  {"dimension": "Consistency vs Availability", "decision": "Eventual Consistency", "rationale": "High throughput tolerant to microsecond replication lag"}
                ],
                "interviewChecklist": [
                  "Define functional & non-functional requirements",
                  "Capacity math estimation",
                  "Failure recovery & cascade prevention"
                ]
              }
            - "starterTemplates": Well-structured, multi-line Low-Level Design (LLD) boilerplate for all 5 languages ("Java", "Python3", "C++", "TypeScript", and "JavaScript") defining the core component class, constructor, and key API method stubs with "// TODO:" guidance and compiling default return values. NEVER collapse a class or method onto a single line; always format with \n line breaks and 4-space indentation.
            
            Exact JSON Schema:
            {
              "problems": [
                {
                  "title": "System Design Challenge Title",
                  "difficulty": "EASY",
                  "category": "Distributed Systems",
                  "description": "Full Markdown architecture specification...",
                  "constraints": [
                    "Throughput: 100,000 QPS",
                    "P99 Latency: < 10ms",
                    "Availability: 99.99%%"
                  ],
                  "invariants": [
                    "Zero message loss on edge network partitions",
                    "Strict idempotency verification"
                  ],
                  "starterTemplates": {
                    "Java": "import java.util.*;\\n\\npublic class SystemComponent {\\n    // TODO: Declare component fields\\n\\n    public SystemComponent(int capacity) {\\n        // TODO: Initialize component state\\n    }\\n\\n    public boolean process(String requestId) {\\n        // TODO: Implement LLD component logic\\n        return false;\\n    }\\n}",
                    "Python3": "class SystemComponent:\\n    def __init__(self, capacity: int):\\n        # TODO: Initialize component state\\n        pass\\n\\n    def process(self, request_id: str) -> bool:\\n        # TODO: Implement LLD component logic\\n        return False",
                    "C++": "#include <string>\\n#include <unordered_map>\\n\\nclass SystemComponent {\\n    // TODO: Declare component fields\\npublic:\\n    SystemComponent(int capacity) {\\n        // TODO: Initialize component state\\n    }\\n\\n    bool process(const std::string& requestId) {\\n        // TODO: Implement LLD component logic\\n        return false;\\n    }\\n};",
                    "TypeScript": "class SystemComponent {\\n    constructor(capacity: number) {\\n        // TODO: Initialize component state\\n    }\\n\\n    process(requestId: string): boolean {\\n        // TODO: Implement LLD component logic\\n        return false;\\n    }\\n}",
                    "JavaScript": "class SystemComponent {\\n    constructor(capacity) {\\n        // TODO: Initialize component state\\n    }\\n\\n    process(requestId) {\\n        // TODO: Implement LLD component logic\\n        return false;\\n    }\\n}"
                  },
                  "testHarnessCode": "{\\"scale\\":\\"100K QPS\\",\\"defaultDau\\":10000000,\\"defaultReadsPerUser\\":20,\\"defaultWritesPerUser\\":2,\\"defaultPayloadKb\\":1.0,\\"retentionYears\\":3,\\"architectureNodes\\":[{\\"name\\":\\"API Gateway\\",\\"role\\":\\"Routing\\",\\"tech\\":\\"Envoy\\",\\"icon\\":\\"Server\\"}],\\"keyTradeoffs\\":[{\\"dimension\\":\\"Sync vs Async\\",\\"decision\\":\\"Async\\",\\"rationale\\":\\"Buffers burst\\"}],\\"interviewChecklist\\":[\\"Checklist 1\\"]}"
                }
              ]
            }
            """.formatted(documentTitle, excerpt, total, diffReqs.toString(), total, total);
    }

    private String buildAgyPrompt(String documentTitle, String excerpt, int easyCount, int mediumCount, int hardCount) {
        int total = easyCount + mediumCount + hardCount;
        StringBuilder diffReqs = new StringBuilder();
        if (easyCount > 0) diffReqs.append(String.format("- Exactly %d EASY problem(s) (marked with \"difficulty\": \"EASY\") (e.g., entity lookup, validation, neighbor counting, score calculation)\n", easyCount));
        if (mediumCount > 0) diffReqs.append(String.format("- Exactly %d MEDIUM problem(s) (marked with \"difficulty\": \"MEDIUM\") (e.g., multi-hop path traversal, pattern matching, cycle detection, optimization)\n", mediumCount));
        if (hardCount > 0) diffReqs.append(String.format("- Exactly %d HARD problem(s) (marked with \"difficulty\": \"HARD\") (e.g., dynamic programming, advanced graph algorithms, complex constraint optimization)\n", hardCount));

        return """
            You are an expert LeetCode problem creator. Based STRICTLY on the following academic/course document:
            Title: %s
            Excerpt:
            %s

            CRITICAL COUNT AND DIFFICULTY REQUIREMENT:
            You MUST create an array of EXACTLY %d algorithmic coding problems in the "problems" array.
            The requested breakdown is:
            %s
            Total items in "problems" MUST BE EXACTLY %d. Do NOT stop early. Do NOT return fewer than %d problems!
            Under no circumstances should any requested difficulty tier be omitted.

            Requirements:
            - Track: ALGORITHMIC FOUNDATIONS. Focus strictly on algorithmic problem solving (data structures, graph/tree traversals, dynamic programming, arrays/strings, hashing, search/sort). DO NOT create systems/concurrency/multi-threaded problems.
            - Respond ONLY with valid, parseable JSON. Do not include introductory or concluding conversational text.
            - Write problem descriptions in clear, intuitive LeetCode style explaining the goal of the algorithm before any formulas.
            - DO NOT use raw LaTeX dollar signs ($ or $$). Instead, use clean code formatting (`d^k`, `log2(n)`, `*`, `-`) so it renders cleanly.
            - Each problem's "difficulty" MUST strictly match the requested tier ("EASY", "MEDIUM", or "HARD").
            - Provide Example 1 (and optionally Example 2) with Input, Output, and clear step-by-step Explanation.
            - starterTemplates: MUST provide LeetCode-grade, multi-line starter templates for ALL 5 languages ("Java", "Python3", "C++", "TypeScript", "JavaScript") using the SAME descriptive, problem-specific camelCase <methodName> (e.g., minMaxPairBalance, computeOptimalCut, twoSum — NEVER generic "solve") and matching parameter names across languages.
              STRICT FORMATTING & COMPILATION RULES:
              1. NEVER output single-line templates (never "class Solution { public int f() { return 0; } }"). Every template MUST use explicit \n line breaks and consistent 4-space indentation matching standard IDE formatting.
              2. Include "// Write your solution here" (or "# Write your solution here" in Python3) and JSDoc @param/@return annotations for JavaScript.
              3. Every template MUST include a valid compiling default return statement (e.g., return 0;, return 0L;, return false;, return new ArrayList<>();, return {};, return "";, or return 0 / pass in Python) so starter code compiles out-of-the-box.
              4. Language structure:
                 * "Java": class Solution with 4-space indented public <ReturnType> <methodName>(<Params>)
                 * "Python3": class Solution with 4-space indented def <methodName>(self, <params>) -> <ReturnType>
                 * "C++": #include headers, blank line, using namespace std;, blank line, class Solution with public: at column 0 and 4-space indented method
                 * "TypeScript": function <methodName>(<params>): <ReturnType> with 4-space indented body
                 * "JavaScript": JSDoc comment followed by var <methodName> = function(<params>) with 4-space indented body
            - testCases: MUST contain 3 to 4 concrete, valid test cases formatted as:
              * "input": string like "param1 = val1, param2 = val2"
              * "expectedOutput": exact expected result string like "2", "true", or "[\"a\",\"b\"]"
              * "isSample": boolean (true for first 2, false for rest)
              * "explanation": explanation string

            Exact JSON Schema:
            {
              "problems": [
                {
                  "title": "Problem Title",
                  "difficulty": "EASY",
                  "description": "Full Markdown description...",
                  "constraints": ["1 <= n <= 10^4"],
                  "tags": ["Topic1", "Topic2"],
                  "starterTemplates": {
                    "Java": "class Solution {\\n    public int minMaxBalance(int[] nums, int target) {\\n        // Write your solution here\\n        return 0;\\n    }\\n}",
                    "Python3": "class Solution:\\n    def minMaxBalance(self, nums: List[int], target: int) -> int:\\n        # Write your solution here\\n        return 0",
                    "C++": "#include <vector>\\n\\nusing namespace std;\\n\\nclass Solution {\\npublic:\\n    int minMaxBalance(vector<int>& nums, int target) {\\n        // Write your solution here\\n        return 0;\\n    }\\n};",
                    "TypeScript": "function minMaxBalance(nums: number[], target: number): number {\\n    // Write your solution here\\n    return 0;\\n};",
                    "JavaScript": "/**\\n * @param {number[]} nums\\n * @param {number} target\\n * @return {number}\\n */\\nvar minMaxBalance = function(nums, target) {\\n    // Write your solution here\\n    return 0;\\n};"
                  },
                  "testCases": [
                    {
                      "input": "arg1 = [1, 2], arg2 = 3",
                      "expectedOutput": "2",
                      "isSample": true,
                      "explanation": "..."
                    }
                  ]
                }
              ]
            }
            """.formatted(documentTitle, excerpt, total, diffReqs.toString(), total, total);
    }

    private String buildSdkAgyPrompt(String documentTitle, String excerpt, int easyCount, int mediumCount, int hardCount) {
        int total = easyCount + mediumCount + hardCount;
        StringBuilder diffReqs = new StringBuilder();
        if (easyCount > 0) diffReqs.append(String.format("- Exactly %d EASY TypeScript SDK challenge(s) (\"difficulty\": \"EASY\") (e.g., URL/query builder, transport fetch wrapper, Bearer auth header injection, endpoint resource method)\n", easyCount));
        if (mediumCount > 0) diffReqs.append(String.format("- Exactly %d MEDIUM TypeScript SDK challenge(s) (\"difficulty\": \"MEDIUM\") (e.g., structured ApiError class, retry/backoff for 429/5xx with Idempotency-Key, multipart FormData upload wrapper)\n", mediumCount));
        if (hardCount > 0) diffReqs.append(String.format("- Exactly %d HARD TypeScript SDK challenge(s) (\"difficulty\": \"HARD\") (e.g., typed multi-resource SDK client facade, cursor pagination stream, in-flight GET deduplication, webhook signature verification)\n", hardCount));

        return """
            You are a Principal SDK Architect & Developer Experience Engineer (like Stripe/OpenAI TypeScript SDK authors).
            Based STRICTLY on the following uploaded API specification, architecture paper, or SDK guide:
            Title: %s
            Excerpt:
            %s

            CRITICAL COUNT AND DIFFICULTY REQUIREMENT:
            You MUST create an array of EXACTLY %d TypeScript SDK Engineering challenges in the "problems" array.
            The requested breakdown is:
            %s
            Total items in "problems" MUST BE EXACTLY %d. Do NOT stop early or return fewer than %d problems.

            Requirements:
            - Track: SDK ENGINEERING. Focus strictly on designing ergonomic, resilient, type-safe client SDKs wrapping the endpoints, auth schemes, errors, and payloads described in the source document.
            - Respond ONLY with valid, parseable JSON. No prose outside JSON.
            - Set "category" concisely (e.g. "Transport Layer", "Authentication", "Resilience & Errors", "Resource Modules", "Pagination & Streaming").
            - starterTemplates MUST provide clean multi-line 4-space indented starter code for BOTH "TypeScript" (primary, using `export interface` and `export class <DomainClient>` with `constructor(config)` and `// TODO:` stubs + compiling default returns) and "JavaScript" (`export class <DomainClient>`). Do NOT include dummy `class Solution { solve() }` code!
            - testCases MUST contain 3 runnable JSON contract test cases compatible with our mock-fetch SdkEngineeringJudge:
              * "input": JSON string like `{"method":"listItems","args":[{"limit":10}],"token":"tok_demo","mockResponse":{"status":200,"body":{"items":["a"]}},"expect":{"method":"GET","urlContains":"/items","query":{"limit":"10"},"header":{"Authorization":"Bearer tok_demo"},"result":{"items":["a"]}}}`
              * For error/retry scenarios, use `mockResponses` array (e.g. `[{"status":503},{"status":200,"body":{"ok":true}}]`) and `expect` fields like `"throws":true`, `"errorStatus":404`, `"callCount":1`, `"minCalls":2`, or `"noHeader":"Authorization"`.
              * "expectedOutput": human-readable summary string matching expected value or error (e.g. `{"items":["a"]}` or `ApiError(404)`).

            Exact JSON Schema:
            {
              "problems": [
                {
                  "title": "Domain API SDK Challenge Title",
                  "difficulty": "EASY",
                  "category": "Resource Modules",
                  "description": "Full Markdown SDK specification referencing endpoints from the uploaded spec...",
                  "constraints": [
                    "Use standard Web fetch with zero third-party runtime dependencies",
                    "URL-encode path parameters and omit null/undefined query values"
                  ],
                  "invariants": [
                    "Attach Authorization: Bearer <token> when token provider returns a token",
                    "Throw status-annotated ApiError on non-2xx responses"
                  ],
                  "starterTemplates": {
                    "TypeScript": "export interface ClientConfig {\\n    baseUrl: string;\\n    getToken?: () => string | null;\\n}\\n\\nexport class DomainApiClient {\\n    private readonly baseUrl: string;\\n\\n    constructor(config: ClientConfig) {\\n        this.baseUrl = config.baseUrl.replace(/\\\\/+$/, '');\\n    }\\n\\n    async request<T>(path: string): Promise<T> {\\n        // TODO: Implement fetch transport, auth header injection, and error mapping\\n        void path;\\n        return undefined as T;\\n    }\\n}",
                    "JavaScript": "export class DomainApiClient {\\n    constructor(config) {\\n        this.baseUrl = config.baseUrl.replace(/\\\\/+$/, '');\\n    }\\n\\n    async request(path) {\\n        // TODO: Implement fetch transport, auth header injection, and error mapping\\n        return undefined;\\n    }\\n}"
                  },
                  "testCases": [
                    {
                      "input": "{\\"method\\":\\"request\\",\\"args\\":[\\"/v1/resources\\"],\\"token\\":\\"tok_demo\\",\\"mockResponse\\":{\\"status\\":200,\\"body\\":{\\"ok\\":true}},\\"expect\\":{\\"method\\":\\"GET\\",\\"urlContains\\":\\"/v1/resources\\",\\"header\\":{\\"Authorization\\":\\"Bearer tok_demo\\"},\\"result\\":{\\"ok\\":true}}}",
                      "expectedOutput": "{\\"ok\\":true}",
                      "isSample": true,
                      "explanation": "Verifies path normalization, Bearer header injection, and JSON parsing."
                    },
                    {
                      "input": "{\\"method\\":\\"request\\",\\"args\\":[\\"/v1/resources/missing\\"],\\"mockResponse\\":{\\"status\\":404,\\"body\\":{\\"message\\":\\"Not found\\"}},\\"expect\\":{\\"throws\\":true,\\"errorStatus\\":404}}",
                      "expectedOutput": "ApiError(404)",
                      "isSample": true,
                      "explanation": "Verifies 404 responses raise a status-annotated error."
                    }
                  ]
                }
              ]
            }
            """.formatted(documentTitle, excerpt, total, diffReqs.toString(), total, total);
    }

    private String extractJsonBlock(String raw) {
        if (raw == null) return "";
        int firstBrace = raw.indexOf('{');
        int lastBrace = raw.lastIndexOf('}');
        if (firstBrace != -1 && lastBrace != -1 && lastBrace > firstBrace) {
            return raw.substring(firstBrace, lastBrace + 1);
        }
        return raw.trim();
    }

    List<Problem> parseAndPersistGeneratedProblems(String jsonStr, String courseId, String documentId, String documentTitle, String content, TrackType trackType, int easyCount, int mediumCount, int hardCount) throws Exception {
        JsonNode root = objectMapper.readTree(jsonStr);
        JsonNode problemsNode = root.get("problems");
        if (problemsNode == null || !problemsNode.isArray() || problemsNode.isEmpty()) {
            throw new RuntimeException("Missing 'problems' array in JSON response");
        }

        int totalExpected = easyCount + mediumCount + hardCount;
        int neededEasy = easyCount;
        int neededMedium = mediumCount;
        int neededHard = hardCount;

        List<Problem> result = new ArrayList<>();
        for (int i = 0; i < problemsNode.size() && result.size() < totalExpected; i++) {
            JsonNode pNode = problemsNode.get(i);
            Problem p = new Problem();

            LabTrackPlugin activePlugin = trackPlugins.get(trackType);
            String defaultPrefix = activePlugin != null ? activePlugin.defaultTitlePrefix()
                    : (trackType == TrackType.SYSTEMS ? "Systems Lab "
                    : trackType == TrackType.DATABASE ? "Storage Engine Lab "
                    : trackType == TrackType.SYS_DESIGN ? "System Design Lab "
                    : "AI Problem ");
            String rawTitle = pNode.hasNonNull("title") ? pNode.get("title").asText() : defaultPrefix + (i + 1);
            p.setTitle(cleanLatexMath(rawTitle));
            String slug = p.getTitle().toLowerCase().replaceAll("[^a-z0-9]+", "-") + "-" + (System.currentTimeMillis() % 10000);
            p.setSlug(slug);

            String diffStr = pNode.hasNonNull("difficulty") ? pNode.get("difficulty").asText().trim().toUpperCase() : "";
            Difficulty diff;
            if ("EASY".equals(diffStr) && neededEasy > 0) {
                diff = Difficulty.EASY;
                neededEasy--;
            } else if ("HARD".equals(diffStr) && neededHard > 0) {
                diff = Difficulty.HARD;
                neededHard--;
            } else if ("MEDIUM".equals(diffStr) && neededMedium > 0) {
                diff = Difficulty.MEDIUM;
                neededMedium--;
            } else {
                if (neededMedium > 0) {
                    diff = Difficulty.MEDIUM;
                    neededMedium--;
                } else if (neededEasy > 0) {
                    diff = Difficulty.EASY;
                    neededEasy--;
                } else if (neededHard > 0) {
                    diff = Difficulty.HARD;
                    neededHard--;
                } else {
                    diff = "EASY".equals(diffStr) ? Difficulty.EASY : "HARD".equals(diffStr) ? Difficulty.HARD : Difficulty.MEDIUM;
                }
            }
            p.setDifficulty(diff);

            String rawDesc = pNode.hasNonNull("description") ? pNode.get("description").asText() : "Auto-generated from: " + documentTitle;
            p.setDescription(cleanLatexMath(rawDesc));
            p.setCourseId(courseId);
            p.setDocumentId(documentId);
            p.setTrack(trackType);

            if (pNode.hasNonNull("category")) {
                p.setCategory(pNode.get("category").asText());
            } else if (activePlugin != null) {
                p.setCategory(activePlugin.defaultCategory());
            } else if (trackType == TrackType.SYSTEMS) {
                p.setCategory("Concurrency");
            } else if (trackType == TrackType.DATABASE) {
                p.setCategory("Indexing & Storage");
            } else if (trackType == TrackType.SYS_DESIGN) {
                p.setCategory("Distributed Systems");
            }

            List<String> invariants = new ArrayList<>();
            if (pNode.has("invariants") && pNode.get("invariants").isArray()) {
                pNode.get("invariants").forEach(inv -> invariants.add(cleanLatexMath(inv.asText())));
            }
            if (invariants.isEmpty()) {
                if (activePlugin != null && !activePlugin.defaultInvariants().isEmpty()) {
                    invariants.addAll(activePlugin.defaultInvariants());
                } else if (trackType == TrackType.SYSTEMS) {
                    invariants.add("Capacity: 1 <= capacity <= 1000");
                    invariants.add("Thread safety: Up to 32 concurrent worker threads");
                    invariants.add("Zero deadlock guarantee under high contention");
                    invariants.add("Strict race-condition free execution");
                } else if (trackType == TrackType.DATABASE) {
                    invariants.add("Log Sequence Number (LSN) strictly monotonically increasing");
                    invariants.add("Storage efficiency: Optimal page/node utilization and layout");
                    invariants.add("Zero dirty frames unwritten before commit");
                    invariants.add("Crash recovery guarantees zero corruption on replay");
                } else if (trackType == TrackType.SYS_DESIGN) {
                    invariants.add("Clarify functional & non-functional requirements (SLAs, throughput, latency)");
                    invariants.add("Estimate capacity: QPS, storage growth, ingress/egress bandwidth");
                    invariants.add("Define high-level API schema and data contracts");
                    invariants.add("Design database schema, partitioning key, and indexing strategy");
                } else if (trackType == TrackType.SDK) {
                    invariants.add("Single shared transport core with strict baseUrl and URL encoding");
                    invariants.add("Propagate Bearer/API-key authorization cleanly without leaking on public routes");
                    invariants.add("Map non-2xx responses into structured status-tagged errors");
                }
            }
            p.setInvariants(invariants);

            if (pNode.hasNonNull("testHarnessCode")) {
                String rawHarness = pNode.get("testHarnessCode").asText();
                p.setTestHarnessCode(activePlugin != null
                        ? activePlugin.sanitizeTestHarness(rawHarness, p.getTitle())
                        : rawHarness);
            } else if (pNode.hasNonNull("sampleOutput")) {
                p.setTestHarnessCode(pNode.get("sampleOutput").asText());
            } else if (trackType == TrackType.SYSTEMS) {
                p.setTestHarnessCode("Threads: 16 concurrent workers\nDeadlocks: 0\nRace Conditions: 0\nResult: THREAD_SAFE (PASSED)");
            } else if (trackType == TrackType.DATABASE) {
                p.setTestHarnessCode("Operations: 10,000 writes, 50,000 range scans\nCrash Recovery: VERIFIED (0 corruption)\nStorage Invariants: ALL CHECKS PASSED");
            }

            List<String> constraints = new ArrayList<>();
            if (pNode.has("constraints") && pNode.get("constraints").isArray()) {
                pNode.get("constraints").forEach(c -> constraints.add(cleanLatexMath(c.asText())));
            }
            if (constraints.isEmpty()) {
                if (activePlugin != null) {
                    constraints.addAll(activePlugin.defaultConstraints());
                } else {
                    constraints.add(trackType == TrackType.SYSTEMS ? "Thread pool: 1 <= threads <= 32" :
                                    trackType == TrackType.DATABASE ? "Page size: 4096 bytes, Key range: 1 <= key <= 10^7" :
                                    trackType == TrackType.SDK ? "Zero third-party HTTP dependencies; Web fetch & FormData APIs" :
                                    "1 <= input length <= 10^4");
                }
            }
            p.setConstraints(constraints);

            List<String> tags = new ArrayList<>();
            if (pNode.has("tags") && pNode.get("tags").isArray()) {
                pNode.get("tags").forEach(t -> tags.add(t.asText()));
            }
            if (tags.isEmpty()) {
                if (activePlugin != null) {
                    tags.addAll(activePlugin.defaultTags());
                } else if (trackType == TrackType.SYSTEMS) {
                    tags.add("Operating Systems");
                    tags.add("Concurrency");
                } else if (trackType == TrackType.DATABASE) {
                    tags.add("Database Internals");
                    tags.add("Storage Engines");
                } else if (trackType == TrackType.SDK) {
                    tags.add("SDK Engineering");
                    tags.add("TypeScript");
                }
            }
            p.setTags(tags);

            Map<String, String> templates = new LinkedHashMap<>();
            if (pNode.has("starterTemplates") && pNode.get("starterTemplates").isObject()) {
                JsonNode tNode = pNode.get("starterTemplates");
                tNode.fieldNames().forEachRemaining(lang -> {
                    String code = tNode.get(lang).asText("");
                    if (!code.isBlank()) {
                        templates.put(lang, code);
                    }
                });
            }
            if (templates.isEmpty()) {
                populateTrackFallbackTemplates(templates, trackType, sanitizeClassName(p.getTitle()));
            }
            CodeTemplateFormatter.normalizeMap(templates);
            if (trackType == TrackType.SDK || (activePlugin != null && !activePlugin.allowAllStarterLanguages())) {
                String cpp = templates.get("C++");
                if (cpp != null && isGenericDummy(cpp)) {
                    templates.remove("C++");
                }
            } else {
                ensureAllStarterTemplates(templates);
            }
            CodeTemplateFormatter.normalizeTemplates(templates, trackType, p.getTitle());
            p.setStarterTemplates(templates);

            Problem saved = problemService.createProblem(p);

            // Add test cases
            boolean hasTestCases = false;
            if (pNode.has("testCases") && pNode.get("testCases").isArray()) {
                int tcIdx = 1;
                for (JsonNode tcNode : pNode.get("testCases")) {
                    String input = tcNode.hasNonNull("input") ? tcNode.get("input").asText() : "";
                    String expected = tcNode.hasNonNull("expectedOutput") ? tcNode.get("expectedOutput").asText() : "";
                    boolean isSample = tcNode.has("isSample") && tcNode.get("isSample").asBoolean();
                    String explanation = tcNode.hasNonNull("explanation") ? tcNode.get("explanation").asText() : "";

                    if (!input.isBlank() && !expected.isBlank()) {
                        TestCase tc = new TestCase(
                                "tc_" + saved.getId() + "_" + tcIdx,
                                saved.getId(),
                                input,
                                expected,
                                isSample,
                                explanation
                        );
                        testCaseService.addTestCase(saved.getId(), tc);
                        tcIdx++;
                        hasTestCases = true;
                    }
                }
            }
            if (!hasTestCases) {
                if (trackType == TrackType.SYSTEMS) {
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_1", saved.getId(),
                            "threads = 16, contention = NORMAL", "Result: THREAD_SAFE (PASSED)", true,
                            "Stress test with 16 concurrent producer and consumer worker threads."
                    ));
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_2", saved.getId(),
                            "threads = 32, contention = HIGH", "Result: THREAD_SAFE (PASSED)", true,
                            "High contention stress test under maximum thread pool capacity."
                    ));
                } else if (trackType == TrackType.DATABASE) {
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_1", saved.getId(),
                            "ops = [INSERT, SEARCH, FLUSH], transactions = 16", "Result: ACID_VERIFIED (PASSED)", true,
                            "Concurrent transactions and storage engine invariant verification."
                    ));
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_2", saved.getId(),
                            "ops = [CRASH_INJECTION, RECOVERY_REPLAY], checkpointLsn = 30", "Result: RECOVERY_SUCCESS (PASSED)", true,
                            "Crash recovery durability verification across checkpoints."
                    ));
                } else if (trackType == TrackType.SYS_DESIGN) {
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_1", saved.getId(),
                            "throughput = 100K QPS, clients = 64, window = 1000ms", "Result: SLA_VERIFIED (0 dropped, P99 < 5ms)", true,
                            "High-throughput sliding window and rate invariants verification under standard scale."
                    ));
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_2", saved.getId(),
                            "scale = 500K QPS, clients = 512, partition_event = HIGH_CONTENTION", "Result: ARCHITECTURE_VERIFIED (Zero cascade failure, SLA preserved)", true,
                            "Fault tolerance, burst contention, and backpressure invariant verification."
                    ));
                } else if (activePlugin != null) {
                    for (TestCase pluginCase : activePlugin.createDefaultTestCases(saved)) {
                        testCaseService.addTestCase(saved.getId(), pluginCase);
                    }
                } else if (trackType == TrackType.SDK) {
                    for (TestCase sdkCase : SdkEngineeringJudge.createDefaultSdkSuite(saved)) {
                        testCaseService.addTestCase(saved.getId(), sdkCase);
                    }
                } else {
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_1", saved.getId(),
                            "input = [1, 2, 3]", "6", true,
                            "Sample input scenario"
                    ));
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_2", saved.getId(),
                            "input = [4, 5, 6]", "15", true,
                            "Edge input scenario"
                    ));
                }
            }

            result.add(saved);
        }

        // BACKFILL SAFETY GUARD:
        // If LLM returned fewer problems than totalExpected or missed requested difficulties, backfill the remainder
        if (result.size() < totalExpected && (neededEasy > 0 || neededMedium > 0 || neededHard > 0)) {
            log.warn("LLM returned {} problems, but expected {} (needed {} Easy, {} Medium, {} Hard). Backfilling remaining problems...",
                    result.size(), totalExpected, neededEasy, neededMedium, neededHard);
            List<Problem> backfilled = generateFallbackForTrack(trackType, courseId, documentId, documentTitle, content, neededEasy, neededMedium, neededHard);
            if (backfilled != null) {
                result.addAll(backfilled);
            }
        }

        return result;
    }

    private List<Problem> generateFallbackProblems(String courseId, String documentId, String documentTitle, String content, int easyCount, int mediumCount, int hardCount) {
        String textLower = (documentTitle + " " + (content != null ? content : "")).toLowerCase();
        List<Problem> createdProblems = new ArrayList<>();

        java.util.function.Supplier<Problem> easySupplier;
        java.util.function.Supplier<Problem> mediumSupplier;
        java.util.function.Supplier<Problem> hardSupplier;

        if (containsAny(textLower, "knowledge graph", "labeled property graph", "cypher", "tripartite", "rdf", "sparql", "graphrag", "neuro-symbolic", "triples", "entity resolution")) {
            easySupplier = () -> createKgEasyProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createKgMediumProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createKgHardProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "neural", "deep learning", "gradient", "loss", "backprop", "weight", "activation", "layer", "cnn", "epoch")) {
            easySupplier = () -> createDlEasyProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createDlMediumProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createDlHardProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "tree", "bst", "binary search tree", "leaf", "root", "ancestor", "traversal")) {
            easySupplier = () -> createTreeEasyProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createTreeMediumProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createTreeHardProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "graph", "bfs", "dfs", "dijkstra", "shortest path", "topological", "cycle")) {
            easySupplier = () -> createGraphEasyProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createGraphMediumProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createGraphHardProblem(courseId, documentId, documentTitle);
        } else {
            easySupplier = () -> createAlgoEasyProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createAlgoMediumProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createAlgoHardProblem(courseId, documentId, documentTitle);
        }

        for (int i = 0; i < easyCount; i++) {
            createdProblems.add(easySupplier.get());
        }
        for (int i = 0; i < mediumCount; i++) {
            createdProblems.add(mediumSupplier.get());
        }
        for (int i = 0; i < hardCount; i++) {
            createdProblems.add(hardSupplier.get());
        }

        return createdProblems;
    }

    private List<Problem> generateSystemsFallbackProblems(String courseId, String documentId, String documentTitle, String content, int easyCount, int mediumCount, int hardCount) {
        String textLower = (documentTitle + " " + (content != null ? content : "")).toLowerCase();
        List<Problem> createdProblems = new ArrayList<>();

        java.util.function.Supplier<Problem> easySupplier;
        java.util.function.Supplier<Problem> mediumSupplier;
        java.util.function.Supplier<Problem> hardSupplier;

        if (containsAny(textLower, "memory", "virtual memory", "page", "paging", "tlb", "cache frame", "swap")) {
            easySupplier = () -> createSystemsTokenBucketProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createSystemsPageCacheProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createSystemsWorkStealingProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "lock-free", "atomic", "cas", "compare and swap", "treiber", "aba")) {
            easySupplier = () -> createSystemsCounterProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createSystemsRwLockProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createSystemsLockFreeStackProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "philosopher", "deadlock", "resource hierarchy", "circular wait", "dijkstra")) {
            easySupplier = () -> createSystemsCounterProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createSystemsQueueProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createSystemsPhilosophersProblem(courseId, documentId, documentTitle);
        } else {
            // General concurrency / systems
            easySupplier = () -> createSystemsCounterProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createSystemsQueueProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createSystemsPhilosophersProblem(courseId, documentId, documentTitle);
        }

        for (int i = 0; i < easyCount; i++) {
            createdProblems.add(easySupplier.get());
        }
        for (int i = 0; i < mediumCount; i++) {
            createdProblems.add(mediumSupplier.get());
        }
        for (int i = 0; i < hardCount; i++) {
            createdProblems.add(hardSupplier.get());
        }

        return createdProblems;
    }

    private List<Problem> generateDatabaseFallbackProblems(String courseId, String documentId, String documentTitle, String content, int easyCount, int mediumCount, int hardCount) {
        String textLower = (documentTitle + " " + (content != null ? content : "")).toLowerCase();
        List<Problem> createdProblems = new ArrayList<>();

        java.util.function.Supplier<Problem> easySupplier;
        java.util.function.Supplier<Problem> mediumSupplier;
        java.util.function.Supplier<Problem> hardSupplier;

        if (containsAny(textLower, "wal", "recovery", "aries", "log", "redo", "undo", "crash", "checkpoint", "lsn")) {
            easySupplier = () -> createDatabaseBufferPoolProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createDatabaseWalProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createDatabaseBPlusTreeProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "lsm", "sstable", "memtable", "compaction", "bloom", "leveldb", "rocksdb")) {
            easySupplier = () -> createDatabaseQueryCostOptimizerProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createDatabaseWalProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createDatabaseLsmMemTableProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "transaction", "acid", "isolation", "2pl", "locking", "concurrency control", "serializable", "mvcc")) {
            easySupplier = () -> createDatabaseBufferPoolProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createDatabaseTwoPhaseLockingProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createDatabaseBPlusTreeProblem(courseId, documentId, documentTitle);
        } else {
            // General database & storage engines
            easySupplier = () -> createDatabaseBufferPoolProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createDatabaseWalProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createDatabaseBPlusTreeProblem(courseId, documentId, documentTitle);
        }

        for (int i = 0; i < easyCount; i++) {
            createdProblems.add(easySupplier.get());
        }
        for (int i = 0; i < mediumCount; i++) {
            createdProblems.add(mediumSupplier.get());
        }
        for (int i = 0; i < hardCount; i++) {
            createdProblems.add(hardSupplier.get());
        }

        return createdProblems;
    }

    private List<Problem> generateSysDesignFallbackProblems(String courseId, String documentId, String documentTitle, String content, int easyCount, int mediumCount, int hardCount) {
        String textLower = (documentTitle + " " + (content != null ? content : "")).toLowerCase();
        List<Problem> createdProblems = new ArrayList<>();

        java.util.function.Supplier<Problem> easySupplier = () -> createSysDesignRateLimiterProblem(courseId, documentId, documentTitle);
        java.util.function.Supplier<Problem> mediumSupplier = () -> createSysDesignUrlShortenerProblem(courseId, documentId, documentTitle);
        java.util.function.Supplier<Problem> hardSupplier = () -> createSysDesignPaymentWebhookProblem(courseId, documentId, documentTitle);

        if (containsAny(textLower, "payment", "webhook", "transaction", "ledger", "idempotent", "kafka", "outbox")) {
            easySupplier = () -> createSysDesignRateLimiterProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createSysDesignUrlShortenerProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createSysDesignPaymentWebhookProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "video", "streaming", "cdn", "hls", "transcoding", "media", "netflix")) {
            easySupplier = () -> createSysDesignRateLimiterProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createSysDesignNotificationDispatcherProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createSysDesignVideoStreamingProblem(courseId, documentId, documentTitle);
        } else if (containsAny(textLower, "chat", "websocket", "notification", "realtime", "messaging", "push", "pubsub")) {
            easySupplier = () -> createSysDesignRateLimiterProblem(courseId, documentId, documentTitle);
            mediumSupplier = () -> createSysDesignNotificationDispatcherProblem(courseId, documentId, documentTitle);
            hardSupplier = () -> createSysDesignPaymentWebhookProblem(courseId, documentId, documentTitle);
        }

        for (int i = 0; i < easyCount; i++) {
            createdProblems.add(easySupplier.get());
        }
        for (int i = 0; i < mediumCount; i++) {
            createdProblems.add(mediumSupplier.get());
        }
        for (int i = 0; i < hardCount; i++) {
            createdProblems.add(hardSupplier.get());
        }

        return createdProblems;
    }

    List<Problem> generateSdkFallbackProblems(String courseId, String documentId, String documentTitle, String content,
                                            int easyCount, int mediumCount, int hardCount) {
        String endpointHint = extractFirstEndpointHint(content);
        String clientCls = sanitizeClassName(documentTitle);
        if (!clientCls.endsWith("Client")) clientCls = clientCls + "Client";

        List<Problem> out = new ArrayList<>();
        for (int i = 0; i < easyCount; i++) {
            out.add(createSdkFallbackLab(courseId, documentId, documentTitle, Difficulty.EASY, "Transport & Auth",
                    clientCls + " — Auth Transport Wrapper (" + endpointHint + ")", clientCls, endpointHint, false));
        }
        for (int i = 0; i < mediumCount; i++) {
            out.add(createSdkFallbackLab(courseId, documentId, documentTitle, Difficulty.MEDIUM, "Resilience & Errors",
                    clientCls + " — Resilient Retry & Error Mapping (" + endpointHint + ")", clientCls, endpointHint, true));
        }
        for (int i = 0; i < hardCount; i++) {
            out.add(createSdkFallbackLab(courseId, documentId, documentTitle, Difficulty.HARD, "Pagination & SDK Design",
                    clientCls + " — Typed Paginated SDK Client (" + endpointHint + ")", clientCls, endpointHint, true));
        }
        return out;
    }

    private String extractFirstEndpointHint(String content) {
        if (content == null || content.isBlank()) return "/v1/resources";
        Matcher m = Pattern.compile("(?<![\\w.-])(/(?:api|v[0-9]+)(?:/[a-zA-Z0-9_{}.-]+)+)").matcher(content);
        if (m.find()) {
            return m.group(1);
        }
        return "/v1/resources";
    }

    private Problem createSdkFallbackLab(String courseId, String documentId, String docTitle,
                                         Difficulty diff, String category, String title,
                                         String clientCls, String endpointPath, boolean includeRetry) {
        Problem p = new Problem();
        p.setTitle(title);
        p.setSlug(title.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "")
                + "-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(diff);
        p.setTrack(TrackType.SDK);
        p.setCategory(category);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(String.format("""
                Based on **%s**, implement `%s.request(path, options)` targeting endpoint `%s`.

                ### Requirements
                - Join `baseUrl` and `path` safely without duplicate slashes.
                - Attach `Authorization: Bearer <token>` when `getToken?.()` returns a token.
                - %s
                - Map non-2xx responses to an `Error` carrying `.status = res.status`.
                """, docTitle, clientCls, endpointPath,
                includeRetry ? "Retry transient 429/5xx responses up to maxRetries while failing fast on 400/404." : "Parse and return the JSON payload cleanly."));
        p.setConstraints(List.of("Use standard Web fetch API", "Propagate status codes cleanly on errors"));
        p.setInvariants(List.of("Endpoint wrapped: " + endpointPath, "Bearer token injection preserved"));
        p.setTags(List.of("SDK Engineering", "TypeScript", category));

        Map<String, String> tpls = new LinkedHashMap<>();
        tpls.put("TypeScript", CodeTemplateFormatter.formatTemplate("""
                export interface SdkConfig {
                    baseUrl: string;
                    getToken?: () => string | null;
                }

                export class %s {
                    private readonly baseUrl: string;
                    private readonly getToken?: () => string | null;

                    constructor(config: SdkConfig) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                        this.getToken = config.getToken;
                    }

                    async request<T>(path: string, options: { maxRetries?: number } = {}): Promise<T> {
                        // TODO: Implement fetch transport, Bearer auth header, error status, and retries
                        void path;
                        void options;
                        return undefined as T;
                    }
                }
                """.formatted(clientCls), "TypeScript"));
        tpls.put("JavaScript", CodeTemplateFormatter.formatTemplate("""
                export class %s {
                    constructor(config) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                        this.getToken = config.getToken;
                    }

                    async request(path, options = {}) {
                        // TODO: Implement fetch transport, Bearer auth header, error status, and retries
                        return undefined;
                    }
                }
                """.formatted(clientCls), "JavaScript"));
        p.setStarterTemplates(tpls);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "{\"method\":\"request\",\"args\":[\"" + endpointPath + "\"],\"token\":\"tok_doc\",\"mockResponse\":{\"status\":200,\"body\":{\"endpoint\":\"" + endpointPath + "\",\"ok\":true}},\"expect\":{\"method\":\"GET\",\"urlContains\":\"" + endpointPath + "\",\"header\":{\"Authorization\":\"Bearer tok_doc\"},\"result\":{\"endpoint\":\"" + endpointPath + "\",\"ok\":true}}}",
                "{\"endpoint\":\"" + endpointPath + "\",\"ok\":true}", true,
                "Calls " + endpointPath + " with Bearer auth and parses JSON"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "{\"method\":\"request\",\"args\":[\"" + endpointPath + "\"],\"mockResponse\":{\"status\":404,\"body\":{\"message\":\"Not found\"}},\"expect\":{\"throws\":true,\"errorStatus\":404,\"callCount\":1}}",
                "Error(404)", true,
                "Surfaces 404 error immediately without extra retries"
        ));
        if (includeRetry) {
            testCaseService.addTestCase(saved.getId(), new TestCase(
                    "tc_" + saved.getId() + "_3", saved.getId(),
                    "{\"method\":\"request\",\"args\":[\"" + endpointPath + "\",{\"maxRetries\":2}],\"mockResponses\":[{\"status\":503},{\"status\":200,\"body\":{\"recovered\":true}}],\"expect\":{\"minCalls\":2,\"result\":{\"recovered\":true}}}",
                    "{\"recovered\":true}", false,
                    "Retries transient 503 failure and succeeds"
            ));
        }
        return saved;
    }

    private Problem createSysDesignRateLimiterProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Distributed Rate Limiter (Token Bucket / Redis Cluster)");
        p.setSlug("distributed-rate-limiter-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.EASY);
        p.setTrack(TrackType.SYS_DESIGN);
        p.setCategory("Distributed Systems");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("""
            Design a global, fault-tolerant rate limiting service to protect downstream microservices from denial-of-service, abuse, and burst traffic.

            ### Core Requirements:
            - Support per-user, per-IP, and per-API-key rate limits (e.g. 100 requests / second).
            - Ultra-low latency overhead: Rate evaluation must finish in < 3ms.
            - High availability: If the rate limiter encounters an error, fail-open to avoid service downtime.
            - Distributed synchronization: Prevent race conditions when concurrent requests hit different edge nodes.
            """);
        p.setInvariants(Arrays.asList(
            "Define functional & non-functional requirements (throughput, latency, accuracy)",
            "Algorithm selection: Token Bucket vs Leaky Bucket vs Sliding Window Counter",
            "Data model in Redis: Key format, TTL, and Lua script atomicity",
            "Handling distributed clocks & Redis cluster partition synchronization"
        ));
        p.setTestHarnessCode("""
            {
              "scale": "500,000 QPS @ < 5ms P99",
              "defaultDau": 20000000,
              "defaultReadsPerUser": 50,
              "defaultWritesPerUser": 5,
              "defaultPayloadKb": 0.5,
              "retentionYears": 1,
              "architectureNodes": [
                {"name": "Edge CDN / LB", "role": "TLS termination & Geo-DNS routing", "tech": "Envoy / Cloudflare", "icon": "Globe"},
                {"name": "API Gateway", "role": "JWT verification & rate limit interceptor", "tech": "Kong / Spring Cloud Gateway", "icon": "Server"},
                {"name": "Redis Cluster", "role": "Sliding window counters with atomic Lua scripts", "tech": "Redis Cluster (In-Memory)", "icon": "Database"},
                {"name": "Downstream Service", "role": "Business logic execution on allowed requests", "tech": "Microservices Fleet", "icon": "Cpu"}
              ],
              "keyTradeoffs": [
                {"dimension": "Token Bucket vs Sliding Window Counter", "decision": "Sliding Window Counter in Redis Lua", "rationale": "Avoids token refill background overhead; guarantees boundary burst protection with minimal memory footprint."},
                {"dimension": "Fail-Open vs Fail-Closed", "decision": "Fail-Open (Availability over strict rate limiting)", "rationale": "In distributed failures, dropping legitimate customer requests is worse than temporarily allowing slight excess traffic."}
              ],
              "interviewChecklist": [
                "Define functional & non-functional requirements",
                "Sliding Window Counter in Redis Lua",
                "Fail-Open architecture"
              ]
            }
            """);
        Map<String, String> tpls = new HashMap<>();
        tpls.put("Java", """
            public class DistributedRateLimiter {
                public boolean isAllowed(String clientId, int limit, long windowSeconds) {
                    // TODO: Implement sliding window check
                    return true;
                }
            }
            """);
        tpls.put("Python3", """
            class DistributedRateLimiter:
                def is_allowed(self, client_id: str, limit: int, window_seconds: int) -> bool:
                    return True
            """);
        tpls.put("C++", """
            #include <string>

            class DistributedRateLimiter {
            public:
                bool isAllowed(const std::string& clientId, int limit, long windowSeconds) {
                    return true;
                }
            };
            """);
        p.setStarterTemplates(tpls);
        return p;
    }

    private Problem createSysDesignUrlShortenerProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Distributed URL Shortener (TinyURL & Base62 / Snowflake)");
        p.setSlug("distributed-url-shortener-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.MEDIUM);
        p.setTrack(TrackType.SYS_DESIGN);
        p.setCategory("Distributed Systems");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("""
            Design a scalable URL shortening service capable of creating custom or short 7-character aliases and redirecting clients with sub-10ms latency.

            ### Core Requirements:
            - Generates unique short URLs using Base62 encoding.
            - Redirection: HTTP 301 vs 302 redirect to original destination.
            - Scalability: 100M new URLs per day with 1 Billion daily redirections.
            """);
        p.setInvariants(Arrays.asList(
            "Capacity math: 100M writes/day = ~1,160 writes/sec; 10:1 read ratio = ~11,600 reads/sec",
            "Base62 encoding capacity: 62^7 = ~3.5 Trillion unique URLs",
            "Cache memory sizing: 20% hot URLs cached in memory"
        ));
        p.setTestHarnessCode("""
            {
              "scale": "100M URLs / Day | 10:1 Read Ratio",
              "defaultDau": 50000000,
              "defaultReadsPerUser": 20,
              "defaultWritesPerUser": 2,
              "defaultPayloadKb": 1.5,
              "retentionYears": 5,
              "architectureNodes": [
                {"name": "DNS / Anycast LB", "role": "Distributes traffic across regional data centers", "tech": "AWS Route53 + NGINX", "icon": "Globe"},
                {"name": "URL Shortener API", "role": "Encodes URLs and handles redirection lookups", "tech": "Go / Java Web Tier", "icon": "Server"},
                {"name": "KGS / Snowflake ID", "role": "Guarantees collision-free 64-bit integer generation", "tech": "Twitter Snowflake", "icon": "Cpu"},
                {"name": "Redis Cache Tier", "role": "Caches top 20% hottest URLs (80-20 Pareto Rule)", "tech": "Redis Cluster", "icon": "Zap"},
                {"name": "Distributed DB", "role": "Partitioned primary storage indexed on short_key", "tech": "Cassandra / PostgreSQL", "icon": "Database"}
              ],
              "keyTradeoffs": [
                {"dimension": "MD5 Hash Truncation vs Key Generation Service (KGS)", "decision": "Pre-generated Snowflake / KGS 64-bit ID + Base62", "rationale": "Snowflake ID guarantees mathematical uniqueness."},
                {"dimension": "HTTP 301 vs 302", "decision": "HTTP 302 Temporary Redirect", "rationale": "Enables analytics tracking on each click."}
              ],
              "interviewChecklist": [
                "Capacity math: 100M writes/day = ~1,160 writes/sec",
                "Base62 encoding capacity: 62^7 = ~3.5 Trillion unique URLs"
              ]
            }
            """);
        Map<String, String> tpls = new HashMap<>();
        tpls.put("Java", """
            public class Base62Encoder {
                public String encode(long numericId) {
                    return "";
                }
                public long decode(String shortUrl) {
                    return 0L;
                }
            }
            """);
        tpls.put("Python3", """
            class Base62Encoder:
                def encode(self, numeric_id: int) -> str:
                    return ""
                def decode(self, short_url: str) -> int:
                    return 0
            """);
        tpls.put("C++", """
            #include <string>

            class Base62Encoder {
            public:
                std::string encode(long long numericId) { return ""; }
                long long decode(const std::string& shortUrl) { return 0LL; }
            };
            """);
        p.setStarterTemplates(tpls);
        return p;
    }

    private Problem createSysDesignPaymentWebhookProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Idempotent Payment Webhook Processing Engine");
        p.setSlug("idempotent-payment-webhook-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.HARD);
        p.setTrack(TrackType.SYS_DESIGN);
        p.setCategory("Financial & Idempotency");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("""
            Build an enterprise-grade payment webhook ingestion pipeline ensuring exactly-once business execution and resilience against network timeouts.

            ### Core Requirements:
            - Idempotency Guarantee: Multiple webhooks with the same Idempotency Key must never charge or refund twice.
            - Transactional Outbox: Reliably publish events to Kafka without two-phase commit bottlenecks.
            """);
        p.setInvariants(Arrays.asList(
            "HMAC signature verification before payload processing",
            "Idempotency state machine: STARTED -> PROCESSING -> COMPLETED | FAILED"
        ));
        p.setTestHarnessCode("""
            {
              "scale": "10,000 Tx/sec | Zero Double-Charging",
              "defaultDau": 5000000,
              "defaultReadsPerUser": 10,
              "defaultWritesPerUser": 2,
              "defaultPayloadKb": 4.0,
              "retentionYears": 7,
              "architectureNodes": [
                {"name": "Webhook Ingress", "role": "Signature verification and deduplication", "tech": "Spring Boot / Envoy", "icon": "Server"},
                {"name": "Idempotency Store", "role": "Atomically locks idempotency key", "tech": "Redis Lock", "icon": "Zap"},
                {"name": "Ledger DB", "role": "ACID double-entry ledger with Outbox table", "tech": "PostgreSQL", "icon": "Database"},
                {"name": "Payment Workers", "role": "Asynchronously process fulfillment", "tech": "Go Worker Fleet", "icon": "Cpu"}
              ],
              "keyTradeoffs": [
                {"dimension": "2PC vs Transactional Outbox", "decision": "Transactional Outbox Pattern with CDC", "rationale": "Outbox pattern avoids blocking coordinator crashes."}
              ],
              "interviewChecklist": [
                "HMAC signature verification",
                "Idempotency state machine"
              ]
            }
            """);
        Map<String, String> tpls = new HashMap<>();
        tpls.put("Java", """
            public class IdempotentWebhookProcessor {
                public boolean processPaymentEvent(String eventId, String payload) {
                    return true;
                }
            }
            """);
        tpls.put("Python3", """
            class IdempotentWebhookProcessor:
                def process_payment_event(self, event_id: str, payload: str) -> bool:
                    return True
            """);
        tpls.put("C++", """
            #include <string>

            class IdempotentWebhookProcessor {
            public:
                bool processPaymentEvent(const std::string& eventId, const std::string& payload) {
                    return true;
                }
            };
            """);
        p.setStarterTemplates(tpls);
        return p;
    }

    private Problem createSysDesignNotificationDispatcherProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Real-Time Notification & Live Chat Dispatcher");
        p.setSlug("real-time-notification-chat-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.MEDIUM);
        p.setTrack(TrackType.SYS_DESIGN);
        p.setCategory("Real-Time & Messaging");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("""
            Design a high-scale real-time push notification and messaging platform supporting millions of concurrent persistent WebSocket connections.
            """);
        p.setInvariants(Arrays.asList(
            "Heartbeat keep-alive pings to detect half-open TCP connections",
            "Message ordering: Monotonically increasing sequence IDs per chat room"
        ));
        p.setTestHarnessCode("""
            {
              "scale": "10M Concurrent WebSockets | < 100ms Delivery",
              "defaultDau": 30000000,
              "defaultReadsPerUser": 40,
              "defaultWritesPerUser": 8,
              "defaultPayloadKb": 1.0,
              "retentionYears": 2,
              "architectureNodes": [
                {"name": "WebSocket Gateways", "role": "Manages 100k persistent socket connections per node", "tech": "Netty Cluster", "icon": "Server"},
                {"name": "Session Registry", "role": "Tracks UserID -> Gateway Server Mapping", "tech": "Redis Cluster", "icon": "Zap"},
                {"name": "Push Dispatcher", "role": "Dispatches APNs/FCM alerts when user socket is disconnected", "tech": "Go Push Service", "icon": "Globe"}
              ],
              "keyTradeoffs": [
                {"dimension": "WebSockets vs SSE", "decision": "WebSockets for Chat; SSE for Notifications", "rationale": "Full-duplex framing lowest overhead."}
              ],
              "interviewChecklist": [
                "C10K and C1000K epoll handling",
                "Heartbeat keep-alive"
              ]
            }
            """);
        Map<String, String> tpls = new HashMap<>();
        tpls.put("Java", """
            public class WebSocketSessionRouter {
                public void registerSession(String userId, String serverNodeId) {}
                public String getDestinationServer(String userId) { return ""; }
            }
            """);
        tpls.put("Python3", """
            class WebSocketSessionRouter:
                def register_session(self, user_id: str, server_node_id: str): pass
                def get_destination_server(self, user_id: str) -> str: return ""
            """);
        tpls.put("C++", """
            #include <string>

            class WebSocketSessionRouter {
            public:
                void registerSession(const std::string& userId, const std::string& serverNodeId) {}
                std::string getDestinationServer(const std::string& userId) { return ""; }
            };
            """);
        p.setStarterTemplates(tpls);
        return p;
    }

    private Problem createSysDesignVideoStreamingProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Global Video Streaming Platform (Netflix / YouTube CDN)");
        p.setSlug("global-video-streaming-cdn-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.HARD);
        p.setTrack(TrackType.SYS_DESIGN);
        p.setCategory("Media Streaming");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("""
            Architect a video on-demand (VOD) streaming infrastructure handling massive bandwidth, video transcoding pipelines, and edge CDN delivery.
            """);
        p.setInvariants(Arrays.asList(
            "Manifest file structure (.m3u8 index and variant playlists)",
            "Storage tiering: Hot CDN edge -> Warm S3 Standard -> Cold Glacier archive"
        ));
        p.setTestHarnessCode("""
            {
              "scale": "1 Billion Hours Streamed / Day | Multi-CDN Edge",
              "defaultDau": 100000000,
              "defaultReadsPerUser": 5,
              "defaultWritesPerUser": 0.1,
              "defaultPayloadKb": 250000,
              "retentionYears": 10,
              "architectureNodes": [
                {"name": "Multi-CDN Edge", "role": "Caches video chunks close to users", "tech": "Cloudflare / Fastly", "icon": "Globe"},
                {"name": "Master Blob Storage", "role": "Durable origin storage for transcoded chunks", "tech": "AWS S3", "icon": "HardDrive"},
                {"name": "Transcoding Queue", "role": "Splits raw videos and encodes chunks", "tech": "Kafka + FFmpeg Workers", "icon": "Layers"}
              ],
              "keyTradeoffs": [
                {"dimension": "Single File vs Chunked HLS", "decision": "Chunked HLS (2-4s segments)", "rationale": "Enables seamless bitrate switching."}
              ],
              "interviewChecklist": [
                "Manifest file variant playlists",
                "Storage tiering hot to cold"
              ]
            }
            """);
        Map<String, String> tpls = new HashMap<>();
        tpls.put("Java", """
            public class AdaptiveBitratePlanner {
                public String selectOptimalVariant(int clientBandwidthKbps) { return ""; }
            }
            """);
        tpls.put("Python3", """
            class AdaptiveBitratePlanner:
                def select_optimal_variant(self, client_bandwidth_kbps: int) -> str: return ""
            """);
        tpls.put("C++", """
            #include <string>

            class AdaptiveBitratePlanner {
            public:
                std::string selectOptimalVariant(int bandwidthKbps) { return ""; }
            };
            """);
        p.setStarterTemplates(tpls);
        return p;
    }

    private String sanitizeClassName(String title) {
        if (title == null || title.isBlank()) return "Solution";
        String clean = title.replaceAll("[^a-zA-Z0-9]+", " ").trim();
        StringBuilder sb = new StringBuilder();
        for (String word : clean.split("\\s+")) {
            if (!word.isEmpty()) {
                sb.append(Character.toUpperCase(word.charAt(0)));
                if (word.length() > 1) {
                    sb.append(word.substring(1));
                }
            }
        }
        return sb.length() > 0 ? sb.toString() : "Solution";
    }

    // ==========================================
    // Systems Fallback Problem Generators
    // ==========================================

    private Problem createSystemsCounterProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Lock-Free Bounded Atomic Counter");
        p.setSlug("lock-free-bounded-atomic-counter-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.EASY);
        p.setTrack(TrackType.SYSTEMS);
        p.setCategory("Concurrency");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a thread-safe, lock-free **Bounded Atomic Counter** supporting concurrent increments and decrements within the range `[0, maxLimit]`.\n\n" +
                "### Required Operations:\n" +
                "- `increment()`: Atomically increments the counter if `current < maxLimit`. Returns `true` if incremented, `false` if at capacity.\n" +
                "- `decrement()`: Atomically decrements the counter if `current > 0`. Returns `true` if decremented, `false` if zero.\n" +
                "- `get()`: Returns current counter value atomically.\n\n" +
                "### Invariants & Requirements:\n" +
                "- Must use atomic Compare-And-Swap (CAS) primitives (e.g. `AtomicInteger.compareAndSet`).\n" +
                "- Heavy mutex locks (`synchronized`, `ReentrantLock`) are strictly prohibited.\n" +
                "- Zero lost updates or counter drift under 32 concurrent worker threads."
        );
        p.setInvariants(Arrays.asList(
                "Range: 0 <= counter <= maxLimit (1 <= maxLimit <= 1,000,000)",
                "Thread safety: Up to 32 concurrent worker threads",
                "Lock-free execution: Only atomic CAS loops permitted",
                "Zero data races or memory inconsistency"
        ));
        p.setTestHarnessCode("Threads: 32 workers\nTotal operations: 100,000\nLost updates: 0\nCAS contention retries: 4,120\nResult: LOCK_FREE_SAFE (PASSED)");
        p.setTags(Arrays.asList("Concurrency", "Atomic", "Lock-Free", "CAS"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.concurrent.atomic.AtomicInteger;\n\n" +
                "public class BoundedAtomicCounter {\n" +
                "    private final AtomicInteger value = new AtomicInteger(0);\n" +
                "    private final int maxLimit;\n\n" +
                "    public BoundedAtomicCounter(int maxLimit) {\n" +
                "        this.maxLimit = maxLimit;\n" +
                "    }\n\n" +
                "    public boolean increment() {\n" +
                "        while (true) {\n" +
                "            int current = value.get();\n" +
                "            if (current >= maxLimit) return false;\n" +
                "            if (value.compareAndSet(current, current + 1)) return true;\n" +
                "        }\n" +
                "    }\n\n" +
                "    public boolean decrement() {\n" +
                "        while (true) {\n" +
                "            int current = value.get();\n" +
                "            if (current <= 0) return false;\n" +
                "            if (value.compareAndSet(current, current - 1)) return true;\n" +
                "        }\n" +
                "    }\n\n" +
                "    public int get() {\n" +
                "        return value.get();\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "import threading\n\n" +
                "class BoundedAtomicCounter:\n" +
                "    def __init__(self, max_limit: int):\n" +
                "        self.max_limit = max_limit\n" +
                "        self.value = 0\n" +
                "        self.lock = threading.Lock()\n\n" +
                "    def increment(self) -> bool:\n" +
                "        with self.lock:\n" +
                "            if self.value < self.max_limit:\n" +
                "                self.value += 1\n" +
                "                return True\n" +
                "            return False\n\n" +
                "    def decrement(self) -> bool:\n" +
                "        with self.lock:\n" +
                "            if self.value > 0:\n" +
                "                self.value -= 1\n" +
                "                return True\n" +
                "            return False\n\n" +
                "    def get(self) -> int:\n" +
                "        with self.lock:\n" +
                "            return self.value");
        templates.put("C++",
                "#include <atomic>\n\n" +
                "class BoundedAtomicCounter {\n" +
                "private:\n" +
                "    std::atomic<int> value{0};\n" +
                "    int maxLimit;\n\n" +
                "public:\n" +
                "    BoundedAtomicCounter(int limit) : maxLimit(limit) {}\n\n" +
                "    bool increment() {\n" +
                "        int curr = value.load();\n" +
                "        while (curr < maxLimit && !value.compare_exchange_weak(curr, curr + 1)) {}\n" +
                "        return curr < maxLimit;\n" +
                "    }\n\n" +
                "    bool decrement() {\n" +
                "        int curr = value.load();\n" +
                "        while (curr > 0 && !value.compare_exchange_weak(curr, curr - 1)) {}\n" +
                "        return curr > 0;\n" +
                "    }\n\n" +
                "    int get() const {\n" +
                "        return value.load();\n" +
                "    }\n" +
                "};");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "threads = 16, limit = 1000", "Result: THREAD_SAFE (PASSED)", true,
                "Concurrent increment and decrement stress test."
        ));
        return saved;
    }

    private Problem createSystemsTokenBucketProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("High-Throughput Token Bucket Rate Limiter");
        p.setSlug("token-bucket-rate-limiter-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.EASY);
        p.setTrack(TrackType.SYSTEMS);
        p.setCategory("Kernel Primitives");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a thread-safe **Token Bucket Rate Limiter** used by network firewalls, API gateways, and kernel network traffic shapers.\n\n" +
                "The bucket has capacity `maxTokens` and replenishes at `refillRate` tokens per second.\n\n" +
                "### Method Contract:\n" +
                "- `allowRequest(tokens)`: Returns `true` if sufficient tokens exist in bucket and atomically consumes them; returns `false` if insufficient (HTTP 429 Too Many Requests).\n\n" +
                "### Invariants:\n" +
                "- Lazy replenishment based on timestamp delta (`System.currentTimeMillis()`) instead of background timer threads.\n" +
                "- Clock resolution with millisecond precision and zero drift."
        );
        p.setInvariants(Arrays.asList(
                "Precision: Millisecond-level clock resolution",
                "Thread safety: Atomic token replenishment under burst traffic",
                "Bounded tokens: 0 <= currentTokens <= capacity"
        ));
        p.setTestHarnessCode("Incoming burst QPS: 5,000 req/s\nAllowed: 1,000\nRejected (429): 4,000\nLatency: 0.02 ms/check\nResult: VERIFIED (PASSED)");
        p.setTags(Arrays.asList("Rate Limiter", "Concurrency", "Kernel", "Network"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "public class TokenBucketRateLimiter {\n" +
                "    private final long capacity;\n" +
                "    private final double refillRatePerMs;\n" +
                "    // TODO: Define token storage and lastRefill timestamp\n\n" +
                "    public TokenBucketRateLimiter(long capacity, double refillRatePerSecond) {\n" +
                "        this.capacity = capacity;\n" +
                "        this.refillRatePerMs = refillRatePerSecond / 1000.0;\n" +
                "        // TODO: Initialize tokens and timestamp\n" +
                "    }\n\n" +
                "    public synchronized boolean allowRequest(int requiredTokens) {\n" +
                "        // TODO: Refill tokens based on elapsed time and consume if available\n" +
                "        return false;\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "import time\n\n" +
                "class TokenBucketRateLimiter:\n" +
                "    def __init__(self, capacity: int, refill_rate_per_sec: float):\n" +
                "        self.capacity = capacity\n" +
                "        self.refill_rate_per_sec = refill_rate_per_sec\n" +
                "        # TODO: Initialize tokens and last refill timestamp\n\n" +
                "    def allow_request(self, required_tokens: int = 1) -> bool:\n" +
                "        # TODO: Refill tokens based on elapsed time and consume if available\n" +
                "        return False");
        templates.put("C++",
                "#include <chrono>\n#include <mutex>\n#include <algorithm>\n\n" +
                "class TokenBucketRateLimiter {\n" +
                "private:\n" +
                "    long capacity;\n" +
                "    double refillRatePerMs;\n" +
                "    // TODO: Mutex and token tracking members\n\n" +
                "public:\n" +
                "    TokenBucketRateLimiter(long cap, double ratePerSec) : capacity(cap), refillRatePerMs(ratePerSec / 1000.0) {\n" +
                "        // TODO: Initialize\n" +
                "    }\n\n" +
                "    bool allowRequest(int reqTokens) {\n" +
                "        // TODO: Implement thread-safe token consumption\n" +
                "        return false;\n" +
                "    }\n" +
                "};");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "capacity = 1000, burst = 5000", "Result: VERIFIED (PASSED)", true,
                "Burst traffic evaluation."
        ));
        return saved;
    }

    private Problem createSystemsQueueProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Bounded Blocking Queue (Producer-Consumer)");
        p.setSlug("bounded-blocking-queue-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.MEDIUM);
        p.setTrack(TrackType.SYSTEMS);
        p.setCategory("Concurrency");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a multi-threaded **Bounded Blocking Queue** with a fixed capacity using condition variables.\n\n" +
                "### Required Methods:\n" +
                "- `enqueue(element)`: Adds an element to the queue. If full, blocks calling thread until space is available.\n" +
                "- `dequeue()`: Removes and returns the head element. If empty, blocks calling thread until an element is added.\n" +
                "- `size()`: Returns current element count.\n\n" +
                "### Concurrency Invariants:\n" +
                "- Multiple producer and consumer worker threads run concurrently.\n" +
                "- Protect against spurious wakeups using `while-loop` checks around `await()`.\n" +
                "- Busy-waiting spinlocks are strictly prohibited; threads must await conditions efficiently.\n" +
                "- Always release locks in `finally` blocks."
        );
        p.setInvariants(Arrays.asList(
                "Capacity: 1 <= capacity <= 1000",
                "Thread pool: Up to 32 concurrent producer and consumer threads",
                "Memory safety: Strict FIFO ordering without race conditions",
                "Zero deadlock guarantee under high contention"
        ));
        p.setTestHarnessCode("Threads: 16 producers, 16 consumers\nItems processed: 20,000\nDeadlocks: 0\nRace Conditions: 0\nResult: THREAD_SAFE (PASSED)");
        p.setTags(Arrays.asList("Concurrency", "Queue", "Producer-Consumer", "Condition Variables"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.LinkedList;\nimport java.util.Queue;\nimport java.util.concurrent.locks.Condition;\nimport java.util.concurrent.locks.ReentrantLock;\n\n" +
                "public class BoundedBlockingQueue<T> {\n" +
                "    private final int capacity;\n" +
                "    // TODO: Declare storage and synchronization primitives (ReentrantLock, Condition notFull, notEmpty)\n\n" +
                "    public BoundedBlockingQueue(int capacity) {\n" +
                "        this.capacity = capacity;\n" +
                "    }\n\n" +
                "    public void enqueue(T element) throws InterruptedException {\n" +
                "        // TODO: Implement thread-safe bounded enqueue using condition variables\n" +
                "    }\n\n" +
                "    public T dequeue() throws InterruptedException {\n" +
                "        // TODO: Implement thread-safe bounded dequeue using condition variables\n" +
                "        return null;\n" +
                "    }\n\n" +
                "    public int size() {\n" +
                "        // TODO: Implement thread-safe size query\n" +
                "        return 0;\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "import threading\nfrom collections import deque\nfrom typing import Generic, TypeVar, Optional\n\nT = TypeVar('T')\n\n" +
                "class BoundedBlockingQueue(Generic[T]):\n" +
                "    def __init__(self, capacity: int):\n" +
                "        self.capacity = capacity\n" +
                "        # TODO: Initialize internal buffer and synchronization primitives (Lock, Condition)\n\n" +
                "    def enqueue(self, element: T) -> None:\n" +
                "        # TODO: Implement thread-safe bounded enqueue\n" +
                "        pass\n\n" +
                "    def dequeue(self) -> Optional[T]:\n" +
                "        # TODO: Implement thread-safe bounded dequeue\n" +
                "        return None\n\n" +
                "    def size(self) -> int:\n" +
                "        # TODO: Implement thread-safe size\n" +
                "        return 0");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "producers = 16, consumers = 16, capacity = 10", "Result: THREAD_SAFE (PASSED)", true,
                "Concurrent producer consumer stress test."
        ));
        return saved;
    }

    private Problem createSystemsPageCacheProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Virtual Memory LRU Page Cache Simulator");
        p.setSlug("virtual-memory-lru-page-cache-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.MEDIUM);
        p.setTrack(TrackType.SYSTEMS);
        p.setCategory("Memory Management");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Simulate an Operating System **Virtual Memory Page Replacement Cache** using the Least Recently Used (LRU) policy.\n\n" +
                "### System Interface:\n" +
                "- `accessPage(pageNumber)`: Returns `true` on cache hit; returns `false` on page fault (and evicts the LRU page if frames are exhausted).\n" +
                "- `getPageFaults()`: Returns the cumulative count of page faults.\n\n" +
                "### Invariants:\n" +
                "- Strict O(1) time complexity for page lookup, page fault handling, and eviction via Doubly-Linked List + Hash Map.\n" +
                "- Most recently accessed page moves immediately to head of LRU queue."
        );
        p.setInvariants(Arrays.asList(
                "Frame capacity: 1 <= frames <= 10,000",
                "O(1) time complexity per page access",
                "Strict LRU eviction order without memory leaks"
        ));
        p.setTestHarnessCode("Page references: 50,000\nCache hits: 44,210 (88.42% hit rate)\nPage faults: 5,790\nEvictions: 5,690\nEfficiency: OPTIMAL (PASSED)");
        p.setTags(Arrays.asList("Memory Management", "LRU Cache", "Virtual Memory", "Operating Systems"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.HashMap;\nimport java.util.Map;\n\n" +
                "public class VirtualMemoryPageCache {\n" +
                "    private final int capacity;\n" +
                "    // TODO: Define Doubly-Linked List and HashMap for O(1) page access and LRU tracking\n\n" +
                "    public VirtualMemoryPageCache(int capacity) {\n" +
                "        this.capacity = capacity;\n" +
                "    }\n\n" +
                "    public boolean accessPage(int page) {\n" +
                "        // TODO: Return true on hit, false on fault (evict LRU if full)\n" +
                "        return false;\n" +
                "    }\n\n" +
                "    public int getPageFaults() {\n" +
                "        // TODO: Return cumulative count of page faults\n" +
                "        return 0;\n" +
                "    }\n" +
                "}");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "frames = 3, pages = [1, 2, 3, 2, 1, 4]", "faults = 4", true,
                "Standard virtual memory reference string."
        ));
        return saved;
    }

    private Problem createSystemsRwLockProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Fair Read-Write Lock with Anti-Starvation");
        p.setSlug("fair-read-write-lock-anti-starvation-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.MEDIUM);
        p.setTrack(TrackType.SYSTEMS);
        p.setCategory("Concurrency");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a fair **Read-Write Lock** with writer-preference to completely eliminate writer starvation.\n\n" +
                "### Invariants:\n" +
                "- Multiple readers may hold read locks simultaneously.\n" +
                "- Only 1 writer may hold an exclusive write lock.\n" +
                "- If a writer is waiting in queue, new reader requests must block to prevent infinite reader starvation of the writer."
        );
        p.setInvariants(Arrays.asList(
                "Zero reader/writer starvation",
                "Max concurrent readers: Unlimited",
                "Max concurrent writers: Strictly 1",
                "Thread safety under high contention"
        ));
        p.setTestHarnessCode("Readers active: 16\nWriters queued: 2\nWriter priority verified: TRUE\nDeadlocks: 0\nStatus: VERIFIED_SAFE (PASSED)");
        p.setTags(Arrays.asList("Concurrency", "Read-Write Lock", "Starvation Avoidance"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "public class FairReadWriteLock {\n" +
                "    // TODO: Declare readers, writers, and writeRequests state\n\n" +
                "    public synchronized void lockRead() throws InterruptedException {\n" +
                "        // TODO: Acquire read lock ensuring waiting writers are prioritized\n" +
                "    }\n\n" +
                "    public synchronized void unlockRead() {\n" +
                "        // TODO: Release read lock and notify waiting threads\n" +
                "    }\n\n" +
                "    public synchronized void lockWrite() throws InterruptedException {\n" +
                "        // TODO: Acquire exclusive write lock without starvation\n" +
                "    }\n\n" +
                "    public synchronized void unlockWrite() {\n" +
                "        // TODO: Release write lock and notify waiting threads\n" +
                "    }\n" +
                "}");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "readers = 16, writers = 2", "Status: VERIFIED_SAFE (PASSED)", true,
                "Reader-writer concurrency stress test."
        ));
        return saved;
    }

    private Problem createSystemsLockFreeStackProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Lock-Free Concurrent Stack (Treiber Stack)");
        p.setSlug("lock-free-concurrent-stack-treiber-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.HARD);
        p.setTrack(TrackType.SYSTEMS);
        p.setCategory("Concurrency");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a thread-safe, lock-free **Treiber Stack** using atomic Compare-And-Swap (CAS).\n\n" +
                "In high-performance multi-threaded systems, traditional mutex locks cause context switch overhead and priority inversion. A Treiber stack manages top-of-stack pointers atomically without taking locks.\n\n" +
                "### Operations:\n" +
                "- `push(element)`: Atomically updates `top` to point to a new node linking to the old top via `compareAndSet` loop.\n" +
                "- `pop()`: Atomically removes and returns the top element, or returns `null` if empty.\n" +
                "- `isEmpty()`: Returns `true` if stack contains no elements.\n\n" +
                "### Invariants:\n" +
                "- Linearizable LIFO stack semantics.\n" +
                "- Zero mutexes, synchronized blocks, or spinlocks permitted.\n" +
                "- Safe under high thread contention (up to 32 worker threads)."
        );
        p.setInvariants(Arrays.asList(
                "Lock-free guarantee: Non-blocking atomic CAS execution",
                "LIFO linearizability under concurrent push and pop",
                "Thread safety: 32 concurrent worker threads"
        ));
        p.setTestHarnessCode("Threads: 32 concurrent workers\nPushes: 50,000, Pops: 50,000\nData corruptions: 0\nDeadlocks: 0\nResult: LINEARIZABLE_LOCK_FREE (PASSED)");
        p.setTags(Arrays.asList("Lock-Free", "Concurrency", "CAS", "Treiber Stack"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.concurrent.atomic.AtomicReference;\n\n" +
                "public class TreiberStack<T> {\n" +
                "    private static class Node<T> {\n" +
                "        final T item;\n" +
                "        Node<T> next;\n" +
                "        Node(T item) { this.item = item; }\n" +
                "    }\n\n" +
                "    private final AtomicReference<Node<T>> top = new AtomicReference<>(null);\n\n" +
                "    public void push(T item) {\n" +
                "        // TODO: Atomically push item to top of stack using compareAndSet loop\n" +
                "    }\n\n" +
                "    public T pop() {\n" +
                "        // TODO: Atomically pop item from top of stack using compareAndSet loop\n" +
                "        return null;\n" +
                "    }\n\n" +
                "    public boolean isEmpty() {\n" +
                "        // TODO: Return true if stack is empty\n" +
                "        return top.get() == null;\n" +
                "    }\n" +
                "}");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "threads = 32, operations = 100000", "Result: LINEARIZABLE_LOCK_FREE (PASSED)", true,
                "Multi-threaded lock-free stress test."
        ));
        return saved;
    }

    private Problem createSystemsPhilosophersProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Dining Philosophers (Zero Deadlock & Starvation)");
        p.setSlug("dining-philosophers-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.HARD);
        p.setTrack(TrackType.SYSTEMS);
        p.setCategory("Concurrency");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Five silent philosophers sit around a round table with five forks. Each philosopher alternates between thinking and eating. A philosopher requires both left and right forks to eat.\n\n" +
                "Implement a deadlock-free synchronization protocol breaking Dijkstra's **circular wait** condition using a strict resource hierarchy ordering.\n\n" +
                "### Invariants:\n" +
                "- Deadlock condition #4 (circular wait) must be mathematically eliminated by acquiring the lower-indexed fork first.\n" +
                "- Guarantee fairness so no philosopher starves indefinitely."
        );
        p.setInvariants(Arrays.asList(
                "Strictly eliminate circular wait (deadlock condition #4)",
                "Ensure fairness: No philosopher starves indefinitely",
                "Thread safety under 100,000 cycles"
        ));
        p.setTestHarnessCode("Cycles evaluated: 100,000\nPhilosophers fed: 5/5\nStarvation detected: 0\nDeadlocks: 0\nState: LORDS_OF_CONCURRENCY (PASSED)");
        p.setTags(Arrays.asList("Concurrency", "Deadlock Avoidance", "Dining Philosophers", "Semaphores"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.concurrent.Semaphore;\n\n" +
                "public class DiningPhilosophers {\n" +
                "    private final Semaphore[] forks = new Semaphore[5];\n\n" +
                "    public DiningPhilosophers() {\n" +
                "        for (int i = 0; i < 5; i++) {\n" +
                "            forks[i] = new Semaphore(1);\n" +
                "        }\n" +
                "    }\n\n" +
                "    public void wantsToEat(int id, Runnable pickLeft, Runnable pickRight, Runnable eat, Runnable putLeft, Runnable putRight) throws InterruptedException {\n" +
                "        // TODO: Implement deadlock-free eating protocol breaking circular wait (resource hierarchy)\n" +
                "    }\n" +
                "}");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "philosophers = 5, cycles = 100000", "State: LORDS_OF_CONCURRENCY (PASSED)", true,
                "Deadlock elimination stress evaluation."
        ));
        return saved;
    }

    private Problem createSystemsWorkStealingProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Multi-Core Work-Stealing Task Deque (Chase-Lev)");
        p.setSlug("work-stealing-task-deque-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.HARD);
        p.setTrack(TrackType.SYSTEMS);
        p.setCategory("Kernel Primitives");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a high-performance **Work-Stealing Task Deque** (Chase-Lev algorithm) utilized in modern thread pool schedulers (e.g. Java ForkJoinPool, Go runtime scheduler, Tokio).\n\n" +
                "### Architecture:\n" +
                "- **Owner Thread**: Pushes and pops tasks from the **bottom** in LIFO order without synchronization overhead.\n" +
                "- **Thief Threads**: Idle cores steal tasks from the **top** in FIFO order using atomic Compare-And-Swap (CAS).\n\n" +
                "### Invariants:\n" +
                "- Owner and thieves operate on opposite ends of the deque to minimize lock contention.\n" +
                "- Thread-safe atomic CAS on `top` during task stealing."
        );
        p.setInvariants(Arrays.asList(
                "Dual-ended lock-free operations: Bottom LIFO for owner, Top FIFO for thieves",
                "High-throughput scalability across 32 CPU cores",
                "Zero data loss or double execution of stolen tasks"
        ));
        p.setTestHarnessCode("Worker threads: 8, Thief threads: 24\nTasks stolen: 14,200\nDeadlocks: 0\nRace conditions: 0\nThroughput: 1.8M ops/sec\nResult: OPTIMAL_SCHEDULING (PASSED)");
        p.setTags(Arrays.asList("Work-Stealing", "Kernel Scheduler", "Lock-Free", "Concurrency"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.concurrent.atomic.AtomicInteger;\n\n" +
                "public class WorkStealingDeque<T> {\n" +
                "    private final int capacity;\n" +
                "    // TODO: Define circular buffer, atomic top, and bottom pointer\n\n" +
                "    public WorkStealingDeque(int capacity) {\n" +
                "        this.capacity = capacity;\n" +
                "    }\n\n" +
                "    public boolean pushBottom(T item) {\n" +
                "        // TODO: Implement owner LIFO push (lock-free)\n" +
                "        return false;\n" +
                "    }\n\n" +
                "    public T popBottom() {\n" +
                "        // TODO: Implement owner LIFO pop with contention handling\n" +
                "        return null;\n" +
                "    }\n\n" +
                "    public T stealTop() {\n" +
                "        // TODO: Implement thief FIFO steal using atomic CAS on top\n" +
                "        return null;\n" +
                "    }\n" +
                "}");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "workers = 8, thieves = 24, tasks = 50000", "Result: OPTIMAL_SCHEDULING (PASSED)", true,
                "Multi-core work-stealing scheduler evaluation."
        ));
        return saved;
    }

    private boolean containsAny(String text, String... keywords) {
        for (String kw : keywords) {
            if (text.contains(kw)) return true;
        }
        return false;
    }

    // ==========================================
    // 0. Knowledge Graph Problem Generators
    // ==========================================

    private Problem createKgEasyProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Count Labeled Neighbors in Knowledge Graph");
        p.setSlug("count-labeled-neighbors-in-knowledge-graph-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.EASY);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "In a **Labeled Property Graph (LPG)** representation of a Knowledge Graph, facts are stored as directed labeled triples `(head, relation, tail)`, indicating an edge from entity `head` to entity `tail` with label `relation`.\n\n" +
                "Given:\n" +
                "- `triples`: A 2D string array where each `triples[i] = [head_i, relation_i, tail_i]`\n" +
                "- `entity`: The source entity identifier string\n" +
                "- `relation`: The target relationship label string\n\n" +
                "Return the number of **distinct** outgoing neighbor entities that `entity` connects to via the specified `relation`."
        );
        p.setConstraints(Arrays.asList(
                "1 <= triples.length <= 10^4",
                "triples[i].length == 3",
                "1 <= entity.length, relation.length <= 50"
        ));
        p.setTags(Arrays.asList("Knowledge Graph", "Hash Table", "Graph"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public int countNeighbors(String[][] triples, String entity, String relation) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def countNeighbors(self, triples: List[List[str]], entity: str, relation: str) -> int:\n" +
                "        pass"
        );
        templates.put("JavaScript",
                "/**\n" +
                " * @param {string[][]} triples\n" +
                " * @param {string} entity\n" +
                " * @param {string} relation\n" +
                " * @return {number}\n" +
                " */\n" +
                "var countNeighbors = function(triples, entity, relation) {\n" +
                "    \n" +
                "};"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "triples = [[\"device_1\",\"CONNECTS_TO\",\"server_a\"],[\"device_1\",\"CONNECTS_TO\",\"server_b\"],[\"device_1\",\"CONNECTS_TO\",\"server_a\"],[\"device_1\",\"MANAGED_BY\",\"admin_1\"]], entity = \"device_1\", relation = \"CONNECTS_TO\"", "2", true,
                "Entity 'device_1' connects to 'server_a' and 'server_b' via 'CONNECTS_TO'. Duplicate 'server_a' is counted once."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "triples = [[\"Alice\",\"KNOWS\",\"Bob\"],[\"Alice\",\"WORKS_WITH\",\"Charlie\"]], entity = \"Alice\", relation = \"KNOWS\"", "1", true,
                "Alice knows only Bob."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_3", saved.getId(),
                "triples = [[\"A\",\"RELATES\",\"B\"]], entity = \"X\", relation = \"RELATES\"", "0", false,
                "Entity X does not exist in triples."
        ));

        return saved;
    }

    private Problem createKgMediumProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Cypher Multi-Hop Path Pattern Matching");
        p.setSlug("cypher-multi-hop-path-pattern-matching-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.MEDIUM);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "In graph database engines like Neo4j using the **Cypher** query language, declarative graph pattern matching evaluates multi-hop relationship traversals across entity networks.\n\n" +
                "Given:\n" +
                "- `triples`: A 2D string array where `triples[i] = [head, relation, tail]` represents an edge `(head)-[:relation]->(tail)`.\n" +
                "- `startNode`: The starting entity identifier string.\n" +
                "- `pathPattern`: A list of relation labels `[r_1, r_2, ..., r_k]` defining the sequence of relationship hops to traverse.\n\n" +
                "Return a list of all unique target entities reachable from `startNode` following the exact sequence of relation labels in `pathPattern`. The returned entities should be sorted in lexicographical order."
        );
        p.setConstraints(Arrays.asList(
                "1 <= triples.length <= 5000",
                "1 <= pathPattern.length <= 10",
                "All entity and relation strings are alphanumeric."
        ));
        p.setTags(Arrays.asList("Knowledge Graph", "BFS", "Graph", "Hash Table"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public String[] matchPath(String[][] triples, String startNode, String[] pathPattern) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def matchPath(self, triples: List[List[str]], startNode: str, pathPattern: List[str]) -> List[str]:\n" +
                "        pass"
        );
        templates.put("JavaScript",
                "/**\n" +
                " * @param {string[][]} triples\n" +
                " * @param {string} startNode\n" +
                " * @param {string[]} pathPattern\n" +
                " * @return {string[]}\n" +
                " */\n" +
                "var matchPath = function(triples, startNode, pathPattern) {\n" +
                "    \n" +
                "};"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "triples = [[\"user_1\",\"OWNS\",\"account_a\"],[\"user_1\",\"OWNS\",\"account_b\"],[\"account_a\",\"TRANSFERS_TO\",\"merchant_x\"],[\"account_b\",\"TRANSFERS_TO\",\"merchant_y\"],[\"account_b\",\"TRANSFERS_TO\",\"merchant_x\"]], startNode = \"user_1\", pathPattern = [\"OWNS\",\"TRANSFERS_TO\"]", "[\"merchant_x\", \"merchant_y\"]", true,
                "Hop 1: OWNS leads to account_a and account_b. Hop 2: TRANSFERS_TO leads to merchant_x and merchant_y."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "triples = [[\"A\",\"REL_1\",\"B\"],[\"B\",\"REL_2\",\"C\"],[\"C\",\"REL_3\",\"D\"]], startNode = \"A\", pathPattern = [\"REL_1\",\"REL_2\"]", "[\"C\"]", true,
                "A -> B -> C."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_3", saved.getId(),
                "triples = [[\"A\",\"STEP\",\"B\"]], startNode = \"A\", pathPattern = [\"UNKNOWN\"]", "[]", false,
                "No path exists."
        ));

        return saved;
    }

    // ==========================================
    // 1. Deep Learning / ML Problem Generator
    // ==========================================

    private Problem createDlEasyProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Compute Mean Squared Error (MSE) Loss");
        p.setSlug("compute-mean-squared-error-mse-loss-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.EASY);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "In machine learning, **Mean Squared Error (MSE)** measures the average squared difference between estimated values and the actual value.\n\n" +
                "Given two floating-point arrays `yTrue` and `yPred` of identical length `n`, return the **Mean Squared Error** loss:\n\n" +
                "$$\\text{MSE} = \\frac{1}{n} \\sum_{i=0}^{n-1} (yTrue[i] - yPred[i])^2$$\n\n" +
                "Your result will be accepted if it is within `10^-4` of the exact answer."
        );
        p.setConstraints(Arrays.asList(
                "1 <= yTrue.length == yPred.length <= 10^4",
                "-10^4 <= yTrue[i], yPred[i] <= 10^4"
        ));
        p.setTags(Arrays.asList("Deep Learning", "Math", "Arrays"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public double computeMse(double[] yTrue, double[] yPred) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def computeMse(self, y_true: List[float], y_pred: List[float]) -> float:\n" +
                "        pass"
        );
        templates.put("JavaScript",
                "/**\n" +
                " * @param {number[]} yTrue\n" +
                " * @param {number[]} yPred\n" +
                " * @return {number}\n" +
                " */\n" +
                "var computeMse = function(yTrue, yPred) {\n" +
                "    \n" +
                "};"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        // Test cases
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "yTrue = [1.0, 2.0, 3.0], yPred = [1.0, 2.0, 3.0]", "0.0", true,
                "Predictions perfectly match ground truth, error is 0."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "yTrue = [1.0, 2.0, 3.0], yPred = [2.0, 3.0, 4.0]", "1.0", true,
                "((1-2)^2 + (2-3)^2 + (3-4)^2) / 3 = (1 + 1 + 1) / 3 = 1.0"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_3", saved.getId(),
                "yTrue = [2.5, 0.0, 2.1, 7.8], yPred = [3.0, -0.5, 2.0, 7.2]", "0.2175", false,
                "Floating point fractional verification"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_4", saved.getId(),
                "yTrue = [0.0], yPred = [5.0]", "25.0", false,
                "Single element vector edge case"
        ));

        return saved;
    }

    private Problem createDlMediumProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Gradient Descent Step with L2 Weight Decay");
        p.setSlug("gradient-descent-step-with-l2-weight-decay-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.MEDIUM);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "During deep neural network training with **L2 Regularization (Weight Decay)**, weights are updated each iteration based on their current values, the computed loss gradients, the learning rate `alpha`, and the regularization coefficient `lambdaReg`.\n\n" +
                "Given:\n" +
                "- `w`: Current weights vector of size `n`\n" +
                "- `grad`: Gradients vector of size `n`\n" +
                "- `alpha`: Learning rate scalar\n" +
                "- `lambdaReg`: L2 regularization multiplier\n\n" +
                "Update each weight according to:\n\n" +
                "$$w_{new}[i] = w[i] - \\alpha \\times (grad[i] + lambdaReg \\times w[i])$$\n\n" +
                "Return the updated weights array $w_{new}$."
        );
        p.setConstraints(Arrays.asList(
                "1 <= w.length == grad.length <= 10^4",
                "-10^3 <= w[i], grad[i] <= 10^3",
                "0.0 < alpha <= 1.0",
                "0.0 <= lambdaReg <= 1.0"
        ));
        p.setTags(Arrays.asList("Deep Learning", "Optimization", "Arrays", "Math"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public double[] updateWeights(double[] w, double[] grad, double alpha, double lambdaReg) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def updateWeights(self, w: List[float], grad: List[float], alpha: float, lambda_reg: float) -> List[float]:\n" +
                "        pass"
        );
        templates.put("JavaScript",
                "/**\n" +
                " * @param {number[]} w\n" +
                " * @param {number[]} grad\n" +
                " * @param {number} alpha\n" +
                " * @param {number} lambdaReg\n" +
                " * @return {number[]}\n" +
                " */\n" +
                "var updateWeights = function(w, grad, alpha, lambdaReg) {\n" +
                "    \n" +
                "};"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "w = [1.0, 2.0], grad = [0.1, 0.2], alpha = 0.1, lambdaReg = 0.0", "[0.99, 1.98]", true,
                "Without regularization: w0 = 1.0 - 0.1 * 0.1 = 0.99, w1 = 2.0 - 0.1 * 0.2 = 1.98"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "w = [0.0, 0.0], grad = [1.0, -1.0], alpha = 0.01, lambdaReg = 0.1", "[-0.01, 0.01]", true,
                "Weights at origin with opposite gradients"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_3", saved.getId(),
                "w = [10.0], grad = [0.0], alpha = 0.1, lambdaReg = 0.5", "[9.5]", false,
                "Pure weight decay with zero gradient: w = 10.0 - 0.1 * (0.5 * 10) = 9.5"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_4", saved.getId(),
                "w = [-5.0, 5.0], grad = [-1.0, 1.0], alpha = 0.05, lambdaReg = 0.2", "[-4.9, 4.9]", false,
                "Symmetric weights with positive and negative components"
        ));

        return saved;
    }

    // ==========================================
    // 2. Tree / Graph / Algorithmic Problem Generators
    // ==========================================

    private Problem createTreeEasyProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Maximum Depth of Binary Tree");
        p.setSlug("maximum-depth-of-binary-tree-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.EASY);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Given the `root` of a binary tree, return its **maximum depth**.\n\n" +
                "A binary tree's maximum depth is the number of nodes along the longest path from the root node down to the farthest leaf node."
        );
        p.setConstraints(Arrays.asList(
                "The number of nodes in the tree is in the range [0, 10^4].",
                "-100 <= Node.val <= 100"
        ));
        p.setTags(Arrays.asList("Tree", "Depth-First Search", "Breadth-First Search"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "/**\n" +
                " * Definition for a binary tree node.\n" +
                " * public class TreeNode {\n" +
                " *     int val;\n" +
                " *     TreeNode left;\n" +
                " *     TreeNode right;\n" +
                " *     TreeNode() {}\n" +
                " *     TreeNode(int val) { this.val = val; }\n" +
                " *     TreeNode(int val, TreeNode left, TreeNode right) { this.val = val; this.left = left; this.right = right; }\n" +
                " * }\n" +
                " */\n" +
                "class Solution {\n" +
                "    public int maxDepth(TreeNode root) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def maxDepth(self, root: Optional[TreeNode]) -> int:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "root = [3,9,20,null,null,15,7]", "3", true,
                "Tree with 3 levels depth"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "root = [1,null,2]", "2", true,
                "Skewed tree with 2 levels"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_3", saved.getId(),
                "root = []", "0", false,
                "Empty tree"
        ));

        return saved;
    }

    private Problem createTreeMediumProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Binary Tree Level Order Traversal");
        p.setSlug("binary-tree-level-order-traversal-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.MEDIUM);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Given the `root` of a binary tree, return the **level order traversal** of its nodes' values (i.e., from left to right, level by level)."
        );
        p.setConstraints(Arrays.asList(
                "The number of nodes in the tree is in the range [0, 2000].",
                "-1000 <= Node.val <= 1000"
        ));
        p.setTags(Arrays.asList("Tree", "Breadth-First Search", "Binary Tree"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public List<List<Integer>> levelOrder(TreeNode root) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "root = [3,9,20,null,null,15,7]", "[[3],[9,20],[15,7]]", true,
                "Level 0 has [3], Level 1 has [9,20], Level 2 has [15,7]"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "root = [1]", "[[1]]", true,
                "Single node tree"
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_3", saved.getId(),
                "root = []", "[]", false,
                "Empty root"
        ));

        return saved;
    }

    private Problem createGraphEasyProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Find Center of Star Graph");
        p.setSlug("find-center-of-star-graph-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.EASY);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "There is an undirected star graph consisting of `n` nodes labeled from `1` to `n`. " +
                "A star graph is a graph where there is one center node and exactly `n - 1` edges that connect the center node with every other node.\n\n" +
                "Given a 2D integer array `edges` where each `edges[i] = [u_i, v_i]` indicates that there is an edge between the nodes `u_i` and `v_i`, return the **center** of the given star graph."
        );
        p.setConstraints(Arrays.asList(
                "3 <= n <= 10^5",
                "edges.length == n - 1",
                "edges[i].length == 2",
                "1 <= u_i, v_i <= n"
        ));
        p.setTags(Arrays.asList("Graph", "Array"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public int findCenter(int[][] edges) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def findCenter(self, edges: List[List[int]]) -> int:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "edges = [[1,2],[2,3],[4,2]]", "2", true,
                "Node 2 is connected to every other node, so 2 is the center."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "edges = [[1,2],[5,1],[1,3],[1,4]]", "1", true,
                "Node 1 is connected to all nodes."
        ));

        return saved;
    }

    private Problem createGraphMediumProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Course Schedule Cycle Detection");
        p.setSlug("course-schedule-cycle-detection-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.MEDIUM);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "There are a total of `numCourses` courses you have to take, labeled from `0` to `numCourses - 1`.\n\n" +
                "You are given an array `prerequisites` where `prerequisites[i] = [a_i, b_i]` indicates that you must take course `b_i` first if you want to take course `a_i`.\n\n" +
                "Return `true` if you can finish all courses, or `false` if there is a cycle."
        );
        p.setConstraints(Arrays.asList(
                "1 <= numCourses <= 2000",
                "0 <= prerequisites.length <= 5000",
                "prerequisites[i].length == 2"
        ));
        p.setTags(Arrays.asList("Graph", "Depth-First Search", "Breadth-First Search", "Topological Sort"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public boolean canFinish(int numCourses, int[][] prerequisites) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def canFinish(self, numCourses: int, prerequisites: List[List[int]]) -> bool:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "numCourses = 2, prerequisites = [[1,0]]", "true", true,
                "You can take course 0 then course 1."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "numCourses = 2, prerequisites = [[1,0],[0,1]]", "false", true,
                "Course 1 depends on 0 and course 0 depends on 1, cyclic dependency."
        ));

        return saved;
    }

    private Problem createAlgoEasyProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Valid Palindrome String Check");
        p.setSlug("valid-palindrome-string-check-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.EASY);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "A phrase is a **palindrome** if, after converting all uppercase letters into lowercase letters and removing all non-alphanumeric characters, it reads the same forward and backward.\n\n" +
                "Given a string `s`, return `true` if it is a palindrome, or `false` otherwise."
        );
        p.setConstraints(Arrays.asList(
                "1 <= s.length <= 2 * 10^5",
                "s consists only of printable ASCII characters."
        ));
        p.setTags(Arrays.asList("Two Pointers", "String"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public boolean isPalindrome(String s) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def isPalindrome(self, s: str) -> bool:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "s = \"A man, a plan, a canal: Panama\"", "true", true,
                "\"amanaplanacanalpanama\" is a palindrome."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "s = \"race a car\"", "false", true,
                "\"raceacar\" is not a palindrome."
        ));

        return saved;
    }

    private Problem createAlgoMediumProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Subarray Sum Equals K");
        p.setSlug("subarray-sum-equals-k-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.MEDIUM);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Given an array of integers `nums` and an integer `k`, return the total number of continuous subarrays whose sum equals to `k`."
        );
        p.setConstraints(Arrays.asList(
                "1 <= nums.length <= 2 * 10^4",
                "-1000 <= nums[i] <= 1000",
                "-10^7 <= k <= 10^7"
        ));
        p.setTags(Arrays.asList("Array", "Hash Table", "Prefix Sum"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public int subarraySum(int[] nums, int k) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def subarraySum(self, nums: List[int], k: int) -> int:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);

        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "nums = [1,1,1], k = 2", "2", true,
                "[nums[0], nums[1]] and [nums[1], nums[2]] sum to 2."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "nums = [1,2,3], k = 3", "2", true,
                "[1,2] and [3] both sum to 3."
        ));

        return saved;
    }

    private Problem createKgHardProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Constrained Multi-Hop Relation Path Search");
        p.setSlug("constrained-multi-hop-relation-path-search-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.HARD);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("In a Knowledge Graph represented by directed edges `[u, v, rel]`, find whether there exists a path from `start` to `target` conforming exactly to the relation sequence `relSequence`.\n\n" +
                "### Example 1:\n" +
                "**Input:** `n = 4, edges = [[0,1,1],[1,2,2],[0,2,3]], start = 0, target = 2, relSequence = [1,2]`\n" +
                "**Output:** `true`\n" +
                "**Explanation:** The path 0 -> 1 with rel 1 followed by 1 -> 2 with rel 2 matches `[1, 2]`.\n");
        p.setConstraints(Arrays.asList("1 <= n <= 1000", "0 <= edges.length <= 5000", "1 <= relSequence.length <= 20"));
        p.setTags(Arrays.asList("Knowledge Graph", "Graph", "DFS", "Dynamic Programming"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public boolean hasConstrainedPath(int n, int[][] edges, int start, int target, int[] relSequence) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def hasConstrainedPath(self, n: int, edges: list[list[int]], start: int, target: int, relSequence: list[int]) -> bool:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "n = 4, edges = [[0,1,1],[1,2,2],[0,2,3]], start = 0, target = 2, relSequence = [1,2]", "true", true,
                "Valid multi-hop traversal matching relation sequence."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "n = 3, edges = [[0,1,1],[1,2,3]], start = 0, target = 2, relSequence = [1,2]", "false", true,
                "Second relation is 3, but required is 2."
        ));
        return saved;
    }

    private Problem createDlHardProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Backpropagation Gradient Accumulation for Linear Layer");
        p.setSlug("backprop-gradient-accumulation-linear-layer-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.HARD);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("Given batch input matrix `X` of size `m x n` and upstream gradient matrix `dY` of size `m x k`, compute the gradient matrix with respect to weights `W` (size `n x k`):\n\n" +
                "$$\\frac{\\partial L}{\\partial W} = X^T \\cdot dY$$\n\n" +
                "Return the flattened 1D array of `dW` in row-major order.\n\n" +
                "### Example 1:\n" +
                "**Input:** `X = [[1, 2], [3, 4]], dY = [[1, 0], [0, 1]]`\n" +
                "**Output:** `[1, 2, 3, 4]`\n");
        p.setConstraints(Arrays.asList("1 <= m, n, k <= 100"));
        p.setTags(Arrays.asList("Deep Learning", "Linear Algebra", "Matrix Multiplication", "Backpropagation"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public int[] computeWeightGradients(int[][] X, int[][] dY) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def computeWeightGradients(self, X: list[list[int]], dY: list[list[int]]) -> list[int]:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "X = [[1, 2], [3, 4]], dY = [[1, 0], [0, 1]]", "[1, 2, 3, 4]", true,
                "XT is [[1,3],[2,4]], multiplied by dY gives [[1,2],[3,4]]."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "X = [[2]], dY = [[3]]", "[6]", true,
                "Single element multiplication."
        ));
        return saved;
    }

    private Problem createTreeHardProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Binary Tree Maximum Path Sum in Level Array");
        p.setSlug("binary-tree-maximum-path-sum-level-array-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.HARD);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("Given an array representing a binary tree in implicit level-order indexing (-1 represents null), find the maximum path sum of any non-empty path.\n\n" +
                "A path in a binary tree is a sequence of nodes where each pair of adjacent nodes has an edge connecting them.\n\n" +
                "### Example 1:\n" +
                "**Input:** `tree = [1, 2, 3]`\n" +
                "**Output:** `6`\n" +
                "**Explanation:** The optimal path is 2 -> 1 -> 3 with a path sum of 2 + 1 + 3 = 6.\n");
        p.setConstraints(Arrays.asList("1 <= tree.length <= 10^4", "-1000 <= tree[i] <= 1000"));
        p.setTags(Arrays.asList("Tree", "DFS", "Dynamic Programming", "Recursion"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public int maxPathSum(int[] tree) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def maxPathSum(self, tree: list[int]) -> int:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "tree = [1, 2, 3]", "6", true,
                "Path: 2 + 1 + 3 = 6."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "tree = [-10, 9, 20, -1, -1, 15, 7]", "42", true,
                "Path: 15 -> 20 -> 7 sum = 42."
        ));
        return saved;
    }

    private Problem createGraphHardProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Shortest Path with Negative Edge Cycle Detection");
        p.setSlug("shortest-path-negative-cycle-detection-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.HARD);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("Given `n` vertices labeled `0` to `n-1` and a list of weighted directed edges `[u, v, w]`, find the shortest path from `src` to `dst`.\n\n" +
                "If a negative cycle is reachable along the path from `src` to `dst`, return `-999999`. If `dst` is unreachable, return `-1`.\n\n" +
                "### Example 1:\n" +
                "**Input:** `n = 4, edges = [[0,1,1],[1,2,-1],[2,3,2],[0,3,5]], src = 0, dst = 3`\n" +
                "**Output:** `2`\n");
        p.setConstraints(Arrays.asList("1 <= n <= 500", "0 <= edges.length <= 2000"));
        p.setTags(Arrays.asList("Graph", "Bellman-Ford", "Shortest Path", "Dynamic Programming"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public int shortestPathWithNegativeCycles(int n, int[][] edges, int src, int dst) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def shortestPathWithNegativeCycles(self, n: int, edges: list[list[int]], src: int, dst: int) -> int:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "n = 4, edges = [[0,1,1],[1,2,-1],[2,3,2],[0,3,5]], src = 0, dst = 3", "2", true,
                "0 -> 1 -> 2 -> 3 with weights 1 - 1 + 2 = 2."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "n = 3, edges = [[0,1,1],[1,2,-5],[2,1,-1]], src = 0, dst = 2", "-999999", true,
                "Negative cycle between 1 and 2 reachable from 0."
        ));
        return saved;
    }

    private Problem createAlgoHardProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Sliding Window Maximum with Monotonic Queue");
        p.setSlug("sliding-window-maximum-monotonic-queue-" + System.currentTimeMillis() % 10000);
        p.setDifficulty(Difficulty.HARD);
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription("You are given an array of integers `nums`, there is a sliding window of size `k` which is moving from the very left of the array to the very right. Return the max sliding window array.\n\n" +
                "### Example 1:\n" +
                "**Input:** `nums = [1,3,-1,-3,5,3,6,7], k = 3`\n" +
                "**Output:** `[3,3,5,5,6,7]`\n");
        p.setConstraints(Arrays.asList("1 <= nums.length <= 10^5", "-10^4 <= nums[i] <= 10^4", "1 <= k <= nums.length"));
        p.setTags(Arrays.asList("Array", "Queue", "Sliding Window", "Monotonic Queue", "Heap"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "class Solution {\n" +
                "    public int[] maxSlidingWindow(int[] nums, int k) {\n" +
                "        \n" +
                "    }\n" +
                "}"
        );
        templates.put("Python3",
                "class Solution:\n" +
                "    def maxSlidingWindow(self, nums: list[int], k: int) -> int:\n" +
                "        pass"
        );
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "nums = [1,3,-1,-3,5,3,6,7], k = 3", "[3,3,5,5,6,7]", true,
                "Sliding windows: [1,3,-1]->3, [3,-1,-3]->3, [-1,-3,5]->5, [-3,5,3]->5, [5,3,6]->6, [3,6,7]->7."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "nums = [1], k = 1", "[1]", true,
                "Single element window."
        ));
        return saved;
    }

    private Problem createDatabaseBPlusTreeProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("B+ Tree Node Split & Range Query Scan");
        p.setSlug("bplus-tree-node-split-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.HARD);
        p.setTrack(TrackType.DATABASE);
        p.setCategory("Indexing & Storage");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement the node splitting and leaf traversal logic of a **B+ Tree Index** of order `M`.\n\n" +
                "### Core Responsibilities:\n" +
                "- `insert(key, value)`: Inserts a key-value record into the appropriate leaf node. When a leaf exceeds `M - 1` keys, split it into two halves and push the median routing key upward.\n" +
                "- `search(key)`: Traverses internal routing nodes down to the target leaf and returns the associated value or `null` if absent.\n" +
                "- `rangeScan(startKey, endKey)`: Performs a sequential scan over the leaf sibling linked list returning all values within `[startKey, endKey]`.\n\n" +
                "### Invariants:\n" +
                "- All leaf nodes must reside at the exact same depth.\n" +
                "- Leaf node sibling pointers (`next`, `prev`) must remain consistent across splits.\n" +
                "- Keys within any node must remain strictly sorted."
        );
        p.setInvariants(Arrays.asList(
                "Order M: Internal node degree 3 <= M <= 128 (default: 4 for tests)",
                "All leaf pages must reside at identical depth",
                "Leaf page sibling linked-list pointers must remain consistent after splits",
                "Zero duplicate keys; updates overwrite existing key values"
        ));
        p.setTestHarnessCode("Order M = 4\nInserted keys: [10, 20, 30, 40, 50, 60, 70, 80]\nNode splits: 3\nRangeScan(25, 65): Found [30, 40, 50, 60] -> MATCHED\nResult: ACID_VERIFIED (PASSED)");
        p.setConstraints(Arrays.asList("3 <= order <= 128", "1 <= key <= 10^7", "Zero null keys permitted"));
        p.setTags(Arrays.asList("Database Internals", "Storage Engines", "B+ Tree", "Indexing"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.*;\n\n" +
                "public class BPlusTreeIndex<K extends Comparable<K>, V> {\n" +
                "    private final int order;\n" +
                "    // TODO: Declare Node, InternalNode, and LeafNode representations\n\n" +
                "    public BPlusTreeIndex(int order) {\n" +
                "        this.order = order;\n" +
                "    }\n\n" +
                "    public void insert(K key, V value) {\n" +
                "        // TODO: Implement B+ Tree insert with upward recursive node splitting\n" +
                "    }\n\n" +
                "    public V search(K key) {\n" +
                "        // TODO: Traverse internal routing nodes down to leaf and return value\n" +
                "        return null;\n" +
                "    }\n\n" +
                "    public List<V> rangeScan(K startKey, K endKey) {\n" +
                "        // TODO: Locate start leaf and traverse sibling linked list until endKey\n" +
                "        return new ArrayList<>();\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "from typing import Optional, List, Any\n\n" +
                "class BPlusTreeIndex:\n" +
                "    def __init__(self, order: int = 4):\n" +
                "        self.order = order\n" +
                "        # TODO: Initialize internal tree root representation\n\n" +
                "    def insert(self, key: Any, value: Any) -> None:\n" +
                "        # TODO: Implement B+ tree insertion with split handling\n" +
                "        pass\n\n" +
                "    def search(self, key: Any) -> Optional[Any]:\n" +
                "        # TODO: Search traversing internal routing nodes\n" +
                "        return None\n\n" +
                "    def range_scan(self, start_key: Any, end_key: Any) -> List[Any]:\n" +
                "        # TODO: Traverse leaf linked-list\n" +
                "        return []");
        templates.put("C++",
                "#include <vector>\n#include <algorithm>\n\ntemplate <typename K, typename V>\nclass BPlusTreeIndex {\nprivate:\n    int order;\n    // TODO: Define Node structure\npublic:\n    BPlusTreeIndex(int m = 4) : order(m) {}\n\n    void insert(K key, V value) {\n        // TODO: Implement B+ Tree insert\n    }\n\n    V* search(K key) {\n        // TODO: Implement search\n        return nullptr;\n    }\n\n    std::vector<V> rangeScan(K startKey, K endKey) {\n        // TODO: Implement leaf scan\n        return {};\n    }\n};");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "order = 4, operations = [insert(10..80), search(40)]", "Result: ACID_VERIFIED (PASSED)", true,
                "Point queries and upward leaf split verification."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "order = 4, operations = [rangeScan(25, 65)]", "Result: MATCHED (PASSED)", true,
                "Sequential leaf sibling linked-list traversal verification."
        ));
        return saved;
    }

    private Problem createDatabaseWalProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Write-Ahead Log (WAL) & ARIES Crash Recovery Engine");
        p.setSlug("wal-aries-crash-recovery-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.MEDIUM);
        p.setTrack(TrackType.DATABASE);
        p.setCategory("Durability & ACID");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement an append-only **Write-Ahead Logging (WAL)** engine with Crash Recovery based on the **ARIES** algorithm.\n\n" +
                "### Recovery Principles:\n" +
                "1. **Write-Ahead Rule**: Any modified buffer pool frame must be flushed to WAL on disk before transaction commit.\n" +
                "2. **Log Record Structure**: `{ lsn, txId, type: BEGIN | UPDATE | COMMIT | ABORT | CLR, key, oldVal, newVal }`.\n" +
                "3. **Recovery Phases**:\n" +
                "   - **Analysis Phase**: Reconstruct active transaction table and identify uncommitted transactions.\n" +
                "   - **Redo Phase**: Repeat history from smallest unwritten LSN to restore state.\n" +
                "   - **Undo Phase**: Roll back all uncommitted active transactions."
        );
        p.setInvariants(Arrays.asList(
                "Log Sequence Number (LSN) strictly monotonically increasing",
                "Idempotent REDO operations (safe to re-execute multiple times)",
                "Uncommitted transactions during crash MUST be fully rolled back (UNDO)",
                "Flushed WAL guarantees zero data loss on COMMITTED transactions"
        ));
        p.setTestHarnessCode("Simulation: Crash injected at LSN #45\n1. Analysis Phase: Found 1 uncommitted transaction\n2. Redo Phase: Replayed 14 operations from Checkpoint LSN #30\n3. Undo Phase: Rolled back uncommitted changes\nResult: ZERO_DATA_LOSS (PASSED)");
        p.setConstraints(Arrays.asList("1 <= txId <= 10^5", "LSN >= 1", "Append operations must be thread-safe"));
        p.setTags(Arrays.asList("Database Internals", "Storage Engines", "WAL", "ARIES", "Crash Recovery"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.*;\n\n" +
                "public class WriteAheadLogEngine {\n" +
                "    public enum RecordType { BEGIN, UPDATE, COMMIT, ABORT, CLR }\n\n" +
                "    public static class LogRecord {\n" +
                "        public final long lsn;\n" +
                "        public final int txId;\n" +
                "        public final RecordType type;\n" +
                "        public final String key;\n" +
                "        public final String oldVal;\n" +
                "        public final String newVal;\n\n" +
                "        public LogRecord(long lsn, int txId, RecordType type, String key, String oldVal, String newVal) {\n" +
                "            this.lsn = lsn;\n" +
                "            this.txId = txId;\n" +
                "            this.type = type;\n" +
                "            this.key = key;\n" +
                "            this.oldVal = oldVal;\n" +
                "            this.newVal = newVal;\n" +
                "        }\n" +
                "    }\n\n" +
                "    // TODO: Declare log buffer, page table, and recovery structures\n\n" +
                "    public WriteAheadLogEngine() {\n" +
                "        // TODO: Initialize engine state\n" +
                "    }\n\n" +
                "    public synchronized long appendLog(int txId, RecordType type, String key, String oldVal, String newVal) {\n" +
                "        // TODO: Assign monotonic LSN and append log record\n" +
                "        return 0L;\n" +
                "    }\n\n" +
                "    public synchronized void recoverAfterCrash() {\n" +
                "        // TODO: Execute Analysis, Redo, and Undo recovery phases\n" +
                "    }\n\n" +
                "    public synchronized String get(String key) {\n" +
                "        // TODO: Read consistent state\n" +
                "        return null;\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "class WriteAheadLogEngine:\n" +
                "    def __init__(self):\n" +
                "        # TODO: Initialize WAL log list and table storage\n" +
                "        pass\n\n" +
                "    def append_log(self, tx_id: int, op_type: str, key: str = None, old_val: str = None, new_val: str = None) -> int:\n" +
                "        # TODO: Assign monotonic LSN and append record\n" +
                "        return 0\n\n" +
                "    def recover_after_crash(self) -> None:\n" +
                "        # TODO: Replay committed redo, rollback uncommitted undo\n" +
                "        pass\n\n" +
                "    def get(self, key: str):\n" +
                "        # TODO: Read value\n" +
                "        return None");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "transactions = 8, crashAtLsn = 45", "Result: RECOVERY_SUCCESS (PASSED)", true,
                "Analysis and Redo phase idempotency verification."
        ));
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_2", saved.getId(),
                "transactions = 16, committed = 12, uncommitted = 4", "Result: ZERO_DATA_LOSS (PASSED)", true,
                "Undo phase rollback of uncommitted transactions."
        ));
        return saved;
    }

    private Problem createDatabaseBufferPoolProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Buffer Pool Manager with CLOCK Page Replacement");
        p.setSlug("buffer-pool-manager-clock-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.EASY);
        p.setTrack(TrackType.DATABASE);
        p.setCategory("Caching & In-Memory");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a **Buffer Pool Manager** with fixed capacity using the **CLOCK (Second Chance)** page replacement policy.\n\n" +
                "### Operations:\n" +
                "- `fetchPage(pageId)`: Pins and returns the frame containing `pageId`. If not in memory, evicts an unpinned frame using CLOCK hand and loads from disk.\n" +
                "- `unpinPage(pageId, isDirty)`: Decrements pin count. Marks dirty flag if modified.\n" +
                "- `flushPage(pageId)`: Flushes page data to disk and clears dirty bit."
        );
        p.setInvariants(Arrays.asList(
                "Frame count bounded strictly by pool capacity",
                "Pinned pages (pinCount > 0) cannot be evicted by the CLOCK hand",
                "Dirty pages must be flushed before eviction frame reallocation",
                "Thread-safe page frame latching"
        ));
        p.setTestHarnessCode("Pool Capacity: 10 frames\nPage Accesses: 5,000\nCLOCK Evictions: 340\nDirty Flushes: 120\nResult: ACID_VERIFIED (PASSED)");
        p.setConstraints(Arrays.asList("1 <= pool capacity <= 1000", "0 <= pinCount <= 64"));
        p.setTags(Arrays.asList("Database Internals", "Buffer Pool", "CLOCK", "Page Replacement"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.*;\n\n" +
                "public class BufferPoolManager {\n" +
                "    private final int poolSize;\n" +
                "    // TODO: Declare frame table, page directory, and CLOCK hand index\n\n" +
                "    public BufferPoolManager(int poolSize) {\n" +
                "        this.poolSize = poolSize;\n" +
                "    }\n\n" +
                "    public synchronized byte[] fetchPage(int pageId) {\n" +
                "        // TODO: Implement page fetch and CLOCK eviction\n" +
                "        return null;\n" +
                "    }\n\n" +
                "    public synchronized boolean unpinPage(int pageId, boolean isDirty) {\n" +
                "        // TODO: Decrement pin count and record dirty bit\n" +
                "        return false;\n" +
                "    }\n\n" +
                "    public synchronized boolean flushPage(int pageId) {\n" +
                "        // TODO: Flush page frame to disk\n" +
                "        return false;\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "class BufferPoolManager:\n" +
                "    def __init__(self, pool_size: int):\n" +
                "        self.pool_size = pool_size\n" +
                "        # TODO: Initialize frame table and CLOCK state\n\n" +
                "    def fetch_page(self, page_id: int):\n" +
                "        # TODO: Fetch page with CLOCK eviction\n" +
                "        return None\n\n" +
                "    def unpin_page(self, page_id: int, is_dirty: bool) -> bool:\n" +
                "        # TODO: Decrement pin count\n" +
                "        return False\n\n" +
                "    def flush_page(self, page_id: int) -> bool:\n" +
                "        # TODO: Flush dirty page\n" +
                "        return False");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "capacity = 5, operations = [fetch(1..5), unpin(1..3), fetch(6)]", "Result: ACID_VERIFIED (PASSED)", true,
                "CLOCK second-chance eviction verification."
        ));
        return saved;
    }

    private Problem createDatabaseLsmMemTableProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("LSM-Tree MemTable & SSTable Compaction Engine");
        p.setSlug("lsm-tree-memtable-compaction-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.HARD);
        p.setTrack(TrackType.DATABASE);
        p.setCategory("Storage Engines");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a **Log-Structured Merge-Tree (LSM-Tree)** storage engine featuring an in-memory **MemTable** and immutable **SSTable (Sorted String Table)** compaction.\n\n" +
                "### Engine Methods:\n" +
                "- `put(key, value)`: Writes key-value pair to MemTable. When MemTable reaches capacity, flushes to a sorted SSTable on Level 0.\n" +
                "- `get(key)`: Queries MemTable first, then searches SSTables from newest to oldest. Respects tombstone records.\n" +
                "- `delete(key)`: Writes a tombstone marker for `key`.\n" +
                "- `compact()`: Merges overlapping Level-0 SSTables into sorted, non-overlapping Level-1 runs."
        );
        p.setInvariants(Arrays.asList(
                "MemTable maintains sorted keys in-memory for O(log N) lookup",
                "SSTables on disk are immutable and sorted",
                "Tombstone records safely mask deleted keys across all tiers",
                "Compaction merges overlapping SSTables into sorted non-overlapping runs"
        ));
        p.setTestHarnessCode("MemTable Capacity: 50 records\nWrites: 1,000\nSSTables Created: 20\nCompaction Passes: 4\nResult: ACID_VERIFIED (PASSED)");
        p.setConstraints(Arrays.asList("1 <= key.length <= 64", "MemTable flush threshold: 50 records"));
        p.setTags(Arrays.asList("Database Internals", "Storage Engines", "LSM-Tree", "Compaction"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.*;\n\n" +
                "public class LSMTreeStorageEngine {\n" +
                "    private final int memTableThreshold;\n" +
                "    // TODO: Declare in-memory MemTable (e.g. TreeMap) and SSTable list\n\n" +
                "    public LSMTreeStorageEngine(int memTableThreshold) {\n" +
                "        this.memTableThreshold = memTableThreshold;\n" +
                "    }\n\n" +
                "    public synchronized void put(String key, String value) {\n" +
                "        // TODO: Insert into MemTable and flush to SSTable if threshold exceeded\n" +
                "    }\n\n" +
                "    public synchronized String get(String key) {\n" +
                "        // TODO: Search MemTable, then SSTables newest-to-oldest\n" +
                "        return null;\n" +
                "    }\n\n" +
                "    public synchronized void delete(String key) {\n" +
                "        // TODO: Write tombstone record\n" +
                "    }\n\n" +
                "    public synchronized void compact() {\n" +
                "        // TODO: Multi-way merge sorted SSTables\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "class LSMTreeStorageEngine:\n" +
                "    def __init__(self, memtable_threshold: int = 50):\n" +
                "        self.threshold = memtable_threshold\n" +
                "        # TODO: Initialize MemTable and SSTable storage\n\n" +
                "    def put(self, key: str, value: str) -> None:\n" +
                "        # TODO: Insert record\n" +
                "        pass\n\n" +
                "    def get(self, key: str):\n" +
                "        # TODO: Lookup record\n" +
                "        return None\n\n" +
                "    def delete(self, key: str) -> None:\n" +
                "        # TODO: Write tombstone\n" +
                "        pass\n\n" +
                "    def compact(self) -> None:\n" +
                "        # TODO: Merge SSTables\n" +
                "        pass");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "threshold = 50, writes = 200, deletes = 20", "Result: ACID_VERIFIED (PASSED)", true,
                "MemTable flush and tombstone masking verification."
        ));
        return saved;
    }

    private Problem createDatabaseTwoPhaseLockingProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Strict Two-Phase Locking (SS2PL) Concurrency Manager");
        p.setSlug("strict-two-phase-locking-ss2pl-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.MEDIUM);
        p.setTrack(TrackType.DATABASE);
        p.setCategory("Transaction Isolation");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a **Strict Two-Phase Locking (SS2PL / Rigorous 2PL)** Concurrency Manager to enforce serializable transaction isolation.\n\n" +
                "### Lock Protocol:\n" +
                "- **Shared Lock (S)**: Read permission. Multiple transactions may hold S-locks simultaneously.\n" +
                "- **Exclusive Lock (X)**: Write permission. Only one transaction may hold an X-lock, and no other transaction may hold S or X locks.\n" +
                "- **Rigorous Rule**: All locks acquired by transaction `txId` must be held until the transaction explicitly executes `commit(txId)` or `abort(txId)`."
        );
        p.setInvariants(Arrays.asList(
                "Multiple transactions may hold Shared locks concurrently",
                "Exclusive lock requires zero other lock holders (mutual exclusion)",
                "Rigorous 2PL: All acquired locks are held until transaction commit or abort",
                "Deadlock-free conflict resolution"
        ));
        p.setTestHarnessCode("Transactions: 32 concurrent workers\nShared Locks: 1,200\nExclusive Locks: 400\nDeadlocks: 0\nResult: ACID_VERIFIED (PASSED)");
        p.setConstraints(Arrays.asList("1 <= txId <= 10^5", "1 <= resourceId <= 10^4"));
        p.setTags(Arrays.asList("Database Internals", "Concurrency Control", "2PL", "ACID", "Transactions"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "import java.util.*;\n\n" +
                "public class StrictTwoPhaseLockingManager {\n" +
                "    // TODO: Declare lock tables and transaction state\n\n" +
                "    public StrictTwoPhaseLockingManager() {\n" +
                "        // TODO: Initialize concurrency state\n" +
                "    }\n\n" +
                "    public synchronized boolean acquireShared(int txId, int resourceId) {\n" +
                "        // TODO: Acquire Shared (Read) lock according to compatibility matrix\n" +
                "        return false;\n" +
                "    }\n\n" +
                "    public synchronized boolean acquireExclusive(int txId, int resourceId) {\n" +
                "        // TODO: Acquire Exclusive (Write) lock\n" +
                "        return false;\n" +
                "    }\n\n" +
                "    public synchronized void commit(int txId) {\n" +
                "        // TODO: Release all locks held by txId\n" +
                "    }\n\n" +
                "    public synchronized void abort(int txId) {\n" +
                "        // TODO: Roll back and release all locks held by txId\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "class StrictTwoPhaseLockingManager:\n" +
                "    def __init__(self):\n" +
                "        # TODO: Initialize lock tables\n" +
                "        pass\n\n" +
                "    def acquire_shared(self, tx_id: int, resource_id: int) -> bool:\n" +
                "        # TODO: Acquire S-lock\n" +
                "        return False\n\n" +
                "    def acquire_exclusive(self, tx_id: int, resource_id: int) -> bool:\n" +
                "        # TODO: Acquire X-lock\n" +
                "        return False\n\n" +
                "    def commit(self, tx_id: int) -> None:\n" +
                "        # TODO: Release all locks\n" +
                "        pass\n\n" +
                "    def abort(self, tx_id: int) -> None:\n" +
                "        # TODO: Release all locks\n" +
                "        pass");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "transactions = 16, contention = NORMAL", "Result: ACID_VERIFIED (PASSED)", true,
                "Shared and Exclusive lock compatibility verification."
        ));
        return saved;
    }

    private Problem createDatabaseQueryCostOptimizerProblem(String courseId, String documentId, String docTitle) {
        Problem p = new Problem();
        p.setTitle("Cost-Based Query Access Path Optimizer");
        p.setSlug("query-cost-optimizer-access-path-" + (System.currentTimeMillis() % 10000));
        p.setDifficulty(Difficulty.EASY);
        p.setTrack(TrackType.DATABASE);
        p.setCategory("Query Engine");
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(
                "Implement a **Cost-Based Query Optimizer** access path selector that chooses between a Sequential Table Scan (`SeqScan`) and an Index Scan (`IndexScan`).\n\n" +
                "### Cost Model Formulas:\n" +
                "- `matchingRows = totalRows * selectivityRatio`\n" +
                "- `seqScanCost = (totalPages * 1.0) + (totalRows * 0.01)`\n" +
                "- `indexScanCost = (indexTreeHeight * 4.0) + (matchingRows * 4.0) + (matchingRows * 0.01)`\n\n" +
                "### Decision Rule:\n" +
                "- Return `\"SEQUENTIAL_SCAN\"` if `seqScanCost <= indexScanCost`, else return `\"INDEX_SCAN\"`."
        );
        p.setInvariants(Arrays.asList(
                "Sequential scan cost = (totalPages * 1.0) + (totalRows * 0.01)",
                "Index scan cost = (indexTreeHeight * 4.0) + (matchingRows * 4.0) + (matchingRows * 0.01)",
                "Deterministic path selection choosing lower cost plan"
        ));
        p.setTestHarnessCode("Total Rows: 1,000,000, Pages: 10,000\nLow Selectivity (0.001) -> Selected: INDEX_SCAN (Cost 44.0 vs 20,000)\nHigh Selectivity (0.30) -> Selected: SEQUENTIAL_SCAN (Cost 20,000 vs 1,200,000)\nResult: ACID_VERIFIED (PASSED)");
        p.setConstraints(Arrays.asList("1 <= totalRows <= 10^9", "0.0 <= selectivityRatio <= 1.0"));
        p.setTags(Arrays.asList("Database Internals", "Query Optimizer", "Cost Model", "Execution Plans"));

        Map<String, String> templates = new HashMap<>();
        templates.put("Java",
                "public class QueryOptimizer {\n" +
                "    public static class PlanResult {\n" +
                "        public final String plan;\n" +
                "        public final double cost;\n\n" +
                "        public PlanResult(String plan, double cost) {\n" +
                "            this.plan = plan;\n" +
                "            this.cost = cost;\n" +
                "        }\n" +
                "    }\n\n" +
                "    public PlanResult chooseAccessPath(long totalRows, long totalPages, int treeHeight, double selectivity) {\n" +
                "        // TODO: Compute seqScanCost and indexScanCost according to cost formulas\n" +
                "        return new PlanResult(\"SEQUENTIAL_SCAN\", 0.0);\n" +
                "    }\n" +
                "}");
        templates.put("Python3",
                "class QueryOptimizer:\n" +
                "    def choose_access_path(self, total_rows: int, total_pages: int, tree_height: int, selectivity: float):\n" +
                "        # TODO: Calculate costs and select access path\n" +
                "        return \"SEQUENTIAL_SCAN\", 0.0");
        p.setStarterTemplates(templates);

        Problem saved = problemService.createProblem(p);
        testCaseService.addTestCase(saved.getId(), new TestCase(
                "tc_" + saved.getId() + "_1", saved.getId(),
                "totalRows = 1000000, totalPages = 10000, treeHeight = 3, selectivity = 0.001", "Result: ACID_VERIFIED (PASSED)", true,
                "Index scan preferred for low selectivity queries."
        ));
        return saved;
    }

    public static class ParsedMethod {
        public String returnType;
        public String methodName;
        public List<String[]> params = new ArrayList<>(); // [type, name]
    }

    public static ParsedMethod parseJavaMethod(String javaCode) {
        if (javaCode == null || javaCode.isBlank()) return null;
        Pattern p = Pattern.compile("public\\s+(?:static\\s+)?([\\w<>\\[\\]]+)\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)");
        Matcher m = p.matcher(javaCode);
        if (!m.find()) return null;

        ParsedMethod pm = new ParsedMethod();
        pm.returnType = m.group(1).trim();
        pm.methodName = m.group(2).trim();
        String rawParams = m.group(3).trim();
        if (!rawParams.isEmpty()) {
            String[] parts = rawParams.split(",");
            for (String part : parts) {
                String[] tokens = part.trim().split("\\s+");
                if (tokens.length >= 2) {
                    pm.params.add(new String[]{tokens[0].trim(), tokens[1].trim()});
                }
            }
        }
        return pm;
    }

    public static String mapJavaTypeToCpp(String jType, boolean isParam) {
        if (jType == null) return "int";
        return switch (jType) {
            case "int" -> "int";
            case "long" -> "long long";
            case "double" -> "double";
            case "float" -> "float";
            case "boolean" -> "bool";
            case "void" -> "void";
            case "String" -> isParam ? "string&" : "string";
            case "char" -> "char";
            case "char[]" -> isParam ? "vector<char>&" : "vector<char>";
            case "int[]" -> isParam ? "vector<int>&" : "vector<int>";
            case "int[][]" -> isParam ? "vector<vector<int>>&" : "vector<vector<int>>";
            case "long[]" -> isParam ? "vector<long long>&" : "vector<long long>";
            case "long[][]" -> isParam ? "vector<vector<long long>>&" : "vector<vector<long long>>";
            case "double[]" -> isParam ? "vector<double>&" : "vector<double>";
            case "boolean[]" -> isParam ? "vector<bool>&" : "vector<bool>";
            case "String[]" -> isParam ? "vector<string>&" : "vector<string>";
            case "List<Integer>" -> isParam ? "vector<int>&" : "vector<int>";
            case "List<List<Integer>>" -> isParam ? "vector<vector<int>>&" : "vector<vector<int>>";
            case "List<String>" -> isParam ? "vector<string>&" : "vector<string>";
            case "ListNode" -> "ListNode*";
            case "TreeNode" -> "TreeNode*";
            default -> isParam && !jType.contains("*") ? jType + "&" : jType;
        };
    }

    public static String mapJavaTypeToTs(String jType) {
        if (jType == null) return "any";
        return switch (jType) {
            case "int", "long", "double", "float" -> "number";
            case "boolean" -> "boolean";
            case "void" -> "void";
            case "String", "char" -> "string";
            case "char[]", "String[]" -> "string[]";
            case "int[]", "long[]", "double[]" -> "number[]";
            case "int[][]", "long[][]" -> "number[][]";
            case "boolean[]" -> "boolean[]";
            case "List<Integer>" -> "number[]";
            case "List<List<Integer>>" -> "number[][]";
            case "List<String>" -> "string[]";
            case "ListNode" -> "ListNode | null";
            case "TreeNode" -> "TreeNode | null";
            default -> "any";
        };
    }

    public static String mapJavaTypeToPy(String jType) {
        if (jType == null) return "Any";
        return switch (jType) {
            case "int", "long" -> "int";
            case "double", "float" -> "float";
            case "boolean" -> "bool";
            case "void" -> "None";
            case "String", "char" -> "str";
            case "char[]", "String[]" -> "List[str]";
            case "int[]", "long[]" -> "List[int]";
            case "int[][]", "long[][]" -> "List[List[int]]";
            case "double[]" -> "List[float]";
            case "boolean[]" -> "List[bool]";
            case "List<Integer>" -> "List[int]";
            case "List<List<Integer>>" -> "List[List[int]]";
            case "List<String>" -> "List[str]";
            case "ListNode" -> "Optional[ListNode]";
            case "TreeNode" -> "Optional[TreeNode]";
            default -> "Any";
        };
    }

    public static String getCppDefaultReturn(String cppRet) {
        if (cppRet == null) return "return 0;";
        if (cppRet.equals("void")) return "return;";
        if (cppRet.equals("bool")) return "return false;";
        if (cppRet.equals("double") || cppRet.equals("float")) return "return 0.0;";
        if (cppRet.equals("long long")) return "return 0LL;";
        if (cppRet.equals("string")) return "return \"\";";
        if (cppRet.contains("vector")) return "return {};";
        if (cppRet.contains("*")) return "return nullptr;";
        return "return 0;";
    }

    public static String getTsDefaultReturn(String tsRet) {
        if (tsRet == null) return "return 0;";
        if (tsRet.equals("void")) return "return;";
        if (tsRet.equals("boolean")) return "return false;";
        if (tsRet.equals("string")) return "return \"\";";
        if (tsRet.contains("[]")) return "return [];";
        if (tsRet.contains("null")) return "return null;";
        return "return 0;";
    }

    public static String getJsDefaultReturn(String jType) {
        if (jType == null) return "return 0;";
        if (jType.equals("void")) return "return;";
        if (jType.equals("boolean")) return "return false;";
        if (jType.equals("String")) return "return \"\";";
        if (jType.contains("[]") || jType.contains("List")) return "return [];";
        return "return 0;";
    }

    public static String getPyDefaultReturn(String pyRet) {
        if (pyRet == null || pyRet.equals("None")) return "pass";
        if (pyRet.equals("bool")) return "return False";
        if (pyRet.equals("float")) return "return 0.0";
        if (pyRet.equals("str")) return "return \"\"";
        if (pyRet.startsWith("List[")) return "return []";
        if (pyRet.startsWith("Optional[")) return "return None";
        return "return 0";
    }

    public static String getJavaDefaultReturn(String jType) {
        if (jType == null || jType.equals("void")) return "return;";
        if (jType.equals("boolean")) return "return false;";
        if (jType.equals("long")) return "return 0L;";
        if (jType.equals("double") || jType.equals("float")) return "return 0.0;";
        if (jType.equals("String")) return "return \"\";";
        if (jType.contains("[]")) {
            String base = jType.replace("[]", "");
            if (jType.contains("[][]")) return "return new " + base + "[0][0];";
            return "return new " + base + "[0];";
        }
        if (jType.contains("List")) return "return new ArrayList<>();";
        if (jType.contains("Set")) return "return new HashSet<>();";
        if (jType.contains("Map")) return "return new HashMap<>();";
        if (jType.equals("ListNode") || jType.equals("TreeNode")) return "return null;";
        return "return 0;";
    }

    public static boolean isGenericDummy(String tmpl) {
        if (tmpl == null || tmpl.isBlank()) return true;
        return tmpl.contains("int solve()") && tmpl.contains("return 0;");
    }

    public static String generatePythonTemplate(ParsedMethod pm) {
        StringBuilder sb = new StringBuilder();
        sb.append("class Solution:\n    def ").append(pm.methodName).append("(self");
        for (String[] param : pm.params) {
            sb.append(", ").append(param[1]).append(": ").append(mapJavaTypeToPy(param[0]));
        }
        String pyRet = mapJavaTypeToPy(pm.returnType);
        sb.append(") -> ").append(pyRet).append(":\n");
        sb.append("        # Write your solution here\n");
        sb.append("        ").append(getPyDefaultReturn(pyRet));
        return sb.toString();
    }

    public static String generateCppTemplate(ParsedMethod pm) {
        StringBuilder sb = new StringBuilder();
        sb.append("#include <vector>\n#include <string>\n#include <unordered_map>\n#include <algorithm>\n\n");
        sb.append("using namespace std;\n\n");
        sb.append("class Solution {\npublic:\n    ");
        String cppRet = mapJavaTypeToCpp(pm.returnType, false);
        sb.append(cppRet).append(" ").append(pm.methodName).append("(");
        for (int i = 0; i < pm.params.size(); i++) {
            String[] param = pm.params.get(i);
            String cppType = mapJavaTypeToCpp(param[0], true);
            sb.append(cppType).append(" ").append(param[1]);
            if (i < pm.params.size() - 1) sb.append(", ");
        }
        sb.append(") {\n        // Write your solution here\n        ");
        sb.append(getCppDefaultReturn(cppRet));
        sb.append("\n    }\n};");
        return sb.toString();
    }

    public static String generateTsTemplate(ParsedMethod pm) {
        StringBuilder sb = new StringBuilder();
        sb.append("function ").append(pm.methodName).append("(");
        for (int i = 0; i < pm.params.size(); i++) {
            String[] param = pm.params.get(i);
            String tsType = mapJavaTypeToTs(param[0]);
            sb.append(param[1]).append(": ").append(tsType);
            if (i < pm.params.size() - 1) sb.append(", ");
        }
        String tsRet = mapJavaTypeToTs(pm.returnType);
        sb.append("): ").append(tsRet).append(" {\n    // Write your solution here\n    ");
        sb.append(getTsDefaultReturn(tsRet));
        sb.append("\n};");
        return sb.toString();
    }

    public static String generateJsTemplate(ParsedMethod pm) {
        StringBuilder sb = new StringBuilder();
        sb.append("/**\n");
        for (String[] param : pm.params) {
            sb.append(" * @param {").append(mapJavaTypeToTs(param[0])).append("} ").append(param[1]).append("\n");
        }
        sb.append(" * @return {").append(mapJavaTypeToTs(pm.returnType)).append("}\n");
        sb.append(" */\n");
        sb.append("var ").append(pm.methodName).append(" = function(");
        for (int i = 0; i < pm.params.size(); i++) {
            sb.append(pm.params.get(i)[1]);
            if (i < pm.params.size() - 1) sb.append(", ");
        }
        sb.append(") {\n    // Write your solution here\n    ");
        sb.append(getJsDefaultReturn(pm.returnType));
        sb.append("\n};");
        return sb.toString();
    }

    public static String generateCppFromJs(String jsCode) {
        Pattern p = Pattern.compile("(?:var|function|let|const)\\s+([a-zA-Z0-9_]+)\\s*=\\s*(?:function)?\\s*\\(([^)]*)\\)");
        Matcher m = p.matcher(jsCode);
        if (!m.find()) {
            p = Pattern.compile("function\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)");
            m = p.matcher(jsCode);
        }
        if (m.find()) {
            String mName = m.group(1);
            String rawP = m.group(2).trim();
            StringBuilder params = new StringBuilder();
            if (!rawP.isEmpty()) {
                String[] parts = rawP.split(",");
                for (int i = 0; i < parts.length; i++) {
                    params.append("int ").append(parts[i].trim());
                    if (i < parts.length - 1) params.append(", ");
                }
            }
            return "#include <vector>\n#include <string>\n\nusing namespace std;\n\nclass Solution {\npublic:\n    int " + mName + "(" + params + ") {\n        // Write your solution here\n        return 0;\n    }\n};";
        }
        return "#include <vector>\n\nusing namespace std;\n\nclass Solution {\npublic:\n    int solve() {\n        return 0;\n    }\n};";
    }

    public static String generateTsFromJs(String jsCode) {
        Pattern p = Pattern.compile("(?:var|function|let|const)\\s+([a-zA-Z0-9_]+)\\s*=\\s*(?:function)?\\s*\\(([^)]*)\\)");
        Matcher m = p.matcher(jsCode);
        if (!m.find()) {
            p = Pattern.compile("function\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)");
            m = p.matcher(jsCode);
        }
        if (m.find()) {
            String mName = m.group(1);
            String rawP = m.group(2).trim();
            StringBuilder params = new StringBuilder();
            if (!rawP.isEmpty()) {
                String[] parts = rawP.split(",");
                for (int i = 0; i < parts.length; i++) {
                    params.append(parts[i].trim()).append(": any");
                    if (i < parts.length - 1) params.append(", ");
                }
            }
            return "function " + mName + "(" + params + "): any {\n    // Write your solution here\n    return 0;\n};";
        }
        return "function solve(): number {\n    return 0;\n};";
    }

    public static String generateJsFromTs(String tsCode) {
        return tsCode.replaceAll(":\\s*[a-zA-Z0-9_\\[\\]|\\s]+(?=[,)])", "")
                .replaceAll(":\\s*[a-zA-Z0-9_\\[\\]|\\s]+(?=\\s*\\{)", "");
    }

    public static String convertJavaClassToJs(String javaCode) {
        if (javaCode == null || !javaCode.contains("class ")) return null;

        Matcher mCls = Pattern.compile("(?:public\\s+)?class\\s+([A-Za-z0-9_]+)").matcher(javaCode);
        if (!mCls.find()) return null;
        String clsName = mCls.group(1);
        if (clsName.equals("Solution")) return null;

        StringBuilder sb = new StringBuilder();

        // Enums (e.g. LockMode, RecordType)
        Matcher mEnum = Pattern.compile("public\\s+enum\\s+([A-Za-z0-9_]+)\\s*\\{([^}]+)\\}").matcher(javaCode);
        while (mEnum.find()) {
            String enumName = mEnum.group(1);
            String[] vals = mEnum.group(2).split(",");
            sb.append("const ").append(enumName).append(" = {\n");
            for (int i = 0; i < vals.length; i++) {
                String v = vals[i].trim();
                if (!v.isEmpty()) {
                    sb.append("    ").append(v).append(": '").append(v).append("'");
                    if (i < vals.length - 1) sb.append(",");
                    sb.append("\n");
                }
            }
            sb.append("};\n\n");
        }

        // Inner classes (e.g. NodeRecord, EdgeRecord, LogRecord, Entry)
        Matcher mInner = Pattern.compile("public\\s+static\\s+class\\s+([A-Za-z0-9_]+)[^{]*\\{([\\s\\S]*?)\\n\\s{4}\\}").matcher(javaCode);
        while (mInner.find()) {
            String innerName = mInner.group(1);
            String innerBody = mInner.group(2);
            Matcher mInnerCtor = Pattern.compile("public\\s+" + innerName + "\\s*\\(([^)]*)\\)").matcher(innerBody);
            String ctorParams = "";
            if (mInnerCtor.find()) {
                String raw = mInnerCtor.group(1).trim();
                if (!raw.isEmpty()) {
                    String[] parts = raw.split(",");
                    List<String> pNames = new ArrayList<>();
                    for (String part : parts) {
                        String[] words = part.trim().split("\\s+");
                        if (words.length >= 2) pNames.add(words[words.length - 1]);
                    }
                    ctorParams = String.join(", ", pNames);
                }
            }
            sb.append("class ").append(innerName).append(" {\n");
            sb.append("    constructor(").append(ctorParams).append(") {\n");
            if (!ctorParams.isEmpty()) {
                for (String cp : ctorParams.split(", ")) {
                    sb.append("        this.").append(cp).append(" = ").append(cp).append(";\n");
                }
            }
            sb.append("    }\n}\n\n");
        }

        sb.append("class ").append(clsName).append(" {\n");

        // Constructor
        Matcher mCtor = Pattern.compile("public\\s+" + clsName + "\\s*\\(([^)]*)\\)").matcher(javaCode);
        String ctorParams = "";
        if (mCtor.find()) {
            String raw = mCtor.group(1).trim();
            if (!raw.isEmpty()) {
                String[] parts = raw.split(",");
                List<String> pNames = new ArrayList<>();
                for (String part : parts) {
                    String[] words = part.trim().split("\\s+");
                    if (words.length >= 2) pNames.add(words[words.length - 1]);
                }
                ctorParams = String.join(", ", pNames);
            }
        }
        sb.append("    constructor(").append(ctorParams).append(") {\n");
        sb.append("        // TODO: Initialize structures\n");
        sb.append("    }\n\n");

        // Methods
        Pattern mMethod = Pattern.compile("public\\s+(?:static\\s+)?([\\w<>\\[\\]]+)\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)");
        Matcher mM = mMethod.matcher(javaCode);
        while (mM.find()) {
            String retType = mM.group(1);
            String methodName = mM.group(2);
            String rawParams = mM.group(3).trim();
            if (methodName.equals(clsName)) continue;

            List<String> pNames = new ArrayList<>();
            if (!rawParams.isEmpty()) {
                for (String part : rawParams.split(",")) {
                    String[] words = part.trim().split("\\s+");
                    if (words.length >= 2) pNames.add(words[words.length - 1]);
                }
            }
            String paramsStr = String.join(", ", pNames);
            String defRet = getJsDefaultReturn(retType);

            sb.append("    ").append(methodName).append("(").append(paramsStr).append(") {\n");
            sb.append("        // TODO: Implement ").append(methodName).append("\n");
            sb.append("        ").append(defRet).append("\n");
            sb.append("    }\n\n");
        }

        sb.append("}");
        return sb.toString();
    }

    public static String convertJavaClassToTs(String javaCode) {
        if (javaCode == null || !javaCode.contains("class ")) return null;

        Matcher mCls = Pattern.compile("(?:public\\s+)?class\\s+([A-Za-z0-9_]+)").matcher(javaCode);
        if (!mCls.find()) return null;
        String clsName = mCls.group(1);
        if (clsName.equals("Solution")) return null;

        StringBuilder sb = new StringBuilder();

        // Enums (e.g. LockMode, RecordType)
        Matcher mEnum = Pattern.compile("public\\s+enum\\s+([A-Za-z0-9_]+)\\s*\\{([^}]+)\\}").matcher(javaCode);
        while (mEnum.find()) {
            String enumName = mEnum.group(1);
            String[] vals = mEnum.group(2).split(",");
            sb.append("export enum ").append(enumName).append(" {\n");
            for (int i = 0; i < vals.length; i++) {
                String v = vals[i].trim();
                if (!v.isEmpty()) {
                    sb.append("    ").append(v).append(" = '").append(v).append("'");
                    if (i < vals.length - 1) sb.append(",");
                    sb.append("\n");
                }
            }
            sb.append("}\n\n");
        }

        // Inner classes (e.g. NodeRecord, EdgeRecord, LogRecord, Entry, Task)
        Matcher mInner = Pattern.compile("public\\s+static\\s+class\\s+([A-Za-z0-9_]+)[^{]*\\{([\\s\\S]*?)\\n\\s{4}\\}").matcher(javaCode);
        while (mInner.find()) {
            String innerName = mInner.group(1);
            String innerBody = mInner.group(2);
            Matcher mInnerCtor = Pattern.compile("public\\s+" + innerName + "\\s*\\(([^)]*)\\)").matcher(innerBody);
            String ctorParams = "";
            if (mInnerCtor.find()) {
                String raw = mInnerCtor.group(1).trim();
                if (!raw.isEmpty()) {
                    String[] parts = raw.split(",");
                    List<String> pList = new ArrayList<>();
                    for (String part : parts) {
                        String[] words = part.trim().split("\\s+");
                        if (words.length >= 2) {
                            String pType = mapJavaTypeToTs(words[0]);
                            String pName = words[words.length - 1];
                            pList.add(pName + ": " + pType);
                        }
                    }
                    ctorParams = String.join(", ", pList);
                }
            }
            sb.append("class ").append(innerName).append(" {\n");
            sb.append("    constructor(").append(ctorParams).append(") {\n");
            if (!ctorParams.isEmpty()) {
                for (String cp : ctorParams.split(", ")) {
                    String pName = cp.split(":")[0].trim();
                    sb.append("        this.").append(pName).append(" = ").append(pName).append(";\n");
                }
            }
            sb.append("    }\n}\n\n");
        }

        sb.append("class ").append(clsName).append(" {\n");

        // Constructor
        Matcher mCtor = Pattern.compile("public\\s+" + clsName + "\\s*\\(([^)]*)\\)").matcher(javaCode);
        String ctorParams = "";
        if (mCtor.find()) {
            String raw = mCtor.group(1).trim();
            if (!raw.isEmpty()) {
                String[] parts = raw.split(",");
                List<String> pList = new ArrayList<>();
                for (String part : parts) {
                    String[] words = part.trim().split("\\s+");
                    if (words.length >= 2) {
                        String pType = mapJavaTypeToTs(words[0]);
                        String pName = words[words.length - 1];
                        pList.add(pName + ": " + pType);
                    }
                }
                ctorParams = String.join(", ", pList);
            }
        }
        sb.append("    constructor(").append(ctorParams).append(") {\n");
        sb.append("        // TODO: Initialize concurrency structures\n");
        sb.append("    }\n\n");

        // Methods
        Pattern mMethod = Pattern.compile("public\\s+(?:static\\s+)?([\\w<>\\[\\]]+)\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)");
        Matcher mM = mMethod.matcher(javaCode);
        while (mM.find()) {
            String retType = mM.group(1);
            String methodName = mM.group(2);
            String rawParams = mM.group(3).trim();
            if (methodName.equals(clsName)) continue;

            List<String> pList = new ArrayList<>();
            if (!rawParams.isEmpty()) {
                for (String part : rawParams.split(",")) {
                    String[] words = part.trim().split("\\s+");
                    if (words.length >= 2) {
                        String pType = mapJavaTypeToTs(words[0]);
                        String pName = words[words.length - 1];
                        pList.add(pName + ": " + pType);
                    }
                }
            }
            String paramsStr = String.join(", ", pList);
            String tsRet = mapJavaTypeToTs(retType);
            String defRet = getTsDefaultReturn(tsRet);

            sb.append("    ").append(methodName).append("(").append(paramsStr).append("): ").append(tsRet).append(" {\n");
            sb.append("        // TODO: Implement ").append(methodName).append("\n");
            sb.append("        ").append(defRet).append("\n");
            sb.append("    }\n\n");
        }

        sb.append("}");
        return sb.toString();
    }

    private static void populateTrackFallbackTemplates(Map<String, String> templates, TrackType trackType, String clsName) {
        if (trackType == TrackType.SYSTEMS || trackType == TrackType.DATABASE || trackType == TrackType.SYS_DESIGN) {
            String todo = switch (trackType) {
                case SYSTEMS -> "// TODO: Implement thread-safe synchronization";
                case DATABASE -> "// TODO: Implement storage engine logic";
                default -> "// TODO: Implement LLD component logic";
            };
            String pyTodo = todo.replaceFirst("^//", "#");
            templates.put("Java", "public class " + clsName + " {\n    public " + clsName + "() {\n        " + todo + "\n    }\n\n    public boolean execute() {\n        " + todo + "\n        return false;\n    }\n}");
            templates.put("Python3", (trackType == TrackType.SYSTEMS ? "import threading\n\n" : "")
                    + "class " + clsName + ":\n    def __init__(self):\n        " + pyTodo + "\n        pass\n\n    def execute(self) -> bool:\n        " + pyTodo + "\n        return False");
            templates.put("C++", (trackType == TrackType.SYSTEMS ? "#include <mutex>\n#include <condition_variable>\n\n" : "#include <vector>\n\n")
                    + "class " + clsName + " {\npublic:\n    " + clsName + "() {\n        " + todo + "\n    }\n\n    bool execute() {\n        " + todo + "\n        return false;\n    }\n};");
            templates.put("TypeScript", "class " + clsName + " {\n    constructor() {\n        " + todo + "\n    }\n\n    execute(): boolean {\n        " + todo + "\n        return false;\n    }\n}");
            templates.put("JavaScript", "class " + clsName + " {\n    constructor() {\n        " + todo + "\n    }\n\n    execute() {\n        " + todo + "\n        return false;\n    }\n}");
            return;
        }
        if (trackType == TrackType.SDK) {
            String clientName = clsName.endsWith("Client") ? clsName : clsName + "Client";
            templates.put("TypeScript", "export interface ClientConfig {\n    baseUrl: string;\n    getToken?: () => string | null;\n}\n\nexport class " + clientName + " {\n    private readonly baseUrl: string;\n\n    constructor(config: ClientConfig) {\n        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');\n    }\n\n    async request<T>(path: string): Promise<T> {\n        // TODO: Implement HTTP transport, auth headers, and status error mapping\n        void path;\n        return undefined as T;\n    }\n}");
            templates.put("JavaScript", "export class " + clientName + " {\n    constructor(config) {\n        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');\n    }\n\n    async request(path) {\n        // TODO: Implement HTTP transport, auth headers, and status error mapping\n        return undefined;\n    }\n}");
            return;
        }
        templates.put("Java", "class Solution {\n    public int computeResult() {\n        // Write your solution here\n        return 0;\n    }\n}");
        templates.put("Python3", "class Solution:\n    def computeResult(self) -> int:\n        # Write your solution here\n        return 0");
    }

    private static String fillEmptyMethodBody(String code, String bodyIndent, String closingIndent, String defRet) {
        String replacement = Matcher.quoteReplacement(
                "{\n" + bodyIndent + "// Write your solution here\n" + bodyIndent + defRet + "\n" + closingIndent + "}");
        return code.replaceAll("(?s)\\{\\s*\\}", replacement);
    }

    private static String convertJavaClassToPython(String javaCode) {
        if (javaCode == null || !javaCode.contains("class ")) return null;
        Matcher mCls = Pattern.compile("(?:public\\s+)?class\\s+([A-Za-z0-9_]+)").matcher(javaCode);
        if (!mCls.find()) return null;
        String clsName = mCls.group(1);
        if ("Solution".equals(clsName)) return null;

        StringBuilder sb = new StringBuilder();
        sb.append("class ").append(clsName).append(":\n");

        Matcher mCtor = Pattern.compile("public\\s+" + Pattern.quote(clsName) + "\\s*\\(([^)]*)\\)").matcher(javaCode);
        List<String> ctorParams = new ArrayList<>();
        if (mCtor.find() && !mCtor.group(1).trim().isEmpty()) {
            for (String part : mCtor.group(1).split(",")) {
                String[] words = part.trim().split("\\s+");
                if (words.length >= 2) {
                    ctorParams.add(words[words.length - 1] + ": " + mapJavaTypeToPy(words[0]));
                }
            }
        }
        sb.append("    def __init__(self").append(ctorParams.isEmpty() ? "" : ", " + String.join(", ", ctorParams)).append("):\n");
        sb.append("        # TODO: Initialize state\n");
        sb.append("        pass\n");

        Matcher mM = Pattern.compile("public\\s+(?:static\\s+)?([\\w<>\\[\\]]+)\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)").matcher(javaCode);
        while (mM.find()) {
            String retType = mM.group(1);
            String methodName = mM.group(2);
            if (methodName.equals(clsName)) continue;
            List<String> pList = new ArrayList<>();
            String rawParams = mM.group(3).trim();
            if (!rawParams.isEmpty()) {
                for (String part : rawParams.split(",")) {
                    String[] words = part.trim().split("\\s+");
                    if (words.length >= 2) {
                        pList.add(words[words.length - 1] + ": " + mapJavaTypeToPy(words[0]));
                    }
                }
            }
            String pyRet = mapJavaTypeToPy(retType);
            sb.append("\n    def ").append(methodName).append("(self")
                    .append(pList.isEmpty() ? "" : ", " + String.join(", ", pList))
                    .append(") -> ").append(pyRet).append(":\n");
            sb.append("        # TODO: Implement ").append(methodName).append("\n");
            sb.append("        ").append(getPyDefaultReturn(pyRet)).append("\n");
        }
        return sb.toString();
    }

    private static String convertJavaClassToCpp(String javaCode) {
        if (javaCode == null || !javaCode.contains("class ")) return null;
        Matcher mCls = Pattern.compile("(?:public\\s+)?class\\s+([A-Za-z0-9_]+)").matcher(javaCode);
        if (!mCls.find()) return null;
        String clsName = mCls.group(1);
        if ("Solution".equals(clsName)) return null;

        StringBuilder sb = new StringBuilder();
        sb.append("#include <vector>\n#include <string>\n#include <unordered_map>\n\nusing namespace std;\n\n");
        sb.append("class ").append(clsName).append(" {\npublic:\n");

        Matcher mCtor = Pattern.compile("public\\s+" + Pattern.quote(clsName) + "\\s*\\(([^)]*)\\)").matcher(javaCode);
        List<String> ctorParams = new ArrayList<>();
        if (mCtor.find() && !mCtor.group(1).trim().isEmpty()) {
            for (String part : mCtor.group(1).split(",")) {
                String[] words = part.trim().split("\\s+");
                if (words.length >= 2) {
                    ctorParams.add(mapJavaTypeToCpp(words[0], true) + " " + words[words.length - 1]);
                }
            }
        }
        sb.append("    ").append(clsName).append("(").append(String.join(", ", ctorParams)).append(") {\n");
        sb.append("        // TODO: Initialize state\n");
        sb.append("    }\n");

        Matcher mM = Pattern.compile("public\\s+(?:static\\s+)?([\\w<>\\[\\]]+)\\s+([a-zA-Z0-9_]+)\\s*\\(([^)]*)\\)").matcher(javaCode);
        while (mM.find()) {
            String retType = mM.group(1);
            String methodName = mM.group(2);
            if (methodName.equals(clsName)) continue;
            List<String> pList = new ArrayList<>();
            String rawParams = mM.group(3).trim();
            if (!rawParams.isEmpty()) {
                for (String part : rawParams.split(",")) {
                    String[] words = part.trim().split("\\s+");
                    if (words.length >= 2) {
                        pList.add(mapJavaTypeToCpp(words[0], true) + " " + words[words.length - 1]);
                    }
                }
            }
            String cppRet = mapJavaTypeToCpp(retType, false);
            sb.append("\n    ").append(cppRet).append(" ").append(methodName)
                    .append("(").append(String.join(", ", pList)).append(") {\n");
            sb.append("        // TODO: Implement ").append(methodName).append("\n");
            sb.append("        ").append(getCppDefaultReturn(cppRet)).append("\n");
            sb.append("    }\n");
        }
        sb.append("};");
        return sb.toString();
    }

    public static void ensureAllStarterTemplates(Map<String, String> templates) {
        if (templates == null) return;

        CodeTemplateFormatter.normalizeMap(templates);

        String javaTmpl = templates.get("Java");
        String jsTmpl = templates.get("JavaScript");
        boolean isDesignClass = javaTmpl != null && javaTmpl.contains("class ") && !javaTmpl.contains("class Solution");

        // If Java defines an engine / concurrency class (and not generic Solution), ensure 5-language class templates
        if (isDesignClass) {
            boolean jsNeedsUpgrade = jsTmpl == null || jsTmpl.isBlank() || isGenericDummy(jsTmpl) || jsTmpl.contains("storage structures");
            if (jsNeedsUpgrade) {
                String classJs = convertJavaClassToJs(javaTmpl);
                if (classJs != null) {
                    templates.put("JavaScript", classJs);
                    jsTmpl = classJs;
                }
            }
            String tsTmpl = templates.get("TypeScript");
            boolean tsNeedsUpgrade = tsTmpl == null || tsTmpl.isBlank() || isGenericDummy(tsTmpl) || tsTmpl.contains("storage structures");
            if (tsNeedsUpgrade) {
                String classTs = convertJavaClassToTs(javaTmpl);
                if (classTs != null) {
                    templates.put("TypeScript", classTs);
                }
            }
            String cppTmpl = templates.get("C++");
            if (cppTmpl == null || isGenericDummy(cppTmpl)) {
                String classCpp = convertJavaClassToCpp(javaTmpl);
                if (classCpp != null) {
                    templates.put("C++", classCpp);
                }
            }
            String pyTmpl = templates.get("Python3");
            if (pyTmpl == null || isGenericDummy(pyTmpl)) {
                String classPy = convertJavaClassToPython(javaTmpl);
                if (classPy != null) {
                    templates.put("Python3", classPy);
                }
            }
            CodeTemplateFormatter.normalizeMap(templates);
            return;
        }

        ParsedMethod parsed = parseJavaMethod(javaTmpl);

        // Ensure Java has a valid default return statement if empty
        if (javaTmpl != null && parsed != null && !javaTmpl.contains("return ") && !"void".equalsIgnoreCase(parsed.returnType)) {
            String fixedJava = fillEmptyMethodBody(javaTmpl, "        ", "    ", getJavaDefaultReturn(parsed.returnType));
            if (!fixedJava.equals(javaTmpl)) {
                templates.put("Java", fixedJava);
                javaTmpl = fixedJava;
            }
        }

        // 1. Ensure Python3
        String pyTmpl = templates.get("Python3");
        if (pyTmpl == null || pyTmpl.isBlank() || (isGenericDummy(pyTmpl) && parsed != null)) {
            if (parsed != null) {
                templates.put("Python3", generatePythonTemplate(parsed));
            }
        }

        // 2. Ensure C++
        String cppTmpl = templates.get("C++");
        if (cppTmpl == null || isGenericDummy(cppTmpl)) {
            if (parsed != null) {
                templates.put("C++", generateCppTemplate(parsed));
            } else if (jsTmpl != null && !jsTmpl.contains("class ")) {
                templates.put("C++", generateCppFromJs(jsTmpl));
            }
        } else if (parsed != null && !cppTmpl.contains("return ") && !"void".equalsIgnoreCase(parsed.returnType)) {
            String cppRet = mapJavaTypeToCpp(parsed.returnType, false);
            String fixedCpp = fillEmptyMethodBody(cppTmpl, "        ", "    ", getCppDefaultReturn(cppRet));
            if (!fixedCpp.equals(cppTmpl)) {
                templates.put("C++", fixedCpp);
            }
        }

        // 3. Ensure TypeScript
        String tsTmpl = templates.get("TypeScript");
        if (tsTmpl == null || isGenericDummy(tsTmpl)) {
            if (parsed != null) {
                templates.put("TypeScript", generateTsTemplate(parsed));
            } else if (jsTmpl != null) {
                templates.put("TypeScript", generateTsFromJs(jsTmpl));
            }
        } else if (parsed != null && !tsTmpl.contains("return ") && !"void".equalsIgnoreCase(parsed.returnType)) {
            String tsRet = mapJavaTypeToTs(parsed.returnType);
            String fixedTs = fillEmptyMethodBody(tsTmpl, "    ", "", getTsDefaultReturn(tsRet));
            if (!fixedTs.equals(tsTmpl)) {
                templates.put("TypeScript", fixedTs);
            }
        }

        // 4. Ensure JavaScript
        if (jsTmpl == null || isGenericDummy(jsTmpl)) {
            if (parsed != null) {
                templates.put("JavaScript", generateJsTemplate(parsed));
            } else if (templates.get("TypeScript") != null) {
                templates.put("JavaScript", generateJsFromTs(templates.get("TypeScript")));
            }
        } else if (parsed != null && !jsTmpl.contains("return ") && !"void".equalsIgnoreCase(parsed.returnType)) {
            String fixedJs = fillEmptyMethodBody(jsTmpl, "    ", "", getJsDefaultReturn(parsed.returnType));
            if (!fixedJs.equals(jsTmpl)) {
                templates.put("JavaScript", fixedJs);
            }
        }

        CodeTemplateFormatter.normalizeMap(templates);
    }

    /**
     * Regenerates and verifies test cases alone for an existing problem using Groq AI.
     * Rigorously validates parameter names, types, problem constraints, and canonical expected outputs.
     */
    public List<TestCase> regenerateTestCasesForProblem(String problemId) {
        Problem problem = problemService.getProblemById(problemId);
        if (problem == null) {
            throw new NoSuchElementException("Problem not found with id: " + problemId);
        }

        log.info("Regenerating test cases for problem: '{}' ({}) with AI verification...", problem.getTitle(), problemId);

        String prompt = buildTestCaseRegenerationPrompt(problem);
        LabTrackPlugin.RegeneratedSuite regeneratedSuite = null;

        if (groqApiKey != null && !groqApiKey.isBlank()) {
            try {
                regeneratedSuite = invokeGroqForTestCases(problem, groqModel, prompt);
            } catch (Exception e1) {
                log.warn("Groq primary model {} failed testcase regeneration: {}. Retrying with backup model {}",
                        groqModel, e1.getMessage(), groqBackupModel);
                try {
                    regeneratedSuite = invokeGroqForTestCases(problem, groqBackupModel, prompt);
                } catch (Exception e2) {
                    log.warn("Groq backup model {} also failed testcase regeneration: {}", groqBackupModel, e2.getMessage());
                }
            }
        }

        if (regeneratedSuite != null && !regeneratedSuite.testCases().isEmpty()) {
            return applyRegeneratedSuite(problem, regeneratedSuite);
        }

        // Heuristic fallback if Groq is offline
        List<TestCase> fallbackCases = generateHeuristicTestCases(problem);
        if (!fallbackCases.isEmpty()) {
            testCaseService.deleteAllTestCasesForProblem(problemId);
            List<TestCase> saved = new ArrayList<>();
            for (TestCase tc : fallbackCases) {
                saved.add(testCaseService.addTestCase(problemId, tc));
            }
            return saved;
        }

        return testCaseService.getTestCasesByProblemId(problemId);
    }

    List<TestCase> applyRegeneratedSuite(Problem problem, LabTrackPlugin.RegeneratedSuite suite) {
        if (suite.updatedHarnessCode() != null && !suite.updatedHarnessCode().isBlank()) {
            Problem patch = new Problem();
            patch.setTrack(null);
            patch.setTestHarnessCode(suite.updatedHarnessCode());
            problemService.updateProblem(problem.getId(), patch);
        }
        testCaseService.deleteAllTestCasesForProblem(problem.getId());
        List<TestCase> saved = new ArrayList<>();
        for (TestCase tc : suite.testCases()) {
            saved.add(testCaseService.addTestCase(problem.getId(), tc));
        }
        log.info("Successfully regenerated and saved {} verified test cases for problem '{}'", saved.size(), problem.getTitle());
        return saved;
    }

    String buildTestCaseRegenerationPrompt(Problem problem) {
        if (problem.getTrack() != null) {
            LabTrackPlugin plugin = trackPlugins.get(problem.getTrack());
            if (plugin != null) {
                String pluginPrompt = plugin.buildTestRegenerationPrompt(problem);
                if (pluginPrompt != null && !pluginPrompt.isBlank()) return pluginPrompt;
            }
        }
        if (problem.getTrack() == TrackType.SDK) {
            return buildSdkRegenerationPrompt(problem);
        }
        StringBuilder sb = new StringBuilder();
        sb.append("You are a Principal Software Verification & Testing Engineer specializing in Data Structures, Algorithms, and LeetCode problem test suites.\n");
        sb.append("Your mission is to generate a pristine, 100% mathematically and logically ACCURATE test suite for the problem below.\n\n");

        sb.append("### PROBLEM DETAILS:\n");
        sb.append("Title: ").append(problem.getTitle()).append("\n");
        sb.append("Difficulty: ").append(problem.getDifficulty()).append("\n");
        sb.append("Description:\n").append(problem.getDescription()).append("\n\n");

        if (problem.getConstraints() != null && !problem.getConstraints().isEmpty()) {
            sb.append("Constraints:\n");
            for (String c : problem.getConstraints()) {
                sb.append("- ").append(c).append("\n");
            }
            sb.append("\n");
        }

        if (problem.getStarterTemplates() != null && !problem.getStarterTemplates().isEmpty()) {
            sb.append("Function Signatures / Starter Templates:\n");
            if (problem.getStarterTemplates().containsKey("Java")) {
                sb.append("Java:\n```java\n").append(problem.getStarterTemplates().get("Java")).append("\n```\n");
            }
            String pyTemplate = problem.getStarterTemplates().getOrDefault("Python3", problem.getStarterTemplates().get("Python"));
            if (pyTemplate != null) {
                sb.append("Python3:\n```python\n").append(pyTemplate).append("\n```\n");
            }
            sb.append("\n");
        }

        sb.append("""
                ### CRITICAL ACCURACY & COMPLIANCE RULES:
                1. EXACT PARAMETER NAMES & FORMAT:
                   Look at the provided function signatures. The `input` string for each testcase MUST explicitly name each parameter matching the function arguments in the starter code.
                   - For multiple arguments: separate with commas, e.g. `nums = [2, 7, 11, 15], target = 9` or `grid = [[1, 3], [1, 5]], k = 2`
                   - For strings: e.g. `s = "anagram", t = "nagaram"`
                   - For single arguments: e.g. `s = "()[]{}"` or `n = 5`

                2. 100% ACCURATE EXPECTED OUTPUT (STEP-BY-STEP SIMULATION):
                   You MUST simulate the canonical optimal algorithm mentally or trace it step-by-step.
                   Ensure the `expectedOutput` matches the exact return type:
                   - boolean: true or false
                   - integer: e.g. 6
                   - array: e.g. [0, 1]
                   - string: e.g. "aa"
                   There must be ZERO calculation mistakes or hallucinations.

                3. STRICT CONSTRAINT COMPLIANCE:
                   Every test case must satisfy the problem's constraints (within bounds, valid types).

                4. TEST SUITE COMPOSITION (Generate 5 to 6 testcases total):
                   - Exactly 2 or 3 SAMPLE test cases (isSample = true): simple, clear, matching the problem description examples with an intuitive `explanation`.
                   - Exactly 3 HIDDEN test cases (isSample = false): covering edge cases (minimum valid input, maximum valid input, single-element or empty inputs if allowed, all equal values, negative values if allowed, or alternating patterns).

                Return STRICT JSON ONLY with this exact structure:
                {
                  "testCases": [
                    {
                      "input": "nums = [2, 7, 11, 15], target = 9",
                      "expectedOutput": "[0, 1]",
                      "isSample": true,
                      "explanation": "Because nums[0] + nums[1] == 9, we return [0, 1]."
                    }
                  ]
                }
                """);

        return sb.toString();
    }

    private static String buildSdkRegenerationPrompt(Problem problem) {
        String tsStarter = problem.getStarterTemplates() != null
                ? problem.getStarterTemplates().getOrDefault("TypeScript", "")
                : "";
        return """
                You are a Principal Verification Engineer writing executable JSON contract cases for TypeScript SDK labs.

                Title: %s
                Difficulty: %s
                Description:
                %s

                TypeScript Starter:
                ```ts
                %s
                ```

                Return STRICT JSON ONLY with 5 to 6 runnable JSON contract cases matching SdkEngineeringJudge:
                {
                  "testCases": [
                    {
                      "input": "{\\"method\\":\\"request\\",\\"args\\":[\\"/v1/items\\"],\\"token\\":\\"tok_1\\",\\"mockResponse\\":{\\"status\\":200,\\"body\\":{\\"ok\\":true}},\\"expect\\":{\\"method\\":\\"GET\\",\\"urlContains\\":\\"/v1/items\\",\\"header\\":{\\"Authorization\\":\\"Bearer tok_1\\"},\\"result\\":{\\"ok\\":true}}}",
                      "expectedOutput": "{\\"ok\\":true}",
                      "isSample": true,
                      "explanation": "Verifies baseline request contract."
                    }
                  ]
                }
                """.formatted(problem.getTitle(), problem.getDifficulty(), problem.getDescription(), tsStarter);
    }

    private LabTrackPlugin.RegeneratedSuite invokeGroqForTestCases(Problem problem, String model, String prompt) throws Exception {
        ObjectNode reqBody = objectMapper.createObjectNode();
        reqBody.put("model", model);
        reqBody.put("temperature", 0.1);
        reqBody.put("max_tokens", 3500);

        ObjectNode responseFormat = reqBody.putObject("response_format");
        responseFormat.put("type", "json_object");

        ArrayNode messages = reqBody.putArray("messages");
        ObjectNode userMsg = messages.addObject();
        userMsg.put("role", "user");
        userMsg.put("content", prompt);

        String requestJson = objectMapper.writeValueAsString(reqBody);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(groqApiUrl))
                .timeout(Duration.ofSeconds(Math.max(30, groqTimeoutSeconds)))
                .header("Authorization", "Bearer " + groqApiKey.trim())
                .header("Content-Type", "application/json")
                .header("User-Agent", "BuildStackLab/1.0")
                .POST(HttpRequest.BodyPublishers.ofString(requestJson, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));

        if (response.statusCode() != 200) {
            throw new RuntimeException("Groq API returned HTTP " + response.statusCode() + ": " + response.body());
        }

        JsonNode responseJson = objectMapper.readTree(response.body());
        JsonNode choices = responseJson.get("choices");
        if (choices == null || !choices.isArray() || choices.isEmpty()) {
            throw new RuntimeException("Groq API returned no choices in response");
        }

        String contentText = choices.get(0).path("message").path("content").asText();
        String jsonStr = extractJsonBlock(contentText);
        boolean allowHarnessUpdate = problem.getTrack() != null && trackPlugins.containsKey(problem.getTrack());
        return LabTrackPlugin.parseJsonTestSuite(problem, jsonStr, objectMapper, allowHarnessUpdate, nodeHarnessRunner);
    }

    private List<TestCase> generateHeuristicTestCases(Problem problem) {
        List<TestCase> existing = testCaseService.getTestCasesByProblemId(problem.getId());
        if (existing != null && !existing.isEmpty()) {
            return existing;
        }
        if (problem.getTrack() != null) {
            LabTrackPlugin plugin = trackPlugins.get(problem.getTrack());
            if (plugin != null) {
                return plugin.regenerateTestCasesOffline(problem);
            }
        }
        if (problem.getTrack() == TrackType.SDK) {
            return SdkEngineeringJudge.createDefaultSdkSuite(problem);
        }
        List<TestCase> list = new ArrayList<>();
        list.add(new TestCase("tc_" + problem.getId() + "_1", problem.getId(), "nums = [1, 2, 3]", "6", true, "Sample test scenario 1"));
        list.add(new TestCase("tc_" + problem.getId() + "_2", problem.getId(), "nums = [4, 5, 6]", "15", true, "Sample test scenario 2"));
        list.add(new TestCase("tc_" + problem.getId() + "_3", problem.getId(), "nums = [0]", "0", false, "Edge test scenario 3"));
        return list;
    }
}
