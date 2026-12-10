package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;

import java.io.IOException;
import java.io.InputStream;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Loads and instantiates externalized offline fallback problem catalogs per track.
 */
final class FallbackProblemCatalog {

    private static final String CATALOG_DIR = "/fallback-problems/";
    private static final Pattern ENDPOINT_PATTERN = Pattern.compile("(?<![\\w.-])(/(?:api|v[0-9]+)(?:/[a-zA-Z0-9_{}.-]+)+)");

    private record BundleRule(List<String> keywords, String easyKey, String mediumKey, String hardKey, String superHardKey) {
        BundleRule(List<String> keywords, String easyKey, String mediumKey, String hardKey) {
            this(keywords, easyKey, mediumKey, hardKey, null);
        }
    }
    private record SdkVariant(Difficulty difficulty, String category, String titleSuffix, boolean includeRetry) {}

    private static final List<SdkVariant> SDK_VARIANTS = List.of(
            new SdkVariant(Difficulty.EASY, "Transport & Auth", "Auth Transport Wrapper", false),
            new SdkVariant(Difficulty.EASY, "URL & Query Serialization", "Typed Query & Path Builder", false),
            new SdkVariant(Difficulty.EASY, "Response Parsing", "JSON Envelope Unwrapper", false),
            new SdkVariant(Difficulty.MEDIUM, "Resilience & Errors", "Resilient Retry & Error Mapping", true),
            new SdkVariant(Difficulty.MEDIUM, "Idempotency & Headers", "Idempotent Mutation Client", true),
            new SdkVariant(Difficulty.MEDIUM, "Concurrency Control", "In-Flight Request Deduplicator", true),
            new SdkVariant(Difficulty.HARD, "Pagination & SDK Design", "Typed Paginated SDK Client", true),
            new SdkVariant(Difficulty.HARD, "Streaming & Cursors", "Async Cursor Pagination Stream", true),
            new SdkVariant(Difficulty.HARD, "Fault Tolerance", "Circuit-Breaking SDK Transport", true),
            new SdkVariant(Difficulty.SUPER_HARD, "Resilience & Rate Limiting", "Token-Bucket + Circuit-Breaker Client", true),
            new SdkVariant(Difficulty.SUPER_HARD, "Offline Sync & Conflict", "Delta-Sync Idempotent Queue Client", true)
    );

    private static final Map<TrackType, String> TRACK_FILES = Map.of(
            TrackType.ALGORITHMS, "algorithms.json",
            TrackType.SYSTEMS, "systems.json",
            TrackType.DATABASE, "database.json",
            TrackType.SYS_DESIGN, "sys_design.json"
    );

