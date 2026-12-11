package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

@Service
public class AiProblemGeneratorService {

    private static final Logger log = LoggerFactory.getLogger(AiProblemGeneratorService.class);

    private record TrackDefaults(
            String promptResource,
            String easyTierHint,
            String mediumTierHint,
            String hardTierHint,
            String superHardTierHint,
            String titlePrefix,
            String category,
            List<String> invariants,
            List<String> constraints,
            List<String> tags,
            String defaultHarness,
            Function<String, List<TestCase>> defaultTestCaseFactory
    ) {}

    private static final Map<TrackType, TrackDefaults> TRACK_DEFAULTS = Map.of(
            TrackType.SYSTEMS, new TrackDefaults(
                    "/prompts/problem-gen-systems.txt",
                    "- Exactly %d EASY systems lab(s) (marked with \"difficulty\": \"EASY\") (e.g., thread-safe atomic counter, bounded barrier, single-lock token bucket rate limiter)\n",
                    "- Exactly %d MEDIUM systems lab(s) (marked with \"difficulty\": \"MEDIUM\") (e.g., bounded blocking queue with condition variables, fair read-write lock, virtual memory LRU page replacement cache)\n",
                    "- Exactly %d HARD systems lab(s) (marked with \"difficulty\": \"HARD\") (e.g., lock-free Treiber stack using CAS/atomic references, dining philosophers deadlock-free resource hierarchy, work-stealing deque)\n",
                    "- Exactly %d SUPER_HARD systems lab(s) (marked with \"difficulty\": \"SUPER_HARD\") (e.g., wait-free MPMC Disruptor ring buffer, hazard-pointer reclamation, starvation-free priority RW scheduler under 32+ threads)\n",
                    "Systems Lab ", "Concurrency",
                    List.of("Capacity: 1 <= capacity <= 1000", "Thread safety: Up to 32 concurrent worker threads",
                            "Zero deadlock guarantee under high contention", "Strict race-condition free execution"),
                    List.of("Thread pool: 1 <= threads <= 32"),
                    List.of("Operating Systems", "Concurrency"),
                    "Threads: 16 concurrent workers\nDeadlocks: 0\nRace Conditions: 0\nResult: THREAD_SAFE (PASSED)",
                    pid -> List.of(
                            new TestCase("tc_" + pid + "_1", pid, "threads = 16, contention = NORMAL", "Result: THREAD_SAFE (PASSED)", true,
                                    "Stress test with 16 concurrent producer and consumer worker threads."),
                            new TestCase("tc_" + pid + "_2", pid, "threads = 32, contention = HIGH", "Result: THREAD_SAFE (PASSED)", true,
                                    "High contention stress test under maximum thread pool capacity.")
                    )
            ),
            TrackType.DATABASE, new TrackDefaults(
                    "/prompts/problem-gen-database.txt",
                    "- Exactly %d EASY database engine lab(s) (marked with \"difficulty\": \"EASY\") (e.g., in-memory page buffer pool with CLOCK eviction, row-to-columnar serialization, hash index scanner)\n",
                    "- Exactly %d MEDIUM database engine lab(s) (marked with \"difficulty\": \"MEDIUM\") (e.g., append-only Write-Ahead Logging (WAL) with ARIES crash recovery redo/undo, strict two-phase locking SS2PL concurrency manager, cost-based query access path optimizer)\n",
                    "- Exactly %d HARD database engine lab(s) (marked with \"difficulty\": \"HARD\") (e.g., B+ Tree page split & leaf range scan, LSM-tree MemTable to SSTable compaction with tombstones, MVCC snapshot isolation transaction engine)\n",
                    "- Exactly %d SUPER_HARD database engine lab(s) (marked with \"difficulty\": \"SUPER_HARD\") (e.g., Serializable Snapshot Isolation anti-dependency cycle detector, ARIES CLR crash recovery with fuzzy checkpoints, latch-crabbing concurrent B+ Tree splits/merges)\n",
                    "Storage Engine Lab ", "Indexing & Storage",
                    List.of("Log Sequence Number (LSN) strictly monotonically increasing", "Storage efficiency: Optimal page/node utilization and layout",
                            "Zero dirty frames unwritten before commit", "Crash recovery guarantees zero corruption on replay"),
                    List.of("Page size: 4096 bytes, Key range: 1 <= key <= 10^7"),
                    List.of("Database Internals", "Storage Engines"),
                    "Operations: 10,000 writes, 50,000 range scans\nCrash Recovery: VERIFIED (0 corruption)\nStorage Invariants: ALL CHECKS PASSED",
                    pid -> List.of(
                            new TestCase("tc_" + pid + "_1", pid, "ops = [INSERT, SEARCH, FLUSH], transactions = 16", "Result: ACID_VERIFIED (PASSED)", true,
                                    "Concurrent transactions and storage engine invariant verification."),
                            new TestCase("tc_" + pid + "_2", pid, "ops = [CRASH_INJECTION, RECOVERY_REPLAY], checkpointLsn = 30", "Result: RECOVERY_SUCCESS (PASSED)", true,
                                    "Crash recovery durability verification across checkpoints.")
                    )
            ),
            TrackType.SYS_DESIGN, new TrackDefaults(
                    "/prompts/problem-gen-sys_design.txt",
                    "- Exactly %d EASY problem(s) on Low-Level Design (LLD) (marked with \"difficulty\": \"EASY\") (e.g., in-memory rate limiter, sliding window, LRU buffer, circuit breaker)\n",
                    "- Exactly %d MEDIUM problem(s) on High-Level Architecture (HLD) & Distributed Coordination (marked with \"difficulty\": \"MEDIUM\") (e.g., distributed ID generator, pub/sub dispatcher, sharded counter, idempotency gateway)\n",
                    "- Exactly %d HARD problem(s) on Global Scale Architecture (marked with \"difficulty\": \"HARD\") (e.g., global multi-region CDN, event-driven ledger, real-time telemetry streaming)\n",
                    "- Exactly %d SUPER_HARD problem(s) on Principal Distributed Architecture (marked with \"difficulty\": \"SUPER_HARD\") (e.g., Multi-Raft linearizable sharded KV store, geo-distributed serializable SQL transaction coordinator, active-active financial settlement engine)\n",
                    "System Design Lab ", "Distributed Systems",
                    List.of("Clarify functional & non-functional requirements (SLAs, throughput, latency)",
                            "Estimate capacity: QPS, storage growth, ingress/egress bandwidth",
                            "Define high-level API schema and data contracts",
                            "Design database schema, partitioning key, and indexing strategy"),
                    List.of("1 <= input length <= 10^4"),
                    List.of(),
                    null,
                    pid -> List.of(
                            new TestCase("tc_" + pid + "_1", pid, "throughput = 100K QPS, clients = 64, window = 1000ms",
                                    "Result: SLA_VERIFIED (0 dropped, P99 < 5ms)", true,
                                    "High-throughput sliding window and rate invariants verification under standard scale."),
                            new TestCase("tc_" + pid + "_2", pid, "scale = 500K QPS, clients = 512, partition_event = HIGH_CONTENTION",
                                    "Result: ARCHITECTURE_VERIFIED (Zero cascade failure, SLA preserved)", true,
                                    "Fault tolerance, burst contention, and backpressure invariant verification.")
                    )
            ),
            TrackType.SDK, new TrackDefaults(
                    "/prompts/problem-gen-sdk.txt",
                    "- Exactly %d EASY TypeScript SDK challenge(s) (\"difficulty\": \"EASY\") (e.g., URL/query builder, transport fetch wrapper, Bearer auth header injection, endpoint resource method)\n",
                    "- Exactly %d MEDIUM TypeScript SDK challenge(s) (\"difficulty\": \"MEDIUM\") (e.g., structured ApiError class, retry/backoff for 429/5xx with Idempotency-Key, multipart FormData upload wrapper)\n",
                    "- Exactly %d HARD TypeScript SDK challenge(s) (\"difficulty\": \"HARD\") (e.g., typed multi-resource SDK client facade, cursor pagination stream, in-flight GET deduplication, webhook signature verification)\n",
                    "- Exactly %d SUPER_HARD TypeScript SDK challenge(s) (\"difficulty\": \"SUPER_HARD\") (e.g., adaptive token-bucket + circuit-breaker transport with jittered retries, abortable async pagination + offline conflict sync queue)\n",
                    "AI Problem ", null,
                    List.of("Single shared transport core with strict baseUrl and URL encoding",
                            "Propagate Bearer/API-key authorization cleanly without leaking on public routes",
                            "Map non-2xx responses into structured status-tagged errors"),
                    List.of("Zero third-party HTTP dependencies; Web fetch & FormData APIs"),
                    List.of("SDK Engineering", "TypeScript"),
                    null,
                    pid -> {
                        Problem stub = new Problem();
                        stub.setId(pid);
                        return SdkEngineeringJudge.createDefaultSdkSuite(stub);
                    }
            ),
            TrackType.ALGORITHMS, new TrackDefaults(
                    "/prompts/problem-gen-algorithms.txt",
                    "- Exactly %d EASY problem(s) (marked with \"difficulty\": \"EASY\") (e.g., entity lookup, validation, neighbor counting, score calculation)\n",
                    "- Exactly %d MEDIUM problem(s) (marked with \"difficulty\": \"MEDIUM\") (e.g., multi-hop path traversal, pattern matching, cycle detection, optimization)\n",
                    "- Exactly %d HARD problem(s) (marked with \"difficulty\": \"HARD\") (e.g., dynamic programming, advanced graph algorithms, complex constraint optimization)\n",
                    "- Exactly %d SUPER_HARD problem(s) (marked with \"difficulty\": \"SUPER_HARD\") (ICPC/Div1-level synthesis: e.g., DP + Segment Tree / Lazy Propagation, Convex Hull Trick, Binary Lifting + Tree Rerooting, Bitmask/SOS DP, Divide-and-Conquer on prefix sums, or Min-Cost Max-Flow with strict O(n log n) constraints)\n",
                    "AI Problem ", null,
                    List.of(),
                    List.of("1 <= input length <= 10^4"),
                    List.of(),
                    null,
                    pid -> List.of(
                            new TestCase("tc_" + pid + "_1", pid, "input = [1, 2, 3]", "6", true, "Sample input scenario"),
                            new TestCase("tc_" + pid + "_2", pid, "input = [4, 5, 6]", "15", true, "Edge input scenario")
                    )
            )
    );

