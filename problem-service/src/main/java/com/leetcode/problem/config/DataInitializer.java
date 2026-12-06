package com.leetcode.problem.config;

import com.leetcode.problem.model.*;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.TestCaseRepository;
import com.leetcode.problem.repository.UserRepository;
import com.leetcode.problem.service.AiProblemGeneratorService;
import com.leetcode.problem.service.CodeTemplateFormatter;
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
    private final TestCaseRepository testCaseRepository;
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
                           TestCaseRepository testCaseRepository,
                           DataSource dataSource,
                           SdkCurriculumSeeder sdkCurriculumSeeder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.problemRepository = problemRepository;
        this.testCaseRepository = testCaseRepository;
        this.dataSource = dataSource;
        this.sdkCurriculumSeeder = sdkCurriculumSeeder;
    }

    @Override
    @Transactional
    public void run(String... args) {
        widenLegacyTrackColumn();
        seedPrimaryAccounts();
        healTrackTypes();
        sdkCurriculumSeeder.seedIfEmpty();
        sanitizeAndBalanceExistingProblems();
        log.info("Database initialized cleanly. Self-service registration active.");
    }

    /**
     * Widens legacy H2 ENUM columns on problems.track to VARCHAR(32) so newly added TrackType values (e.g. SDK) work cleanly.
     */
    void widenLegacyTrackColumn() {
        try (Connection conn = dataSource.getConnection()) {
            String url = conn.getMetaData() != null ? conn.getMetaData().getURL() : "";
            if (url == null || !url.toLowerCase(Locale.ROOT).startsWith("jdbc:h2:")) {
                return;
            }
            try (Statement st = conn.createStatement();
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

    private void sanitizeAndBalanceExistingProblems() {
        List<Problem> list = problemRepository.findAll();
        Map<String, List<Problem>> docProblems = new LinkedHashMap<>();

        for (Problem p : list) {
            boolean changed = sanitizeProblemFields(p);
            if (changed) {
                problemRepository.save(p);
            }
            if (p.getDocumentId() != null && !p.getDocumentId().isBlank()) {
                docProblems.computeIfAbsent(p.getDocumentId(), k -> new ArrayList<>()).add(p);
            }
            healSysDesignDummyCases(p);
        }

        // Balance any document clusters where all generated problems were mistakenly tagged HARD
        for (Map.Entry<String, List<Problem>> entry : docProblems.entrySet()) {
            List<Problem> probs = entry.getValue();
            if (probs.size() >= 3 && probs.stream().allMatch(p -> p.getDifficulty() == Difficulty.HARD)) {
                probs.get(0).setDifficulty(Difficulty.EASY);
                probs.get(1).setDifficulty(Difficulty.MEDIUM);
                probs.get(2).setDifficulty(Difficulty.HARD);
                problemRepository.saveAll(probs);
                log.info("Balanced difficulty tiers for document {}: 1 EASY, 1 MEDIUM, 1 HARD", entry.getKey());
            }
        }
    }

    private boolean sanitizeProblemFields(Problem p) {
        boolean changed = false;
        if (p.getDescription() != null && (p.getDescription().contains("$") || p.getDescription().contains("\\text"))) {
            p.setDescription(AiProblemGeneratorService.cleanLatexMath(p.getDescription()));
            changed = true;
        }
        if (p.getTitle() != null && p.getTitle().contains("$")) {
            p.setTitle(AiProblemGeneratorService.cleanLatexMath(p.getTitle()));
            changed = true;
        }
        if (p.getConstraints() != null) {
            List<String> cleaned = cleanLatexList(p.getConstraints());
            if (!cleaned.equals(p.getConstraints())) {
                p.setConstraints(cleaned);
                changed = true;
            }
        }
        if (p.getInvariants() != null) {
            List<String> cleaned = cleanLatexList(p.getInvariants());
            if (!cleaned.equals(p.getInvariants())) {
                p.setInvariants(cleaned);
                changed = true;
            }
        }
        if (p.getStarterTemplates() != null) {
            if (p.getTrack() == TrackType.SDK) {
                String cpp = p.getStarterTemplates().get("C++");
                if (cpp != null && AiProblemGeneratorService.isGenericDummy(cpp)) {
                    p.getStarterTemplates().remove("C++");
                    changed = true;
                }
                if (CodeTemplateFormatter.needsFormatting(p.getStarterTemplates())) {
                    CodeTemplateFormatter.normalizeMap(p.getStarterTemplates());
                    changed = true;
                }
            } else {
                String oldJs = p.getStarterTemplates().get("JavaScript");
                String oldTs = p.getStarterTemplates().get("TypeScript");
                AiProblemGeneratorService.ensureAllStarterTemplates(p.getStarterTemplates());
                if (!Objects.equals(oldJs, p.getStarterTemplates().get("JavaScript"))
                        || !Objects.equals(oldTs, p.getStarterTemplates().get("TypeScript"))) {
                    changed = true;
                }
            }
        }
        return changed;
    }

    private static List<String> cleanLatexList(List<String> items) {
        List<String> cleaned = new ArrayList<>(items.size());
        for (String item : items) {
            cleaned.add(AiProblemGeneratorService.cleanLatexMath(item));
        }
        return cleaned;
    }

    private void healSysDesignDummyCases(Problem p) {
        if (p.getTrack() != TrackType.SYS_DESIGN) {
            return;
        }
        List<TestCase> tcs = testCaseRepository.findByProblemId(p.getId());
        boolean hasDummy = tcs.isEmpty()
                || tcs.stream().anyMatch(tc -> tc.getInput() != null && tc.getInput().contains("[1, 2, 3]"));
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

    private void healTrackTypes() {
        for (Problem p : problemRepository.findAll()) {
            if (p.getTrack() == null) {
                p.setTrack(TrackType.ALGORITHMS);
                problemRepository.save(p);
            }
        }
    }
}