    private static final Map<TrackType, List<BundleRule>> TRACK_RULES = Map.of(
            TrackType.ALGORITHMS, List.of(
                    new BundleRule(List.of("knowledge graph", "labeled property graph", "cypher", "tripartite", "rdf", "sparql", "graphrag", "neuro-symbolic", "triples", "entity resolution"),
                            "kg-easy", "kg-medium", "kg-hard"),
                    new BundleRule(List.of("neural", "deep learning", "gradient", "loss", "backprop", "weight", "activation", "layer", "cnn", "epoch"),
                            "dl-easy", "dl-medium", "dl-hard"),
                    new BundleRule(List.of("tree", "bst", "binary search tree", "leaf", "root", "ancestor", "traversal"),
                            "tree-easy", "tree-medium", "tree-hard"),
                    new BundleRule(List.of("graph", "bfs", "dfs", "dijkstra", "shortest path", "topological", "cycle"),
                            "graph-easy", "graph-medium", "graph-hard")
            ),
            TrackType.SYSTEMS, List.of(
                    new BundleRule(List.of("memory", "virtual memory", "page", "paging", "tlb", "cache frame", "swap"),
                            "token-bucket", "page-cache", "work-stealing"),
                    new BundleRule(List.of("lock-free", "atomic", "cas", "compare and swap", "treiber", "aba"),
                            "counter", "rw-lock", "lock-free-stack"),
                    new BundleRule(List.of("philosopher", "deadlock", "resource hierarchy", "circular wait", "dijkstra"),
                            "counter", "queue", "philosophers")
            ),
            TrackType.DATABASE, List.of(
                    new BundleRule(List.of("wal", "recovery", "aries", "log", "redo", "undo", "crash", "checkpoint", "lsn"),
                            "buffer-pool", "wal", "bplus-tree"),
                    new BundleRule(List.of("lsm", "sstable", "memtable", "compaction", "bloom", "leveldb", "rocksdb"),
                            "query-cost-optimizer", "wal", "lsm-memtable"),
                    new BundleRule(List.of("transaction", "acid", "isolation", "2pl", "locking", "concurrency control", "serializable", "mvcc"),
                            "buffer-pool", "two-phase-locking", "bplus-tree")
            ),
            TrackType.SYS_DESIGN, List.of(
                    new BundleRule(List.of("payment", "webhook", "transaction", "ledger", "idempotent", "kafka", "outbox"),
                            "rate-limiter", "url-shortener", "payment-webhook"),
                    new BundleRule(List.of("video", "streaming", "cdn", "hls", "transcoding", "media", "netflix"),
                            "rate-limiter", "notification-dispatcher", "video-streaming"),
                    new BundleRule(List.of("chat", "websocket", "notification", "realtime", "messaging", "push", "pubsub"),
                            "rate-limiter", "notification-dispatcher", "payment-webhook")
            )
    );

    private static final Map<TrackType, BundleRule> DEFAULT_BUNDLES = Map.of(
            TrackType.ALGORITHMS, new BundleRule(List.of(), "algo-easy", "algo-medium", "algo-hard", "algo-super-hard"),
            TrackType.SYSTEMS, new BundleRule(List.of(), "counter", "queue", "philosophers", "lock-free-ring"),
            TrackType.DATABASE, new BundleRule(List.of(), "buffer-pool", "wal", "bplus-tree", "ssi-lock-manager"),
            TrackType.SYS_DESIGN, new BundleRule(List.of(), "rate-limiter", "url-shortener", "payment-webhook", "distributed-consensus-kv")
    );

    private final ObjectMapper objectMapper;
    private final ProblemService problemService;
    private final TestCaseService testCaseService;
    private final Map<TrackType, JsonNode> catalogCache = new ConcurrentHashMap<>();

    FallbackProblemCatalog(ObjectMapper objectMapper, ProblemService problemService, TestCaseService testCaseService) {
        this.objectMapper = objectMapper;
        this.problemService = problemService;
        this.testCaseService = testCaseService;
    }

    List<Problem> generateProblems(TrackType trackType, String courseId, String documentId, String documentTitle,
                                   String content, int easyCount, int mediumCount, int hardCount) {
        return generateProblems(trackType, courseId, documentId, documentTitle, content,
                easyCount, mediumCount, hardCount, 0, Set.of());
    }

    List<Problem> generateProblems(TrackType trackType, String courseId, String documentId, String documentTitle,
                                   String content, int easyCount, int mediumCount, int hardCount,
                                   Set<String> excludedTitleKeys) {
        return generateProblems(trackType, courseId, documentId, documentTitle, content,
                easyCount, mediumCount, hardCount, 0, excludedTitleKeys);
    }