    private final ProblemService problemService;
    private final TestCaseService testCaseService;
    private final NodeHarnessRunner nodeHarnessRunner;
    private final FallbackProblemCatalog fallbackCatalog;
    private final GroqChatClient groqChatClient;
    private final Map<TrackType, LabTrackPlugin> trackPlugins = new EnumMap<>(TrackType.class);
    private final Map<String, String> promptCache = new ConcurrentHashMap<>();
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${ai.cli.enabled:true}")
    private boolean agyCliEnabled = true;

    public AiProblemGeneratorService(ProblemService problemService, TestCaseService testCaseService) {
        this(problemService, testCaseService, new NodeHarnessRunner(new ObjectMapper()), List.of(), new GroqChatClient());
    }

    public AiProblemGeneratorService(ProblemService problemService,
                                     TestCaseService testCaseService,
                                     NodeHarnessRunner nodeHarnessRunner) {
        this(problemService, testCaseService, nodeHarnessRunner, List.of(), new GroqChatClient());
    }

    public AiProblemGeneratorService(ProblemService problemService,
                                     TestCaseService testCaseService,
                                     NodeHarnessRunner nodeHarnessRunner,
                                     List<LabTrackPlugin> plugins) {
        this(problemService, testCaseService, nodeHarnessRunner, plugins, new GroqChatClient());
    }

