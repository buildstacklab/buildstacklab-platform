package com.leetcode.problem.config;

import com.leetcode.problem.model.*;
import com.leetcode.problem.repository.CourseDocumentRepository;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.SubmissionRepository;
import com.leetcode.problem.repository.TestCaseRepository;
import com.leetcode.problem.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.*;

@Configuration
public class DataInitializer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DataInitializer.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final ProblemRepository problemRepository;
    private final CourseRepository courseRepository;
    private final CourseDocumentRepository courseDocumentRepository;
    private final TestCaseRepository testCaseRepository;
    private final SubmissionRepository submissionRepository;
    private final DataSource dataSource;
    private final SdkCurriculumSeeder sdkCurriculumSeeder;

    @Value("${bootstrap.admin.email:}")
    private String bootstrapAdminEmail;

    @Value("${bootstrap.admin.password:}")
    private String bootstrapAdminPassword;

    @Value("${bootstrap.admin.name:Platform Admin}")
    private String bootstrapAdminName;

    public DataInitializer(UserRepository userRepository,
                           PasswordEncoder passwordEncoder,
                           ProblemRepository problemRepository,
                           CourseRepository courseRepository,
                           CourseDocumentRepository courseDocumentRepository,
                           TestCaseRepository testCaseRepository,
                           SubmissionRepository submissionRepository,
                           DataSource dataSource,
                           SdkCurriculumSeeder sdkCurriculumSeeder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.problemRepository = problemRepository;
        this.courseRepository = courseRepository;
        this.courseDocumentRepository = courseDocumentRepository;
        this.testCaseRepository = testCaseRepository;
        this.submissionRepository = submissionRepository;
        this.dataSource = dataSource;
        this.sdkCurriculumSeeder = sdkCurriculumSeeder;
    }

    @Override
    @Transactional
    public void run(String... args) {
        widenLegacyTrackColumn();
        purgeDemoAccounts();
        seedPrimaryAccounts();
        cleanupHardcodedSystemsProblems();
        healTrackTypes();
        sdkCurriculumSeeder.seedIfEmpty();
        sanitizeAndBalanceExistingProblems();
        log.info("Database initialized cleanly. Self-service registration active.");
    }

    /**
     * Widens legacy H2 ENUM columns on problems.track to VARCHAR(32) so newly added TrackType values (e.g. SDK) work cleanly.
     */
    void widenLegacyTrackColumn() {
        try (Connection conn = dataSource.getConnection();
             Statement st = conn.createStatement();
             ResultSet rs = st.executeQuery(
                     "SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS " +
                             "WHERE UPPER(TABLE_NAME) = 'PROBLEMS' AND UPPER(COLUMN_NAME) = 'TRACK'")) {
            if (rs.next()) {
                String dataType = rs.getString(1);
                if (dataType != null && dataType.toUpperCase(Locale.ROOT).contains("ENUM")) {
                    st.execute("ALTER TABLE problems ALTER COLUMN track VARCHAR(32)");
                    log.info("Migrated legacy problems.track column from {} to VARCHAR(32)", dataType);
                }
            }
        } catch (Exception e) {
            log.warn("Track column migration check skipped: {}", e.getMessage());
        }
    }

    private void seedPrimaryAccounts() {
        if (bootstrapAdminEmail == null || bootstrapAdminEmail.isBlank()
                || bootstrapAdminPassword == null || bootstrapAdminPassword.length() < 8) {
            return;
        }
        String normalizedEmail = bootstrapAdminEmail.trim().toLowerCase(Locale.ROOT);
        if (!userRepository.existsByEmail(normalizedEmail)) {
            String userId = "usr_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
            String fullName = (bootstrapAdminName != null && !bootstrapAdminName.isBlank())
                    ? bootstrapAdminName.trim()
                    : "Platform Admin";
            userRepository.save(new User(
                    userId,
                    normalizedEmail,
                    passwordEncoder.encode(bootstrapAdminPassword),
                    fullName,
                    UserRole.ADMIN
            ));
            log.info("Bootstrapped configured admin account {}", normalizedEmail);
        }
    }

    private void purgeDemoAccounts() {
        String[] demoEmails = {
            "pavan@buildstacklab.io",
            "pavan@learning.io",
            "alice@example.com",
            "bob@example.com",
            "pavan.new@example.com"
        };
        for (String email : demoEmails) {
            userRepository.findByEmail(email).ifPresent(user -> {
                userRepository.delete(user);
                log.info("Purged demo user: {}", email);
            });
        }
    }

    private void sanitizeAndBalanceExistingProblems() {
        List<Problem> list = problemRepository.findAll();
        Map<String, List<Problem>> docProblems = new LinkedHashMap<>();

        for (Problem p : list) {
            boolean changed = false;
            if (p.getDescription() != null && (p.getDescription().contains("$") || p.getDescription().contains("\\text"))) {
                p.setDescription(com.leetcode.problem.service.AiProblemGeneratorService.cleanLatexMath(p.getDescription()));
                changed = true;
            }
            if (p.getTitle() != null && p.getTitle().contains("$")) {
                p.setTitle(com.leetcode.problem.service.AiProblemGeneratorService.cleanLatexMath(p.getTitle()));
                changed = true;
            }
            if (p.getConstraints() != null) {
                List<String> cleanedConstraints = new ArrayList<>();
                for (String c : p.getConstraints()) {
                    cleanedConstraints.add(com.leetcode.problem.service.AiProblemGeneratorService.cleanLatexMath(c));
                }
                p.setConstraints(cleanedConstraints);
                changed = true;
            }
            if (p.getInvariants() != null) {
                List<String> cleanedInvariants = new ArrayList<>();
                for (String inv : p.getInvariants()) {
                    cleanedInvariants.add(com.leetcode.problem.service.AiProblemGeneratorService.cleanLatexMath(inv));
                }
                p.setInvariants(cleanedInvariants);
                changed = true;
            }

            if (p.getStarterTemplates() != null) {
                if (p.getTrack() == TrackType.SDK) {
                    String cpp = p.getStarterTemplates().get("C++");
                    if (cpp != null && com.leetcode.problem.service.AiProblemGeneratorService.isGenericDummy(cpp)) {
                        p.getStarterTemplates().remove("C++");
                        changed = true;
                    }
                    if (com.leetcode.problem.service.CodeTemplateFormatter.needsFormatting(p.getStarterTemplates())) {
                        com.leetcode.problem.service.CodeTemplateFormatter.normalizeMap(p.getStarterTemplates());
                        changed = true;
                    }
                } else {
                    String oldJs = p.getStarterTemplates().get("JavaScript");
                    String oldTs = p.getStarterTemplates().get("TypeScript");
                    com.leetcode.problem.service.AiProblemGeneratorService.ensureAllStarterTemplates(p.getStarterTemplates());
                    String newJs = p.getStarterTemplates().get("JavaScript");
                    String newTs = p.getStarterTemplates().get("TypeScript");
                    if (!Objects.equals(oldJs, newJs) || !Objects.equals(oldTs, newTs)) {
                        changed = true;
                    }
                }
            }

            if (changed) {
                problemRepository.save(p);
            }

            if (p.getDocumentId() != null && !p.getDocumentId().isBlank()) {
                docProblems.computeIfAbsent(p.getDocumentId(), k -> new ArrayList<>()).add(p);
            }

            // Heal any SYS_DESIGN test cases that are algorithmic dummy cases ([1, 2, 3])
            if (p.getTrack() == TrackType.SYS_DESIGN) {
                List<TestCase> tcs = testCaseRepository.findByProblemId(p.getId());
                boolean hasDummy = tcs.isEmpty() || tcs.stream().anyMatch(tc -> tc.getInput() != null && tc.getInput().contains("[1, 2, 3]"));
                if (hasDummy) {
                    testCaseRepository.deleteByProblemId(p.getId());
                    testCaseRepository.save(new TestCase(
                            "tc_" + p.getId() + "_1", p.getId(),
                            "throughput = 100K QPS, clients = 64, window = 1000ms", "Result: SLA_VERIFIED (0 dropped, P99 < 5ms)", true,
                            "High-throughput sliding window and rate invariants verification under standard scale."
                    ));
                    testCaseRepository.save(new TestCase(
                            "tc_" + p.getId() + "_2", p.getId(),
                            "scale = 500K QPS, clients = 512, partition_event = HIGH_CONTENTION", "Result: ARCHITECTURE_VERIFIED (Zero cascade failure, SLA preserved)", true,
                            "Fault tolerance, burst contention, and backpressure invariant verification."
                    ));
                    log.info("Healed System Design LLD test cases for problem: {}", p.getId());
                }
            }
        }

        // Balance any document clusters where all generated problems were mistakenly tagged HARD
        for (Map.Entry<String, List<Problem>> entry : docProblems.entrySet()) {
            List<Problem> probs = entry.getValue();
            if (probs.size() >= 3) {
                boolean allHard = probs.stream().allMatch(p -> p.getDifficulty() == Difficulty.HARD);
                if (allHard) {
                    probs.get(0).setDifficulty(Difficulty.EASY);
                    probs.get(1).setDifficulty(Difficulty.MEDIUM);
                    probs.get(2).setDifficulty(Difficulty.HARD);
                    problemRepository.saveAll(probs);
                    log.info("Balanced difficulty tiers for document {}: 1 EASY, 1 MEDIUM, 1 HARD", entry.getKey());
                }
            }
        }
    }

    private void healTrackTypes() {
        List<Problem> list = problemRepository.findAll();
        for (Problem p : list) {
            if (p.getTrack() == null) {
                p.setTrack(TrackType.ALGORITHMS);
                problemRepository.save(p);
            }
        }
    }



    @Transactional
    public void cleanupHardcodedSystemsProblems() {
        for (String id : Arrays.asList("sys_1", "sys_2", "sys_3", "sys_4", "sys_5")) {
            if (problemRepository.existsById(id)) {
                try {
                    testCaseRepository.deleteByProblemId(id);
                    submissionRepository.deleteByProblemId(id);
                    problemRepository.deleteById(id);
                    log.info("Purged hardcoded baseline systems lab from database: {}", id);
                } catch (Exception e) {
                    log.warn("Failed to delete problem {}: {}", id, e.getMessage());
                }
            }
        }
    }

    @Transactional
    public void seedSysDesignBlueprints() {
        if (!problemRepository.findByTrack(TrackType.SYS_DESIGN).isEmpty()) {
            return;
        }

        String courseId = "course_knowledgegraph";
        String docId = "doc_sysdesign_hld_foundations";

        if (!courseDocumentRepository.existsById(docId)) {
            CourseDocument doc = new CourseDocument();
            doc.setId(docId);
            doc.setCourseId(courseId);
            doc.setTitle("High_Scale_Distributed_Systems_HLD_Architectures_Paper.pdf");
            doc.setFilename("High_Scale_Distributed_Systems_HLD_Architectures_Paper.pdf");
            doc.setTrack("SYS_DESIGN");
            doc.setStatus("READY");
            doc.setFileSize(412890L);
            doc.setProblemIds(Arrays.asList("sd_1", "sd_2", "sd_3", "sd_4", "sd_5"));
            courseDocumentRepository.save(doc);
            log.info("Seeded canonical System Design literature document: {}", docId);
        }

        // Blueprint 1: Distributed Rate Limiter
        Problem sd1 = new Problem();
        sd1.setId("sd_1");
        sd1.setTitle("Distributed Rate Limiter (Token Bucket / Redis Cluster)");
        sd1.setSlug("distributed-rate-limiter-token-bucket");
        sd1.setDifficulty(Difficulty.HARD);
        sd1.setTrack(TrackType.SYS_DESIGN);
        sd1.setCategory("Distributed Systems");
        sd1.setCourseId(courseId);
        sd1.setDocumentId(docId);
        sd1.setDescription("""
            Design a global, fault-tolerant rate limiting service to protect downstream microservices from denial-of-service, abuse, and burst traffic.

            ### Core Requirements:
            - Support per-user, per-IP, and per-API-key rate limits (e.g. 100 requests / second).
            - Ultra-low latency overhead: Rate evaluation must finish in < 3ms.
            - High availability: If the rate limiter encounters an error, fail-open to avoid service downtime.
            - Distributed synchronization: Prevent race conditions when concurrent requests hit different edge nodes.
            """);
        sd1.setInvariants(Arrays.asList(
            "Define functional & non-functional requirements (throughput, latency, accuracy)",
            "Algorithm selection: Token Bucket vs Leaky Bucket vs Sliding Window Counter",
            "Data model in Redis: Key format, TTL, and Lua script atomicity",
            "Handling distributed clocks & Redis cluster partition synchronization",
            "Monitoring & Alerting: 429 Too Many Requests rate vs error rate"
        ));
        sd1.setTestHarnessCode("""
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
                {"dimension": "Token Bucket vs Sliding Window Counter", "decision": "Sliding Window Counter in Redis Lua", "rationale": "Avoids token refill background overhead; guarantees boundary burst protection with minimal memory footprint (hash map per key)."},
                {"dimension": "Fail-Open vs Fail-Closed", "decision": "Fail-Open (Availability over strict rate limiting)", "rationale": "In distributed failures, dropping legitimate paying customer requests is worse than temporarily allowing slight excess traffic."},
                {"dimension": "Local In-Memory Cache vs Centralized Redis", "decision": "Hybrid (Local cache filter + Centralized Redis)", "rationale": "Local cache immediately blocks repeatedly offending IPs without consuming Redis network bandwidth."}
              ],
              "interviewChecklist": [
                "Define functional & non-functional requirements (throughput, latency, accuracy)",
                "Algorithm selection: Token Bucket vs Leaky Bucket vs Sliding Window Counter",
                "Data model in Redis: Key format, TTL, and Lua script atomicity",
                "Handling distributed clocks & Redis cluster partition synchronization",
                "Monitoring & Alerting: 429 Too Many Requests rate vs error rate"
              ]
            }
            """);
        Map<String, String> sd1Tpls = new HashMap<>();
        sd1Tpls.put("Java", """
            import java.util.concurrent.ConcurrentHashMap;
            import java.util.concurrent.atomic.AtomicLong;

            public class DistributedRateLimiter {
                // Low-Level Design (LLD): In-Memory Sliding Window / Token Bucket
                private final long maxCapacity;
                private final long refillRatePerSec;
                private final ConcurrentHashMap<String, Long> userTokens = new ConcurrentHashMap<>();
                private final ConcurrentHashMap<String, Long> lastRefillTimes = new ConcurrentHashMap<>();

                public DistributedRateLimiter(long maxCapacity, long refillRatePerSec) {
                    this.maxCapacity = maxCapacity;
                    this.refillRatePerSec = refillRatePerSec;
                }

                public boolean allowRequest(String clientId) {
                    long now = System.currentTimeMillis();
                    // TODO: Implement atomic token refill and consumption
                    return true;
                }
            }
            """);
        sd1Tpls.put("Python3", """
            import time
            from typing import Dict

            class DistributedRateLimiter:
                # Low-Level Design (LLD): Token Bucket Rate Limiter
                def __init__(self, max_capacity: int, refill_rate_per_sec: int):
                    self.max_capacity = max_capacity
                    self.refill_rate_per_sec = refill_rate_per_sec
                    self.user_tokens: Dict[str, float] = {}
                    self.last_refill: Dict[str, float] = {}

                def allow_request(self, client_id: str) -> bool:
                    now = time.time()
                    # TODO: Implement token refill and check availability
                    return True
            """);
        sd1Tpls.put("C++", """
            #include <string>
            #include <unordered_map>
            #include <mutex>
            #include <chrono>

            class DistributedRateLimiter {
            private:
                long maxCapacity;
                long refillRatePerSec;
                std::unordered_map<std::string, double> tokens;
                std::unordered_map<std::string, std::chrono::steady_clock::time_point> lastRefill;
                std::mutex mtx;

            public:
                DistributedRateLimiter(long capacity, long refillRate)
                    : maxCapacity(capacity), refillRatePerSec(refillRate) {}

                bool allowRequest(const std::string& clientId) {
                    std::lock_guard<std::mutex> lock(mtx);
                    // TODO: Implement atomic sliding window check
                    return true;
                }
            };
            """);
        sd1.setStarterTemplates(sd1Tpls);
        problemRepository.save(sd1);

        // Blueprint 2: Distributed URL Shortener
        Problem sd2 = new Problem();
        sd2.setId("sd_2");
        sd2.setTitle("Distributed URL Shortener (TinyURL & Base62 / Snowflake)");
        sd2.setSlug("distributed-url-shortener-tinyurl");
        sd2.setDifficulty(Difficulty.MEDIUM);
        sd2.setTrack(TrackType.SYS_DESIGN);
        sd2.setCategory("Distributed Systems");
        sd2.setCourseId(courseId);
        sd2.setDocumentId(docId);
        sd2.setDescription("""
            Design a scalable URL shortening service capable of creating custom or short 7-character aliases and redirecting clients with sub-10ms latency.

            ### Core Requirements:
            - Generates unique short URLs using Base62 encoding (letters A-Z, a-z, 0-9).
            - Redirection: HTTP 301 (Permanent) vs 302 (Found) redirect to original destination.
            - Scalability: 100M new URLs per day with 1 Billion daily redirections.
            - Analytics: Tracking click counts, referral origins, and user agent metrics asynchronously.
            """);
        sd2.setInvariants(Arrays.asList(
            "Capacity math: 100M writes/day = ~1,160 writes/sec; 10:1 read ratio = ~11,600 reads/sec",
            "Base62 encoding capacity: 62^7 = ~3.5 Trillion unique URLs",
            "Cache memory sizing: 20% hot URLs cached in memory",
            "Handling expired links and tombstone cleanup without locking tables"
        ));
        sd2.setTestHarnessCode("""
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
                {"name": "KGS / Snowflake ID", "role": "Guarantees collision-free 64-bit integer generation", "tech": "Twitter Snowflake / ZooKeeper", "icon": "Cpu"},
                {"name": "Redis Cache Tier", "role": "Caches top 20% hottest URLs (80-20 Pareto Rule)", "tech": "Redis Sentinel Cluster", "icon": "Zap"},
                {"name": "Distributed DB", "role": "Partitioned primary storage indexed on short_key", "tech": "Cassandra / PostgreSQL (Sharded)", "icon": "Database"},
                {"name": "Kafka Analytics", "role": "Async stream for redirect click analytics & telemetry", "tech": "Apache Kafka + ClickHouse", "icon": "Layers"}
              ],
              "keyTradeoffs": [
                {"dimension": "MD5/SHA256 Hash Truncation vs Key Generation Service (KGS)", "decision": "Pre-generated Snowflake / KGS 64-bit ID + Base62", "rationale": "Hash truncation causes frequent hash collisions requiring retry loops; Snowflake ID guarantees mathematical uniqueness."},
                {"dimension": "HTTP 301 (Permanent) vs HTTP 302 (Temporary) Redirect", "decision": "HTTP 302 Temporary Redirect", "rationale": "HTTP 301 is cached by the client browser, preventing your analytics pipeline from tracking subsequent clicks."},
                {"dimension": "Database Selection: Relational vs NoSQL", "decision": "NoSQL Key-Value / Wide-Column (Cassandra or DynamoDB)", "rationale": "No relational joins required; needs horizontal sharding and predictable sub-5ms single-key lookups."}
              ],
              "interviewChecklist": [
                "Capacity math: 100M writes/day = ~1,160 writes/sec; 10:1 read ratio = ~11,600 reads/sec",
                "Base62 encoding capacity: 62^7 = ~3.5 Trillion unique URLs",
                "Cache memory sizing: 20% hot URLs cached in memory",
                "Handling expired links and tombstone cleanup without locking tables"
              ]
            }
            """);
        Map<String, String> sd2Tpls = new HashMap<>();
        sd2Tpls.put("Java", """
            public class Base62Encoder {
                private static final String BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

                // Low-Level Design (LLD): Bijective Base62 Encoder & Decoder
                public String encode(long numericId) {
                    // TODO: Encode 64-bit numeric ID into Base62 string (e.g. 7 characters)
                    StringBuilder sb = new StringBuilder();
                    return sb.toString();
                }

                public long decode(String shortUrl) {
                    // TODO: Decode Base62 string back into unique 64-bit numeric ID
                    return 0L;
                }
            }
            """);
        sd2Tpls.put("Python3", """
            class Base62Encoder:
                BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"

                # Low-Level Design (LLD): Bijective Base62 Encoder & Decoder
                def encode(self, numeric_id: int) -> str:
                    # TODO: Convert integer ID to 7-character Base62 string
                    return ""

                def decode(self, short_url: str) -> int:
                    # TODO: Convert Base62 short URL back to numeric ID
                    return 0
            """);
        sd2Tpls.put("C++", """
            #include <string>
            #include <algorithm>

            class Base62Encoder {
            private:
                const std::string BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

            public:
                // Low-Level Design (LLD): Bijective Base62 Encoder & Decoder
                std::string encode(long long numericId) {
                    // TODO: Encode numeric ID to Base62
                    return "";
                }

                long long decode(const std::string& shortUrl) {
                    // TODO: Decode Base62 to numeric ID
                    return 0LL;
                }
            };
            """);
        sd2.setStarterTemplates(sd2Tpls);
        problemRepository.save(sd2);

        // Blueprint 3: Idempotent Payment Webhook Processing Engine
        Problem sd3 = new Problem();
        sd3.setId("sd_3");
        sd3.setTitle("Idempotent Payment Webhook Processing Engine");
        sd3.setSlug("idempotent-payment-webhook-processing-engine");
        sd3.setDifficulty(Difficulty.HARD);
        sd3.setTrack(TrackType.SYS_DESIGN);
        sd3.setCategory("Financial & Idempotency");
        sd3.setCourseId(courseId);
        sd3.setDocumentId(docId);
        sd3.setDescription("""
            Build an enterprise-grade payment webhook ingestion pipeline ensuring exactly-once business execution and resilience against network timeouts.

            ### Core Requirements:
            - **Idempotency Guarantee**: Multiple webhooks with the same Idempotency Key (e.g. Stripe `evt_xxx`) must never charge or refund twice.
            - **Transactional Outbox**: Reliably publish events to Kafka without two-phase commit (2PC) bottlenecks.
            - **Dead Letter Queue (DLQ)**: Quarantine poisoned messages after 3 exponential backoff retries.
            """);
        sd3.setInvariants(Arrays.asList(
            "HMAC signature verification before payload processing",
            "Idempotency state machine: STARTED -> PROCESSING -> COMPLETED | FAILED",
            "Exponential backoff with jitter for transient payment gateway errors",
            "Double-entry bookkeeping table invariants"
        ));
        sd3.setTestHarnessCode("""
            {
              "scale": "10,000 Tx/sec | Zero Double-Charging",
              "defaultDau": 5000000,
              "defaultReadsPerUser": 10,
              "defaultWritesPerUser": 2,
              "defaultPayloadKb": 4.0,
              "retentionYears": 7,
              "architectureNodes": [
                {"name": "Webhook Ingress", "role": "Signature verification (HMAC-SHA256) and deduplication", "tech": "Spring Boot / Envoy", "icon": "Server"},
                {"name": "Idempotency Store", "role": "Atomically locks idempotency key (Acquire Lock -> Execute -> Store Result)", "tech": "Redis Distributed Lock (Redlock)", "icon": "Zap"},
                {"name": "Ledger DB", "role": "ACID double-entry ledger with Transactional Outbox table", "tech": "PostgreSQL (Serializable)", "icon": "Database"},
                {"name": "Debezium CDC", "role": "Captures outbox inserts and streams to Kafka topics", "tech": "Debezium + Kafka Connect", "icon": "Layers"},
                {"name": "Payment Workers", "role": "Asynchronously process fulfillment and receipt emails", "tech": "Go Worker Fleet", "icon": "Cpu"}
              ],
              "keyTradeoffs": [
                {"dimension": "Distributed Transactions (2PC) vs Transactional Outbox", "decision": "Transactional Outbox Pattern with CDC", "rationale": "Two-phase commit is prone to blocking coordinator crashes and high latency; Outbox pattern ensures guaranteed at-least-once message delivery using native DB transactions."},
                {"dimension": "Distributed Locking: Redis Redlock vs DB Unique Constraint", "decision": "DB Unique Constraint as Ultimate Truth + Redis for Fast Rejection", "rationale": "Redis lock filters concurrent duplicate bursts immediately; database UNIQUE(idempotency_key) guarantees absolute consistency."}
              ],
              "interviewChecklist": [
                "HMAC signature verification before payload processing",
                "Idempotency state machine: STARTED -> PROCESSING -> COMPLETED | FAILED",
                "Exponential backoff with jitter for transient payment gateway errors",
                "Double-entry bookkeeping table invariants"
              ]
            }
            """);
        Map<String, String> sd3Tpls = new HashMap<>();
        sd3Tpls.put("Java", """
            import java.util.concurrent.ConcurrentHashMap;

            public class IdempotentWebhookProcessor {
                public enum State { PROCESSING, COMPLETED, FAILED }

                // Low-Level Design (LLD): Idempotency State Machine
                private final ConcurrentHashMap<String, State> idempotencyStore = new ConcurrentHashMap<>();

                public boolean processPaymentEvent(String eventId, String payload) {
                    State previous = idempotencyStore.putIfAbsent(eventId, State.PROCESSING);
                    if (previous != null) {
                        return false; // Duplicate rejected
                    }
                    try {
                        // TODO: Execute idempotent transaction
                        idempotencyStore.put(eventId, State.COMPLETED);
                        return true;
                    } catch (Exception e) {
                        idempotencyStore.put(eventId, State.FAILED);
                        return false;
                    }
                }
            }
            """);
        sd3Tpls.put("Python3", """
            from enum import Enum
            from typing import Dict

            class State(Enum):
                PROCESSING = 1
                COMPLETED = 2
                FAILED = 3

            class IdempotentWebhookProcessor:
                # Low-Level Design (LLD): Idempotency State Machine
                def __init__(self):
                    self.store: Dict[str, State] = {}

                def process_payment_event(self, event_id: str, payload: str) -> bool:
                    if event_id in self.store:
                        return False # Duplicate event
                    self.store[event_id] = State.PROCESSING
                    # TODO: Execute transaction safely
                    self.store[event_id] = State.COMPLETED
                    return True
            """);
        sd3Tpls.put("C++", """
            #include <string>
            #include <unordered_map>
            #include <mutex>

            enum class State { PROCESSING, COMPLETED, FAILED };

            class IdempotentWebhookProcessor {
            private:
                std::unordered_map<std::string, State> store;
                std::mutex mtx;

            public:
                bool processPaymentEvent(const std::string& eventId, const std::string& payload) {
                    std::lock_guard<std::mutex> lock(mtx);
                    if (store.find(eventId) != store.end()) {
                        return false;
                    }
                    store[eventId] = State.PROCESSING;
                    // TODO: Execute idempotent transaction
                    store[eventId] = State.COMPLETED;
                    return true;
                }
            };
            """);
        sd3.setStarterTemplates(sd3Tpls);
        problemRepository.save(sd3);

        // Blueprint 4: Real-Time Notification & Live Chat Dispatcher
        Problem sd4 = new Problem();
        sd4.setId("sd_4");
        sd4.setTitle("Real-Time Notification & Live Chat Dispatcher");
        sd4.setSlug("real-time-notification-live-chat-dispatcher");
        sd4.setDifficulty(Difficulty.HARD);
        sd4.setTrack(TrackType.SYS_DESIGN);
        sd4.setCategory("Real-Time & Messaging");
        sd4.setCourseId(courseId);
        sd4.setDocumentId(docId);
        sd4.setDescription("""
            Design a high-scale real-time push notification and messaging platform supporting millions of concurrent persistent WebSocket connections.

            ### Core Requirements:
            - Persistent bi-directional connections for desktop and web clients.
            - Push notification gateway fallback (Apple APNs / Google FCM) when user is offline.
            - Pub/Sub message broker to route messages to whichever server holds the recipient's socket.
            """);
        sd4.setInvariants(Arrays.asList(
            "C10K and C1000K problem: Linux file descriptors (ulimit) and epoll socket handling",
            "Heartbeat keep-alive pings to detect half-open TCP connections",
            "Message ordering: Monotonically increasing sequence IDs per chat room"
        ));
        sd4.setTestHarnessCode("""
            {
              "scale": "10M Concurrent WebSockets | < 100ms Delivery",
              "defaultDau": 30000000,
              "defaultReadsPerUser": 40,
              "defaultWritesPerUser": 8,
              "defaultPayloadKb": 1.0,
              "retentionYears": 2,
              "architectureNodes": [
                {"name": "WebSocket Gateways", "role": "Manages 100k persistent socket connections per node", "tech": "Netty / Node.js Cluster", "icon": "Server"},
                {"name": "Session Registry", "role": "Tracks UserID -> Gateway Server Mapping", "tech": "Redis Cluster", "icon": "Zap"},
                {"name": "Kafka / Redis PubSub", "role": "Broadcasts messages across gateway cluster", "tech": "Apache Kafka / RabbitMQ", "icon": "Layers"},
                {"name": "Push Dispatcher", "role": "Dispatches APNs/FCM alerts when user socket is disconnected", "tech": "Go Push Service", "icon": "Globe"},
                {"name": "Message Archive", "role": "Stores chat history partitioned by conversation_id", "tech": "ScyllaDB / Cassandra", "icon": "Database"}
              ],
              "keyTradeoffs": [
                {"dimension": "Long Polling vs SSE vs WebSockets", "decision": "WebSockets for Chat; SSE for One-Way Notifications", "rationale": "WebSockets offer lowest full-duplex framing overhead (2 bytes per frame) for active typing/chat; SSE works seamlessly over HTTP/2 for unidirectional notifications."},
                {"dimension": "Presence Status: Heartbeat ping vs Pub/Sub broadcast", "decision": "Batched Heartbeat with Redis TTL", "rationale": "Broadcasting every user status change to every contact causes O(N^2) message explosion; pull-on-demand or batched presence is far more scalable."}
              ],
              "interviewChecklist": [
                "C10K and C1000K problem: Linux file descriptors (ulimit) and epoll socket handling",
                "Heartbeat keep-alive pings to detect half-open TCP connections",
                "Message ordering: Monotonically increasing sequence IDs per chat room"
              ]
            }
            """);
        Map<String, String> sd4Tpls = new HashMap<>();
        sd4Tpls.put("Java", """
            import java.util.concurrent.ConcurrentHashMap;
            import java.util.Set;

            public class WebSocketSessionRouter {
                // Low-Level Design (LLD): Session Registry & Room Fanout Router
                private final ConcurrentHashMap<String, String> userToServer = new ConcurrentHashMap<>();
                private final ConcurrentHashMap<String, Set<String>> roomUsers = new ConcurrentHashMap<>();

                public void registerSession(String userId, String serverNodeId) {
                    userToServer.put(userId, serverNodeId);
                }

                public String getDestinationServer(String userId) {
                    return userToServer.get(userId);
                }
            }
            """);
        sd4Tpls.put("Python3", """
            from typing import Dict, Set

            class WebSocketSessionRouter:
                # Low-Level Design (LLD): Session Registry & Room Fanout Router
                def __init__(self):
                    self.user_to_server: Dict[str, str] = {}
                    self.room_users: Dict[str, Set[str]] = {}

                def register_session(self, user_id: str, server_node_id: str):
                    self.user_to_server[user_id] = server_node_id

                def get_destination_server(self, user_id: str) -> str:
                    return self.user_to_server.get(user_id, "")
            """);
        sd4Tpls.put("C++", """
            #include <string>
            #include <unordered_map>
            #include <mutex>

            class WebSocketSessionRouter {
            private:
                std::unordered_map<std::string, std::string> userToServer;
                std::mutex mtx;

            public:
                void registerSession(const std::string& userId, const std::string& serverNodeId) {
                    std::lock_guard<std::mutex> lock(mtx);
                    userToServer[userId] = serverNodeId;
                }

                std::string getDestinationServer(const std::string& userId) {
                    std::lock_guard<std::mutex> lock(mtx);
                    auto it = userToServer.find(userId);
                    return it != userToServer.end() ? it->second : "";
                }
            };
            """);
        sd4.setStarterTemplates(sd4Tpls);
        problemRepository.save(sd4);

        // Blueprint 5: Global Video Streaming Platform
        Problem sd5 = new Problem();
        sd5.setId("sd_5");
        sd5.setTitle("Global Video Streaming Platform (Netflix / YouTube CDN)");
        sd5.setSlug("global-video-streaming-platform-cdn");
        sd5.setDifficulty(Difficulty.HARD);
        sd5.setTrack(TrackType.SYS_DESIGN);
        sd5.setCategory("Media Streaming");
        sd5.setCourseId(courseId);
        sd5.setDocumentId(docId);
        sd5.setDescription("""
            Architect a video on-demand (VOD) streaming infrastructure handling massive bandwidth, video transcoding pipelines, and edge CDN delivery.

            ### Core Requirements:
            - Adaptive Bitrate Streaming (ABR): Automatically adjust resolution based on client network bandwidth (HLS / MPEG-DASH).
            - Transcoding worker pipeline: Slice uploaded raw MP4 into multiple chunks and resolutions (1080p, 720p, 480p).
            - 98% CDN Cache Hit Ratio to protect central origin object storage.
            """);
        sd5.setInvariants(Arrays.asList(
            "Manifest file structure (.m3u8 index and variant playlists)",
            "Storage tiering: Hot CDN edge -> Warm S3 Standard -> Cold Glacier archive",
            "Bandwidth cost optimization and CDN cache warming for trending videos"
        ));
        sd5.setTestHarnessCode("""
            {
              "scale": "1 Billion Hours Streamed / Day | Multi-CDN Edge",
              "defaultDau": 100000000,
              "defaultReadsPerUser": 5,
              "defaultWritesPerUser": 0.1,
              "defaultPayloadKb": 250000,
              "retentionYears": 10,
              "architectureNodes": [
                {"name": "Multi-CDN Edge", "role": "Caches video chunks (TS/M4S) close to users", "tech": "Cloudflare / Fastly / OpenConnect", "icon": "Globe"},
                {"name": "Master Blob Storage", "role": "Durable origin storage for transcoded chunks", "tech": "AWS S3 / Google Cloud Storage", "icon": "HardDrive"},
                {"name": "Transcoding Queue", "role": "Splits raw videos and dispatches chunk encoding jobs", "tech": "Kafka + FFmpeg GPU Workers", "icon": "Layers"},
                {"name": "Metadata API Tier", "role": "Serves video manifest files, search, and user history", "tech": "Java Microservices Fleet", "icon": "Server"},
                {"name": "Recommendation Engine", "role": "Real-time collaborative filtering & vector search", "tech": "Flink + Milvus Vector DB", "icon": "Cpu"}
              ],
              "keyTradeoffs": [
                {"dimension": "Single Master File vs Chunked HLS / MPEG-DASH", "decision": "Chunked HLS (2-4 second segments)", "rationale": "Allows the client player to seamlessly switch bitrates on network fluctuation without buffering or restarting the stream."},
                {"dimension": "Origin Direct Streaming vs Multi-CDN Architecture", "decision": "Multi-CDN with Dynamic Traffic Steering", "rationale": "Distributes massive petabit bandwidth; avoids single ISP peering congestion and catastrophic vendor outages."}
              ],
              "interviewChecklist": [
                "Manifest file structure (.m3u8 index and variant playlists)",
                "Storage tiering: Hot CDN edge -> Warm S3 Standard -> Cold Glacier archive",
                "Bandwidth cost optimization and CDN cache warming for trending videos"
              ]
            }
            """);
        Map<String, String> sd5Tpls = new HashMap<>();
        sd5Tpls.put("Java", """
            import java.util.List;
            import java.util.ArrayList;

            public class AdaptiveBitratePlanner {
                public record VideoVariant(String resolution, int bitrateKbps, String manifestUrl) {}

                // Low-Level Design (LLD): ABR Master Manifest Generator
                public List<VideoVariant> selectOptimalVariant(List<VideoVariant> available, int clientBandwidthKbps) {
                    List<VideoVariant> selection = new ArrayList<>();
                    // TODO: Select highest bitrate that does not exceed 80% client bandwidth
                    return selection;
                }
            }
            """);
        sd5Tpls.put("Python3", """
            from typing import List, Dict

            class AdaptiveBitratePlanner:
                # Low-Level Design (LLD): ABR Master Manifest Generator
                def select_optimal_variant(self, variants: List[Dict], client_bandwidth_kbps: int) -> Dict:
                    # TODO: Select highest resolution supported by bandwidth
                    return variants[0] if variants else {}
            """);
        sd5Tpls.put("C++", """
            #include <string>
            #include <vector>

            struct VideoVariant {
                std::string resolution;
                int bitrateKbps;
                std::string manifestUrl;
            };

            class AdaptiveBitratePlanner {
            public:
                VideoVariant selectOptimalVariant(const std::vector<VideoVariant>& variants, int bandwidthKbps) {
                    // TODO: Return best fitting variant
                    return variants.empty() ? VideoVariant{"", 0, ""} : variants[0];
                }
            };
            """);
        sd5.setStarterTemplates(sd5Tpls);
        problemRepository.save(sd5);

        log.info("Successfully seeded 5 canonical System Design HLD/LLD blueprints into database!");
    }
}