    List<Problem> generateProblems(TrackType trackType, String courseId, String documentId, String documentTitle,
                                   String content, int easyCount, int mediumCount, int hardCount,
                                   int superHardCount, Set<String> excludedTitleKeys) {
        TrackType resolvedTrack = trackType != null ? trackType : TrackType.ALGORITHMS;
        Set<String> usedKeys = new HashSet<>(excludedTitleKeys != null ? excludedTitleKeys : Set.of());
        if (resolvedTrack == TrackType.SDK) {
            return generateSdkProblems(courseId, documentId, documentTitle, content,
                    easyCount, mediumCount, hardCount, superHardCount, usedKeys);
        }

        String textLower = ((documentTitle != null ? documentTitle : "") + " " + (content != null ? content : ""))
                .toLowerCase(Locale.ROOT);
        BundleRule bundle = resolveBundle(resolvedTrack, textLower);
        String superHardKey = bundle.superHardKey() != null
                ? bundle.superHardKey()
                : DEFAULT_BUNDLES.getOrDefault(resolvedTrack, DEFAULT_BUNDLES.get(TrackType.ALGORITHMS)).superHardKey();

        int capacity = Math.max(0, easyCount) + Math.max(0, mediumCount) + Math.max(0, hardCount) + Math.max(0, superHardCount);
        List<Problem> created = new ArrayList<>(capacity);
        addDistinctPresets(created, resolvedTrack, Difficulty.EASY, bundle.easyKey(), easyCount, courseId, documentId, usedKeys);
        addDistinctPresets(created, resolvedTrack, Difficulty.MEDIUM, bundle.mediumKey(), mediumCount, courseId, documentId, usedKeys);
        addDistinctPresets(created, resolvedTrack, Difficulty.HARD, bundle.hardKey(), hardCount, courseId, documentId, usedKeys);
        addDistinctPresets(created, resolvedTrack, Difficulty.SUPER_HARD, superHardKey, superHardCount, courseId, documentId, usedKeys);
        return created;
    }

    static String normalizeTitleKey(String title) {
        if (title == null || title.isBlank()) return "";
        String stripped = title.trim().replaceFirst("^\\d+[.\\s):-]+", "");
        String cleaned = stripped.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim();
        return cleaned;
    }

    Problem instantiatePreset(TrackType trackType, String presetKey, String courseId, String documentId) {
        return instantiatePreset(trackType, presetKey, courseId, documentId, null);
    }

    private Problem instantiatePreset(TrackType trackType, String presetKey, String courseId, String documentId, String titleSuffix) {
        JsonNode catalog = catalogCache.computeIfAbsent(trackType, this::readCatalog);
        JsonNode spec = catalog.get(presetKey);
        if (spec == null || spec.isMissingNode()) {
            throw new IllegalStateException("Missing fallback preset '" + presetKey + "' in " + trackType);
        }

        Problem p = new Problem();
        String baseTitle = spec.path("title").asText();
        p.setTitle(titleSuffix != null && !titleSuffix.isBlank() ? baseTitle + " " + titleSuffix : baseTitle);
        p.setSlug(spec.path("slugPrefix").asText("problem") + "-" + UUID.randomUUID().toString().substring(0, 8));
        p.setDifficulty(Difficulty.valueOf(spec.path("difficulty").asText("MEDIUM")));
        p.setTrack(TrackType.fromString(spec.path("track").asText(trackType.name())));
        if (spec.hasNonNull("category")) p.setCategory(spec.get("category").asText());
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setDescription(spec.path("description").asText(""));
        p.setConstraints(readStringList(spec.get("constraints")));
        p.setInvariants(readStringList(spec.get("invariants")));
        p.setTags(readStringList(spec.get("tags")));
        if (spec.hasNonNull("testHarnessCode")) p.setTestHarnessCode(spec.get("testHarnessCode").asText());

        Map<String, String> templates = new LinkedHashMap<>();
        JsonNode tplNode = spec.get("starterTemplates");
        if (tplNode != null && tplNode.isObject()) {
            tplNode.fieldNames().forEachRemaining(lang -> templates.put(lang, tplNode.get(lang).asText("")));
        }
        p.setStarterTemplates(templates);

        Problem saved = problemService != null ? problemService.createProblem(p) : p;
        if (testCaseService != null && saved.getId() != null && spec.has("testCases") && spec.get("testCases").isArray()) {
            int idx = 1;
            for (JsonNode tcNode : spec.get("testCases")) {
                TestCase tc = new TestCase(
                        "tc_" + saved.getId() + "_" + idx,
                        saved.getId(),
                        tcNode.path("input").asText(""),
                        tcNode.path("expectedOutput").asText(""),
                        tcNode.path("sample").asBoolean(true),
                        tcNode.path("explanation").asText("")
                );
                testCaseService.addTestCase(saved.getId(), tc);
                idx++;
            }
        }
        return saved;
    }