    @Autowired
    public AiProblemGeneratorService(ProblemService problemService,
                                     TestCaseService testCaseService,
                                     NodeHarnessRunner nodeHarnessRunner,
                                     List<LabTrackPlugin> plugins,
                                     GroqChatClient groqChatClient) {
        this.problemService = problemService;
        this.testCaseService = testCaseService;
        this.nodeHarnessRunner = nodeHarnessRunner;
        this.groqChatClient = groqChatClient != null ? groqChatClient : new GroqChatClient(this.objectMapper);
        this.fallbackCatalog = new FallbackProblemCatalog(this.objectMapper, problemService, testCaseService);
        if (plugins != null) {
            for (LabTrackPlugin p : plugins) {
                if (p != null && p.track() != null) {
                    trackPlugins.put(p.track(), p);
                }
            }
        }
    }

    public List<Problem> generateProblemsForDocument(String courseId, String documentId, String documentTitle, String content) {
        return generateProblemsForDocument(courseId, documentId, documentTitle, content, "ALGORITHMS", 1, 1, 0);
    }

    public List<Problem> generateProblemsForDocument(String courseId, String documentId, String documentTitle, String content,
                                                     int easyCount, int mediumCount, int hardCount) {
        return generateProblemsForDocument(courseId, documentId, documentTitle, content, "ALGORITHMS", easyCount, mediumCount, hardCount);
    }

    public List<Problem> generateProblemsForDocument(String courseId, String documentId, String documentTitle, String content,
                                                     String track, int easyCount, int mediumCount, int hardCount) {
        return generateProblemsForDocument(courseId, documentId, documentTitle, content,
                track, easyCount, mediumCount, hardCount, 0, List.of(), null);
    }

    public List<Problem> generateProblemsForDocument(String courseId, String documentId, String documentTitle, String content,
                                                     String track, int easyCount, int mediumCount, int hardCount,
                                                     List<Problem> existingProblems, String focusHint) {
        return generateProblemsForDocument(courseId, documentId, documentTitle, content,
                track, easyCount, mediumCount, hardCount, 0, existingProblems, focusHint);
    }

    public List<Problem> generateProblemsForDocument(String courseId, String documentId, String documentTitle, String content,
                                                     String track, int easyCount, int mediumCount, int hardCount, int superHardCount,
                                                     List<Problem> existingProblems, String focusHint) {
        int safeEasy = Math.max(0, easyCount);
        int safeMedium = Math.max(0, mediumCount);
        int safeHard = Math.max(0, hardCount);
        int safeSuperHard = Math.max(0, superHardCount);
        if (safeEasy + safeMedium + safeHard + safeSuperHard == 0) {
            safeEasy = 1;
            safeMedium = 1;
        }
        List<Problem> safeExisting = existingProblems != null ? existingProblems : List.of();

        TrackType trackType = TrackType.fromString(track);
        log.info("AI Problem Generator triggered for document: '{}' (courseId: {}, track: {}, existing: {}) with config: {} Easy, {} Medium, {} Hard, {} SuperHard",
                documentTitle, courseId, trackType, safeExisting.size(), safeEasy, safeMedium, safeHard, safeSuperHard);

        if (groqChatClient.isConfigured()) {
            try {
                List<Problem> groqProblems = invokeGroqLlm(courseId, documentId, documentTitle, content,
                        trackType, safeEasy, safeMedium, safeHard, safeSuperHard, safeExisting, focusHint);
                if (groqProblems != null && !groqProblems.isEmpty()) {
                    log.info("Generated {} AI problems via Groq ({}) for '{}' on track {}", groqProblems.size(), groqChatClient.primaryModel(), documentTitle, trackType);
                    return groqProblems;
                }
            } catch (Exception e) {
                log.warn("Groq API problem generation failed: {}. Attempting fallback to agy CLI.", e.getMessage());
            }
        }

        File agyBin = new File("/home/pavan/.local/bin/agy");
        if (agyCliEnabled && agyBin.exists() && agyBin.canExecute()) {
            try {
                List<Problem> realAiProblems = invokeAgyLlm(courseId, documentId, documentTitle, content,
                        trackType, safeEasy, safeMedium, safeHard, safeSuperHard, safeExisting, focusHint);
                if (realAiProblems != null && !realAiProblems.isEmpty()) {
                    log.info("Generated {} AI problems via agy CLI for '{}' on track {}", realAiProblems.size(), documentTitle, trackType);
                    return realAiProblems;
                }
            } catch (Exception e) {
                log.warn("agy CLI generation failed: {}. Falling back to domain catalog.", e.getMessage());
            }
        } else {
            log.info("agy LLM CLI not available at {}. Using domain heuristic generator.", agyBin.getAbsolutePath());
        }

        return generateFallbackForTrack(trackType, courseId, documentId, documentTitle, content,
                safeEasy, safeMedium, safeHard, safeSuperHard, safeExisting);
    }

    private List<Problem> generateFallbackForTrack(TrackType trackType, String courseId, String documentId,
                                                   String documentTitle, String content,
                                                   int easyCount, int mediumCount, int hardCount, int superHardCount,
                                                   List<Problem> existingProblems) {
        LabTrackPlugin plugin = trackPlugins.get(trackType);
        if (plugin != null) {
            return plugin.generateFallbackProblems(courseId, documentId, documentTitle, content,
                    easyCount, mediumCount, hardCount, superHardCount);
        }
        return fallbackCatalog.generateProblems(trackType, courseId, documentId, documentTitle, content,
                easyCount, mediumCount, hardCount, superHardCount, buildTitleKeySet(existingProblems));
    }

    List<Problem> generateSdkFallbackProblems(String courseId, String documentId, String documentTitle, String content,
                                              int easyCount, int mediumCount, int hardCount) {
        return generateSdkFallbackProblems(courseId, documentId, documentTitle, content, easyCount, mediumCount, hardCount, 0);
    }