    List<Problem> generateSdkProblems(String courseId, String documentId, String documentTitle, String content,
                                      int easyCount, int mediumCount, int hardCount) {
        return generateSdkProblems(courseId, documentId, documentTitle, content,
                easyCount, mediumCount, hardCount, 0, new HashSet<>());
    }

    List<Problem> generateSdkProblems(String courseId, String documentId, String documentTitle, String content,
                                      int easyCount, int mediumCount, int hardCount, Set<String> usedKeys) {
        return generateSdkProblems(courseId, documentId, documentTitle, content,
                easyCount, mediumCount, hardCount, 0, usedKeys);
    }

    List<Problem> generateSdkProblems(String courseId, String documentId, String documentTitle, String content,
                                      int easyCount, int mediumCount, int hardCount, int superHardCount, Set<String> usedKeys) {
        String endpointHint = extractFirstEndpointHint(content);
        String clientCls = sanitizeClassName(documentTitle);
        if (!clientCls.endsWith("Client")) clientCls = clientCls + "Client";

        int capacity = Math.max(0, easyCount) + Math.max(0, mediumCount) + Math.max(0, hardCount) + Math.max(0, superHardCount);
        List<Problem> out = new ArrayList<>(capacity);
        addDistinctSdkVariants(out, Difficulty.EASY, easyCount, courseId, documentId, documentTitle, clientCls, endpointHint, usedKeys);
        addDistinctSdkVariants(out, Difficulty.MEDIUM, mediumCount, courseId, documentId, documentTitle, clientCls, endpointHint, usedKeys);
        addDistinctSdkVariants(out, Difficulty.HARD, hardCount, courseId, documentId, documentTitle, clientCls, endpointHint, usedKeys);
        addDistinctSdkVariants(out, Difficulty.SUPER_HARD, superHardCount, courseId, documentId, documentTitle, clientCls, endpointHint, usedKeys);
        return out;
    }

    private void addDistinctSdkVariants(List<Problem> out, Difficulty difficulty, int count,
                                        String courseId, String documentId, String documentTitle,
                                        String clientCls, String endpointHint, Set<String> usedKeys) {
        if (count <= 0) return;
        List<SdkVariant> candidates = SDK_VARIANTS.stream()
                .filter(v -> v.difficulty() == difficulty)
                .toList();
        for (int i = 0; i < count; i++) {
            SdkVariant chosen = candidates.get(i % candidates.size());
            String candidateTitle = null;
            for (SdkVariant variant : candidates) {
                String t = clientCls + " — " + variant.titleSuffix() + " (" + endpointHint + ")";
                if (!usedKeys.contains(normalizeTitleKey(t))) {
                    chosen = variant;
                    candidateTitle = t;
                    break;
                }
            }
            if (candidateTitle == null) {
                String base = clientCls + " — " + chosen.titleSuffix() + " (" + endpointHint + ")";
                candidateTitle = base + " " + nextVariantSuffix(base, usedKeys);
            }
            usedKeys.add(normalizeTitleKey(candidateTitle));
            out.add(createSdkFallbackLab(courseId, documentId, documentTitle, difficulty, chosen.category(),
                    candidateTitle, clientCls, endpointHint, chosen.includeRetry()));
        }
    }