    List<Problem> generateSdkFallbackProblems(String courseId, String documentId, String documentTitle, String content,
                                              int easyCount, int mediumCount, int hardCount, int superHardCount) {
        return fallbackCatalog.generateSdkProblems(courseId, documentId, documentTitle, content,
                easyCount, mediumCount, hardCount, superHardCount, new HashSet<>());
    }

    private List<Problem> invokeGroqLlm(String courseId, String documentId, String documentTitle, String content,
                                         TrackType trackType, int easyCount, int mediumCount, int hardCount, int superHardCount,
                                         List<Problem> existingProblems, String focusHint) throws Exception {
        String prompt = buildPromptForTrack(trackType, documentTitle, content, 8000,
                easyCount, mediumCount, hardCount, superHardCount, existingProblems, focusHint);
        double temperature = existingProblems.isEmpty() ? 0.2 : 0.45;
        Exception lastErr = null;
        for (String model : groqChatClient.modelChain()) {
            try {
                log.info("Sending prompt to Groq API (model: {}) for '{}' (Track: {}, {} Easy, {} Med, {} Hard, {} SuperHard)...",
                        model, documentTitle, trackType, easyCount, mediumCount, hardCount, superHardCount);
                String contentText = callGroqChatJson(model, prompt, temperature, 8192, 75);
                return parseAndPersistGeneratedProblems(GroqChatClient.extractJsonObject(contentText),
                        courseId, documentId, documentTitle, content, trackType,
                        easyCount, mediumCount, hardCount, superHardCount, existingProblems);
            } catch (Exception e) {
                lastErr = e;
                log.warn("Groq model {} failed ({})", model, e.getMessage());
            }
        }
        throw lastErr != null ? lastErr : new RuntimeException("No Groq models configured");
    }

    private String callGroqChatJson(String model, String prompt, double temperature, int maxTokens, int minTimeoutSeconds) throws Exception {
        return groqChatClient.complete(
                model,
                List.of(new GroqChatClient.ChatMessage("user", prompt)),
                GroqChatClient.ChatOptions.ofJson(temperature, maxTokens, minTimeoutSeconds, "BuildStackLab/1.0")
        );
    }

    String buildPromptForTrack(TrackType trackType, String documentTitle, String content,
                               int maxChars, int easyCount, int mediumCount, int hardCount) {
        return buildPromptForTrack(trackType, documentTitle, content, maxChars,
                easyCount, mediumCount, hardCount, 0, List.of(), null);
    }

    String buildPromptForTrack(TrackType trackType, String documentTitle, String content,
                               int maxChars, int easyCount, int mediumCount, int hardCount,
                               List<Problem> existingProblems, String focusHint) {
        return buildPromptForTrack(trackType, documentTitle, content, maxChars,
                easyCount, mediumCount, hardCount, 0, existingProblems, focusHint);
    }

    String buildPromptForTrack(TrackType trackType, String documentTitle, String content,
                               int maxChars, int easyCount, int mediumCount, int hardCount, int superHardCount,
                               List<Problem> existingProblems, String focusHint) {
        int existingCount = existingProblems != null ? existingProblems.size() : 0;
        String excerpt = extractPromptExcerpt(content, trackType, maxChars, existingCount);
        LabTrackPlugin plugin = trackPlugins.get(trackType);
        String basePrompt;
        if (plugin != null) {
            basePrompt = plugin.buildGenerationPrompt(documentTitle, excerpt, easyCount, mediumCount, hardCount, superHardCount);
        } else {
            TrackDefaults spec = TRACK_DEFAULTS.getOrDefault(trackType, TRACK_DEFAULTS.get(TrackType.ALGORITHMS));
            int total = easyCount + mediumCount + hardCount + superHardCount;
            StringBuilder diffReqs = new StringBuilder();
            if (easyCount > 0) diffReqs.append(String.format(spec.easyTierHint(), easyCount));
            if (mediumCount > 0) diffReqs.append(String.format(spec.mediumTierHint(), mediumCount));
            if (hardCount > 0) diffReqs.append(String.format(spec.hardTierHint(), hardCount));
            if (superHardCount > 0) diffReqs.append(String.format(spec.superHardTierHint(), superHardCount));

            basePrompt = loadPromptResource(spec.promptResource())
                    .replace("{{DOCUMENT_TITLE}}", documentTitle != null ? documentTitle : "")
                    .replace("{{EXCERPT}}", excerpt)
                    .replace("{{TOTAL}}", String.valueOf(total))
                    .replace("{{DIFFICULTY_REQUIREMENTS}}", diffReqs.toString());
        }
        return appendNoveltyDirective(basePrompt, existingProblems, focusHint);
    }

    String extractPromptExcerpt(String content, TrackType trackType, int maxChars) {
        return extractPromptExcerpt(content, trackType, maxChars, 0);
    }

    String extractPromptExcerpt(String content, TrackType trackType, int maxChars, int existingProblemCount) {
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
        if (trimmed.length() <= maxChars) {
            return trimmed;
        }
        if (existingProblemCount <= 0 || maxChars <= 200) {
            return trimmed.substring(0, maxChars);
        }
        int introLen = Math.min(1200, maxChars / 4);
        String separator = "\n\n[...continued document section...]\n";
        int windowLen = Math.max(100, maxChars - introLen - separator.length());
        int availableTail = trimmed.length() - introLen;
        if (availableTail <= windowLen) {
            return trimmed.substring(0, maxChars);
        }
        int span = availableTail - windowLen;
        int stride = Math.max(1200, windowLen / 2);
        int rawOffset = introLen + (int) (((long) existingProblemCount * stride) % (span + 1));
        int start = snapToWordBoundary(trimmed, rawOffset, Math.min(trimmed.length() - windowLen, rawOffset + 120));
        int end = Math.min(trimmed.length(), start + windowLen);
        return trimmed.substring(0, introLen) + separator + trimmed.substring(start, end);
    }

    private static int snapToWordBoundary(String text, int offset, int maxForward) {
        if (offset <= 0 || offset >= text.length() || Character.isWhitespace(text.charAt(offset - 1))) {
            return offset;
        }
        for (int i = offset; i < maxForward && i < text.length(); i++) {
            if (Character.isWhitespace(text.charAt(i))) {
                return Math.min(text.length(), i + 1);
            }
        }
        return offset;
    }

    static String appendNoveltyDirective(String basePrompt, List<Problem> existingProblems, String focusHint) {
        boolean hasExisting = existingProblems != null && !existingProblems.isEmpty();
        String sanitizedHint = sanitizeFocusHint(focusHint);
        if (!hasExisting && sanitizedHint.isEmpty()) {
            return basePrompt;
        }

        StringBuilder extra = new StringBuilder(basePrompt);
        extra.append("\n\n");
        if (hasExisting) {
            extra.append("CRITICAL NOVELTY & NON-DUPLICATION REQUIREMENT:\n")
                 .append("The following problems ALREADY EXIST for this document:\n");
            int start = Math.max(0, existingProblems.size() - 25);
            for (int i = start; i < existingProblems.size(); i++) {
                Problem p = existingProblems.get(i);
                extra.append("- [").append(p.getDifficulty() != null ? p.getDifficulty().name() : "MEDIUM").append("] ")
                     .append(p.getTitle() != null ? p.getTitle() : "Untitled");
                if (p.getTags() != null && !p.getTags().isEmpty()) {
                    extra.append(" (tags: ").append(String.join(", ", p.getTags().stream().limit(4).toList())).append(")");
                }
                extra.append("\n");
            }
            extra.append("You MUST invent COMPLETELY NEW, DISTINCT problems covering DIFFERENT concepts, algorithms, sections, or mechanics from the document.\n")
                 .append("DO NOT reuse, rename, or create minor variations of any existing problem above.\n");
        }
        if (!sanitizedHint.isEmpty()) {
            extra.append("USER FOCUS HINT:\n")
                 .append("Prioritize topics or concepts related to: \"").append(sanitizedHint).append("\" while staying strictly grounded in the document.\n");
        }
        return extra.toString();
    }

    private static String sanitizeFocusHint(String focusHint) {
        if (focusHint == null) return "";
        String cleaned = focusHint.replaceAll("[\\r\\n\\t]+", " ").replace("\"", "'").trim();
        return cleaned.length() > 240 ? cleaned.substring(0, 240).trim() : cleaned;
    }