    private void addDistinctPresets(List<Problem> out, TrackType track, Difficulty difficulty,
                                    String preferredKey, int count, String courseId, String documentId,
                                    Set<String> usedKeys) {
        if (count <= 0) return;
        JsonNode catalog = getCatalog(track);
        List<String> candidateKeys = new ArrayList<>();
        if (preferredKey != null && catalog.has(preferredKey)) {
            candidateKeys.add(preferredKey);
        }
        catalog.fieldNames().forEachRemaining(k -> {
            if (!k.equals(preferredKey) && difficulty.name().equalsIgnoreCase(catalog.get(k).path("difficulty").asText())) {
                candidateKeys.add(k);
            }
        });
        if (candidateKeys.isEmpty() && preferredKey != null) {
            candidateKeys.add(preferredKey);
        }

        for (int i = 0; i < count; i++) {
            String selectedKey = candidateKeys.get(i % candidateKeys.size());
            String titleSuffix = null;
            boolean foundUnused = false;
            for (String key : candidateKeys) {
                String title = catalog.get(key).path("title").asText("");
                if (!usedKeys.contains(normalizeTitleKey(title))) {
                    selectedKey = key;
                    foundUnused = true;
                    break;
                }
            }
            if (!foundUnused) {
                String baseTitle = catalog.get(selectedKey).path("title").asText("Lab");
                titleSuffix = nextVariantSuffix(baseTitle, usedKeys);
            }
            Problem created = instantiatePreset(track, selectedKey, courseId, documentId, titleSuffix);
            usedKeys.add(normalizeTitleKey(created.getTitle()));
            out.add(created);
        }
    }

    private static String nextVariantSuffix(String baseTitle, Set<String> usedKeys) {
        int variant = 2;
        String suffix = "(Variant " + variant + ")";
        while (usedKeys.contains(normalizeTitleKey(baseTitle + " " + suffix))) {
            variant++;
            suffix = "(Variant " + variant + ")";
        }
        return suffix;
    }

    JsonNode getCatalog(TrackType trackType) {
        return catalogCache.computeIfAbsent(trackType, this::readCatalog);
    }

    static String sanitizeClassName(String title) {
        if (title == null || title.isBlank()) return "Solution";
        String clean = title.replaceAll("[^a-zA-Z0-9]+", " ").trim();
        StringBuilder sb = new StringBuilder();
        for (String word : clean.split("\\s+")) {
            if (!word.isEmpty()) {
                sb.append(Character.toUpperCase(word.charAt(0)));
                if (word.length() > 1) sb.append(word.substring(1));
            }
        }
        return sb.length() > 0 ? sb.toString() : "Solution";
    }

    private BundleRule resolveBundle(TrackType track, String textLower) {
        for (BundleRule rule : TRACK_RULES.getOrDefault(track, List.of())) {
            for (String kw : rule.keywords()) {
                if (textLower.contains(kw)) return rule;
            }
        }
        return DEFAULT_BUNDLES.getOrDefault(track, DEFAULT_BUNDLES.get(TrackType.ALGORITHMS));
    }

    private JsonNode readCatalog(TrackType track) {
        String file = TRACK_FILES.getOrDefault(track, "algorithms.json");
        String resourcePath = CATALOG_DIR + file;
        try (InputStream in = FallbackProblemCatalog.class.getResourceAsStream(resourcePath)) {
            if (in == null) throw new IllegalStateException("Missing fallback catalog: " + resourcePath);
            return objectMapper.readTree(in);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to load fallback catalog: " + resourcePath, e);
        }
    }

    private static List<String> readStringList(JsonNode arrayNode) {
        if (arrayNode == null || !arrayNode.isArray()) return new ArrayList<>();
        List<String> list = new ArrayList<>(arrayNode.size());
        arrayNode.forEach(item -> list.add(item.asText()));
        return list;
    }

    private static String extractFirstEndpointHint(String content) {
        if (content == null || content.isBlank()) return "/v1/resources";
        Matcher m = ENDPOINT_PATTERN.matcher(content);
        return m.find() ? m.group(1) : "/v1/resources";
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
        p.setDescription("""
                Based on **%s**, implement `%s.request(path, options)` targeting endpoint `%s`.

                ### Requirements
                - Join `baseUrl` and `path` safely without duplicate slashes.
                - Attach `Authorization: Bearer <token>` when `getToken?.()` returns a token.
                - %s
                - Map non-2xx responses to an `Error` carrying `.status = res.status`.
                """.formatted(docTitle, clientCls, endpointPath,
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

        Problem saved = problemService != null ? problemService.createProblem(p) : p;
        if (testCaseService != null && saved.getId() != null) {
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
        }
        return saved;
    }
}