    private String summarizeOpenApiJson(String json, int maxChars) {
        try {
            JsonNode root = objectMapper.readTree(json);
            StringBuilder sb = new StringBuilder();
            JsonNode info = root.path("info");
            sb.append("OpenAPI Specification: ").append(info.path("title").asText("API Spec"))
                    .append(" (v").append(info.path("version").asText("1")).append(")\n");

            JsonNode schemes = root.path("components").path("securitySchemes");
            if (schemes.isObject() && !schemes.isEmpty()) {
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
                    if (op.has("parameters") && op.get("parameters").isArray() && !op.get("parameters").isEmpty()) {
                        List<String> pNames = new ArrayList<>();
                        op.get("parameters").forEach(pr -> pNames.add(pr.path("name").asText() + "(" + pr.path("in").asText() + ")"));
                        sb.append(" | params: ").append(String.join(", ", pNames));
                    }
                    sb.append("\n");
                }
            }

            JsonNode schemas = root.path("components").path("schemas");
            if (schemas.isObject() && !schemas.isEmpty() && sb.length() < maxChars - 300) {
                sb.append("\nSchemas:\n");
                Iterator<String> sIt = schemas.fieldNames();
                while (sIt.hasNext() && sb.length() < maxChars - 120) {
                    String sName = sIt.next();
                    JsonNode props = schemas.get(sName).path("properties");
                    List<String> fields = new ArrayList<>();
                    if (props.isObject()) props.fieldNames().forEachRemaining(fields::add);
                    sb.append("- ").append(sName).append(": ").append(String.join(", ", fields)).append("\n");
                }
            }
            return sb.length() > maxChars ? sb.substring(0, maxChars) : sb.toString();
        } catch (Exception e) {
            return null;
        }
    }

    private List<Problem> invokeAgyLlm(String courseId, String documentId, String documentTitle, String content,
                                        TrackType trackType, int easyCount, int mediumCount, int hardCount, int superHardCount,
                                        List<Problem> existingProblems, String focusHint) throws Exception {
        String prompt = buildPromptForTrack(trackType, documentTitle, content, 4000,
                easyCount, mediumCount, hardCount, superHardCount, existingProblems, focusHint);
        log.info("Sending prompt to agy LLM agent for '{}' (Track: {}, {} Easy, {} Med, {} Hard, {} SuperHard)...",
                documentTitle, trackType, easyCount, mediumCount, hardCount, superHardCount);
        Process proc = new ProcessBuilder("/home/pavan/.local/bin/agy", "--effort", "low", "-p", prompt).start();

        ByteArrayOutputStream stdoutBaos = new ByteArrayOutputStream();
        ByteArrayOutputStream stderrBaos = new ByteArrayOutputStream();
        Thread outThread = Thread.startVirtualThread(() -> {
            try { proc.getInputStream().transferTo(stdoutBaos); } catch (Exception ignored) {}
        });
        Thread errThread = Thread.startVirtualThread(() -> {
            try { proc.getErrorStream().transferTo(stderrBaos); } catch (Exception ignored) {}
        });

        if (!proc.waitFor(120, TimeUnit.SECONDS)) {
            proc.destroyForcibly();
            throw new RuntimeException("agy LLM process timed out after 120s");
        }
        outThread.join(2000);
        errThread.join(2000);

        String stdout = stdoutBaos.toString(StandardCharsets.UTF_8).trim();
        if (stdout.isEmpty()) {
            throw new RuntimeException("agy returned empty stdout. stderr: " + stderrBaos.toString(StandardCharsets.UTF_8).trim());
        }
        return parseAndPersistGeneratedProblems(GroqChatClient.extractJsonObject(stdout),
                courseId, documentId, documentTitle, content, trackType,
                easyCount, mediumCount, hardCount, superHardCount, existingProblems);
    }

    List<Problem> parseAndPersistGeneratedProblems(String jsonStr, String courseId, String documentId, String documentTitle,
                                                   String content, TrackType trackType, int easyCount, int mediumCount, int hardCount) throws Exception {
        return parseAndPersistGeneratedProblems(jsonStr, courseId, documentId, documentTitle, content,
                trackType, easyCount, mediumCount, hardCount, 0, List.of());
    }

    List<Problem> parseAndPersistGeneratedProblems(String jsonStr, String courseId, String documentId, String documentTitle,
                                                   String content, TrackType trackType, int easyCount, int mediumCount, int hardCount,
                                                   List<Problem> existingProblems) throws Exception {
        return parseAndPersistGeneratedProblems(jsonStr, courseId, documentId, documentTitle, content,
                trackType, easyCount, mediumCount, hardCount, 0, existingProblems);
    }

    List<Problem> parseAndPersistGeneratedProblems(String jsonStr, String courseId, String documentId, String documentTitle,
                                                   String content, TrackType trackType, int easyCount, int mediumCount, int hardCount,
                                                   int superHardCount, List<Problem> existingProblems) throws Exception {
        JsonNode problemsNode = objectMapper.readTree(jsonStr).get("problems");
        if (problemsNode == null || !problemsNode.isArray() || problemsNode.isEmpty()) {
            throw new RuntimeException("Missing 'problems' array in JSON response");
        }

        int totalExpected = easyCount + mediumCount + hardCount + superHardCount;
        int[] remaining = {easyCount, mediumCount, hardCount, superHardCount};
        LabTrackPlugin activePlugin = trackPlugins.get(trackType);
        TrackDefaults spec = TRACK_DEFAULTS.getOrDefault(trackType, TRACK_DEFAULTS.get(TrackType.ALGORITHMS));

        Set<String> seenTitleKeys = buildTitleKeySet(existingProblems);
        Set<String> seenSlugs = buildSlugSet(existingProblems);

        List<Problem> result = new ArrayList<>();
        for (int i = 0; i < problemsNode.size() && result.size() < totalExpected; i++) {
            JsonNode pNode = problemsNode.get(i);
            String defaultPrefix = activePlugin != null ? activePlugin.defaultTitlePrefix() : spec.titlePrefix();
            String rawTitle = pNode.hasNonNull("title") ? pNode.get("title").asText() : defaultPrefix + (i + 1);
            String cleanedTitle = cleanLatexMath(rawTitle);
            String titleKey = FallbackProblemCatalog.normalizeTitleKey(cleanedTitle);
            if (!titleKey.isEmpty() && !seenTitleKeys.add(titleKey)) {
                log.warn("Skipping duplicate generated problem title '{}' for doc {}", cleanedTitle, documentId);
                continue;
            }

            Problem p = new Problem();
            p.setTitle(cleanedTitle);
            p.setSlug(allocateUniqueSlug(cleanedTitle, seenSlugs));
            p.setDifficulty(allocateDifficulty(pNode.path("difficulty").asText("").trim().toUpperCase(Locale.ROOT), remaining));
            p.setDescription(cleanLatexMath(pNode.hasNonNull("description") ? pNode.get("description").asText() : "Auto-generated from: " + documentTitle));
            p.setCourseId(courseId);
            p.setDocumentId(documentId);
            p.setTrack(trackType);

            String category = pNode.hasNonNull("category") ? pNode.get("category").asText()
                    : (activePlugin != null ? activePlugin.defaultCategory() : spec.category());
            if (category != null) p.setCategory(category);

            List<String> invariants = readCleanedTextList(pNode.get("invariants"));
            if (invariants.isEmpty()) {
                invariants.addAll(activePlugin != null && !activePlugin.defaultInvariants().isEmpty()
                        ? activePlugin.defaultInvariants()
                        : spec.invariants());
            }
            p.setInvariants(invariants);

            if (pNode.hasNonNull("testHarnessCode")) {
                String rawHarness = pNode.get("testHarnessCode").asText();
                p.setTestHarnessCode(activePlugin != null ? activePlugin.sanitizeTestHarness(rawHarness, p.getTitle()) : rawHarness);
            } else if (pNode.hasNonNull("sampleOutput")) {
                p.setTestHarnessCode(pNode.get("sampleOutput").asText());
            } else if (spec.defaultHarness() != null) {
                p.setTestHarnessCode(spec.defaultHarness());
            }

            List<String> constraints = readCleanedTextList(pNode.get("constraints"));
            if (constraints.isEmpty()) {
                constraints.addAll(activePlugin != null ? activePlugin.defaultConstraints() : spec.constraints());
            }
            p.setConstraints(constraints);

            List<String> tags = readTextList(pNode.get("tags"));
            if (tags.isEmpty()) {
                tags.addAll(activePlugin != null ? activePlugin.defaultTags() : spec.tags());
            }
            p.setTags(tags);

            Map<String, String> templates = extractStarterTemplates(pNode, trackType, activePlugin, p.getTitle());
            p.setStarterTemplates(templates);

            Problem saved = problemService.createProblem(p);
            persistProblemTestCases(saved, pNode, trackType, activePlugin, spec);
            result.add(saved);
        }

        if (result.size() < totalExpected && (remaining[0] > 0 || remaining[1] > 0 || remaining[2] > 0 || remaining[3] > 0)) {
            log.warn("LLM yielded {} unique problems, expected {} (remaining E={}, M={}, H={}, SH={}). Backfilling...",
                    result.size(), totalExpected, remaining[0], remaining[1], remaining[2], remaining[3]);
            List<Problem> combinedExisting = new ArrayList<>((existingProblems != null ? existingProblems.size() : 0) + result.size());
            if (existingProblems != null) combinedExisting.addAll(existingProblems);
            combinedExisting.addAll(result);
            List<Problem> backfilled = generateFallbackForTrack(
                    trackType, courseId, documentId, documentTitle, content,
                    remaining[0], remaining[1], remaining[2], remaining[3], combinedExisting);
            if (backfilled != null) result.addAll(backfilled);
        }
        return result;
    }

    private static Set<String> buildTitleKeySet(List<Problem> existingProblems) {
        Set<String> keys = new HashSet<>();
        if (existingProblems == null) return keys;
        for (Problem p : existingProblems) {
            if (p != null && p.getTitle() != null) {
                String k = FallbackProblemCatalog.normalizeTitleKey(p.getTitle());
                if (!k.isEmpty()) keys.add(k);
            }
        }
        return keys;
    }

    private static Set<String> buildSlugSet(List<Problem> existingProblems) {
        Set<String> slugs = new HashSet<>();
        if (existingProblems == null) return slugs;
        for (Problem p : existingProblems) {
            if (p != null && p.getSlug() != null && !p.getSlug().isBlank()) {
                slugs.add(p.getSlug());
            }
        }
        return slugs;
    }

    private static String allocateUniqueSlug(String title, Set<String> seenSlugs) {
        String base = (title != null ? title : "problem")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-|-$", "");
        if (base.isEmpty()) base = "problem";
        String candidate = base + "-" + (System.currentTimeMillis() % 10000);
        int attempt = 2;
        while (!seenSlugs.add(candidate)) {
            candidate = base + "-" + (System.currentTimeMillis() % 10000) + "-" + attempt++;
        }
        return candidate;
    }

    private Difficulty allocateDifficulty(String diffStr, int[] remaining) {
        Difficulty parsed = Difficulty.fromString(diffStr);
        if (parsed == Difficulty.EASY && remaining[0] > 0) { remaining[0]--; return Difficulty.EASY; }
        if (parsed == Difficulty.MEDIUM && remaining[1] > 0) { remaining[1]--; return Difficulty.MEDIUM; }
        if (parsed == Difficulty.HARD && remaining[2] > 0) { remaining[2]--; return Difficulty.HARD; }
        if (parsed == Difficulty.SUPER_HARD && remaining[3] > 0) { remaining[3]--; return Difficulty.SUPER_HARD; }
        if (remaining[1] > 0) { remaining[1]--; return Difficulty.MEDIUM; }
        if (remaining[0] > 0) { remaining[0]--; return Difficulty.EASY; }
        if (remaining[2] > 0) { remaining[2]--; return Difficulty.HARD; }
        if (remaining[3] > 0) { remaining[3]--; return Difficulty.SUPER_HARD; }
        return parsed != null ? parsed : Difficulty.MEDIUM;
    }

    private Map<String, String> extractStarterTemplates(JsonNode pNode, TrackType trackType,
                                                        LabTrackPlugin activePlugin, String title) {
        Map<String, String> templates = new LinkedHashMap<>();
        JsonNode tNode = pNode.get("starterTemplates");
        if (tNode != null && tNode.isObject()) {
            tNode.fieldNames().forEachRemaining(lang -> {
                String code = tNode.get(lang).asText("");
                if (!code.isBlank()) templates.put(lang, code);
            });
        }
        if (templates.isEmpty()) {
            StarterTemplateTranslator.populateTrackFallbackTemplates(templates, trackType, FallbackProblemCatalog.sanitizeClassName(title));
        }
        CodeTemplateFormatter.normalizeMap(templates);
        if (trackType == TrackType.SDK || (activePlugin != null && !activePlugin.allowAllStarterLanguages())) {
            if (StarterTemplateTranslator.isGenericDummy(templates.get("C++"))) {
                templates.remove("C++");
            }
        } else {
            StarterTemplateTranslator.ensureAllStarterTemplates(templates);
        }
        return CodeTemplateFormatter.normalizeTemplates(templates, trackType, title);
    }

    private void persistProblemTestCases(Problem saved, JsonNode pNode, TrackType trackType,
                                         LabTrackPlugin activePlugin, TrackDefaults spec) {
        boolean hasTestCases = false;
        if (pNode.has("testCases") && pNode.get("testCases").isArray()) {
            int tcIdx = 1;
            for (JsonNode tcNode : pNode.get("testCases")) {
                String input = tcNode.path("input").asText("");
                String expected = tcNode.path("expectedOutput").asText("");
                if (!input.isBlank() && !expected.isBlank()) {
                    testCaseService.addTestCase(saved.getId(), new TestCase(
                            "tc_" + saved.getId() + "_" + tcIdx,
                            saved.getId(),
                            input,
                            expected,
                            tcNode.path("isSample").asBoolean(false),
                            tcNode.path("explanation").asText("")
                    ));
                    tcIdx++;
                    hasTestCases = true;
                }
            }
        }
        if (!hasTestCases) {
            List<TestCase> defaults = activePlugin != null
                    ? activePlugin.createDefaultTestCases(saved)
                    : spec.defaultTestCaseFactory().apply(saved.getId());
            for (TestCase tc : defaults) {
                testCaseService.addTestCase(saved.getId(), tc);
            }
        }
    }

    public List<TestCase> regenerateTestCasesForProblem(String problemId) {
        Problem problem = problemService.getProblemById(problemId);
        if (problem == null) {
            throw new NoSuchElementException("Problem not found with id: " + problemId);
        }
        log.info("Regenerating test cases for problem: '{}' ({}) with AI verification...", problem.getTitle(), problemId);
        String prompt = buildTestCaseRegenerationPrompt(problem);

        if (groqChatClient.isConfigured()) {
            for (String model : groqChatClient.modelChain()) {
                try {
                    String contentText = callGroqChatJson(model, prompt, 0.1, 3500, 30);
                    boolean allowHarnessUpdate = problem.getTrack() != null && trackPlugins.containsKey(problem.getTrack());
                    LabTrackPlugin.RegeneratedSuite suite = LabTrackPlugin.parseJsonTestSuite(
                            problem, GroqChatClient.extractJsonObject(contentText), objectMapper, allowHarnessUpdate, nodeHarnessRunner);
                    if (suite != null && !suite.testCases().isEmpty()) {
                        return applyRegeneratedSuite(problem, suite);
                    }
                } catch (Exception e) {
                    log.warn("Groq model {} failed testcase regeneration: {}", model, e.getMessage());
                }
            }
        }

        List<TestCase> fallbackCases = generateHeuristicTestCases(problem);
        if (!fallbackCases.isEmpty()) {
            testCaseService.deleteAllTestCasesForProblem(problemId);
            List<TestCase> saved = new ArrayList<>();
            for (TestCase tc : fallbackCases) saved.add(testCaseService.addTestCase(problemId, tc));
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
        for (TestCase tc : suite.testCases()) saved.add(testCaseService.addTestCase(problem.getId(), tc));
        log.info("Regenerated {} verified test cases for '{}'", saved.size(), problem.getTitle());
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
            String tsStarter = problem.getStarterTemplates() != null
                    ? problem.getStarterTemplates().getOrDefault("TypeScript", "")
                    : "";
            return loadPromptResource("/prompts/test-regen-sdk.txt")
                    .replace("{{TITLE}}", String.valueOf(problem.getTitle()))
                    .replace("{{DIFFICULTY}}", String.valueOf(problem.getDifficulty()))
                    .replace("{{DESCRIPTION}}", String.valueOf(problem.getDescription()))
                    .replace("{{TS_STARTER}}", tsStarter);
        }

        StringBuilder constraintsSec = new StringBuilder();
        if (problem.getConstraints() != null && !problem.getConstraints().isEmpty()) {
            constraintsSec.append("Constraints:\n");
            problem.getConstraints().forEach(c -> constraintsSec.append("- ").append(c).append("\n"));
            constraintsSec.append("\n");
        }
        StringBuilder startersSec = new StringBuilder();
        if (problem.getStarterTemplates() != null && !problem.getStarterTemplates().isEmpty()) {
            startersSec.append("Function Signatures / Starter Templates:\n");
            if (problem.getStarterTemplates().containsKey("Java")) {
                startersSec.append("Java:\n```java\n").append(problem.getStarterTemplates().get("Java")).append("\n```\n");
            }
            String pyTemplate = problem.getStarterTemplates().getOrDefault("Python3", problem.getStarterTemplates().get("Python"));
            if (pyTemplate != null) {
                startersSec.append("Python3:\n```python\n").append(pyTemplate).append("\n```\n");
            }
            startersSec.append("\n");
        }

        return loadPromptResource("/prompts/test-regen-algorithms.txt")
                .replace("{{TITLE}}", String.valueOf(problem.getTitle()))
                .replace("{{DIFFICULTY}}", String.valueOf(problem.getDifficulty()))
                .replace("{{DESCRIPTION}}", String.valueOf(problem.getDescription()))
                .replace("{{CONSTRAINTS_SECTION}}", constraintsSec.toString())
                .replace("{{STARTERS_SECTION}}", startersSec.toString());
    }

    private List<TestCase> generateHeuristicTestCases(Problem problem) {
        List<TestCase> existing = testCaseService.getTestCasesByProblemId(problem.getId());
        if (existing != null && !existing.isEmpty()) return existing;
        if (problem.getTrack() != null) {
            LabTrackPlugin plugin = trackPlugins.get(problem.getTrack());
            if (plugin != null) return plugin.regenerateTestCasesOffline(problem);
        }
        if (problem.getTrack() == TrackType.SDK) {
            return SdkEngineeringJudge.createDefaultSdkSuite(problem);
        }
        return List.of(
                new TestCase("tc_" + problem.getId() + "_1", problem.getId(), "nums = [1, 2, 3]", "6", true, "Sample test scenario 1"),
                new TestCase("tc_" + problem.getId() + "_2", problem.getId(), "nums = [4, 5, 6]", "15", true, "Sample test scenario 2"),
                new TestCase("tc_" + problem.getId() + "_3", problem.getId(), "nums = [0]", "0", false, "Edge test scenario 3")
        );
    }

    String loadPromptResource(String path) {
        return promptCache.computeIfAbsent(path, p -> {
            try (InputStream in = AiProblemGeneratorService.class.getResourceAsStream(p)) {
                if (in == null) throw new IllegalStateException("Missing prompt resource: " + p);
                return new String(in.readAllBytes(), StandardCharsets.UTF_8);
            } catch (IOException e) {
                throw new IllegalStateException("Failed to load prompt resource: " + p, e);
            }
        });
    }

    FallbackProblemCatalog getFallbackCatalog() {
        return fallbackCatalog;
    }

    private static List<String> readCleanedTextList(JsonNode arrayNode) {
        if (arrayNode == null || !arrayNode.isArray()) return new ArrayList<>();
        List<String> list = new ArrayList<>(arrayNode.size());
        arrayNode.forEach(item -> list.add(cleanLatexMath(item.asText())));
        return list;
    }

    private static List<String> readTextList(JsonNode arrayNode) {
        if (arrayNode == null || !arrayNode.isArray()) return new ArrayList<>();
        List<String> list = new ArrayList<>(arrayNode.size());
        arrayNode.forEach(item -> list.add(item.asText()));
        return list;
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

    public static boolean isGenericDummy(String tmpl) {
        return StarterTemplateTranslator.isGenericDummy(tmpl);
    }

    public static void ensureAllStarterTemplates(Map<String, String> templates) {
        StarterTemplateTranslator.ensureAllStarterTemplates(templates);
    }

    public static StarterTemplateTranslator.ParsedMethod parseJavaMethod(String javaCode) {
        return StarterTemplateTranslator.parseJavaMethod(javaCode);
    }

    public static String convertJavaClassToJs(String javaCode) {
        return StarterTemplateTranslator.convertJavaClassToJs(javaCode);
    }

    public static String convertJavaClassToTs(String javaCode) {
        return StarterTemplateTranslator.convertJavaClassToTs(javaCode);
    }
}
