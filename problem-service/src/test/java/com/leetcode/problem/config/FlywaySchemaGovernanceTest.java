package com.leetcode.problem.config;

import com.leetcode.problem.model.Course;
import com.leetcode.problem.model.CourseDocument;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.ProblemIllustration;
import com.leetcode.problem.model.SavedWhiteboardLesson;
import com.leetcode.problem.model.TrackType;
import com.leetcode.problem.repository.CourseDocumentRepository;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemIllustrationRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.SavedWhiteboardLessonRepository;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Verifies Flyway baseline migration, Hibernate validate schema compliance,
 * SDK curriculum seeding, and raw binary storage across H2 and PostgreSQL.
 */
@SpringBootTest
class FlywaySchemaGovernanceTest {

    @DynamicPropertySource
    static void datasourceProperties(DynamicPropertyRegistry registry) {
        String customUrl = System.getProperty("flyway.test.url", "");
        if (!customUrl.isBlank()) {
            registry.add("spring.datasource.url", () -> customUrl);
            registry.add("spring.datasource.username", () -> System.getProperty("flyway.test.username", "buildstacklab"));
            registry.add("spring.datasource.password", () -> System.getProperty("flyway.test.password", "buildstacklab"));
        } else {
            registry.add("spring.datasource.url", () -> "jdbc:h2:mem:flyway_gov_db;DB_CLOSE_DELAY=-1");
            registry.add("spring.datasource.username", () -> "sa");
            registry.add("spring.datasource.password", () -> "");
        }
        registry.add("spring.flyway.enabled", () -> "true");
        registry.add("spring.flyway.locations", () -> "classpath:db/migration/{vendor}");
        registry.add("spring.flyway.baseline-on-migrate", () -> "false");
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    }

    @Autowired private Flyway flyway;
    @Autowired private ProblemRepository problemRepository;
    @Autowired private CourseRepository courseRepository;
    @Autowired private CourseDocumentRepository courseDocumentRepository;
    @Autowired private ProblemIllustrationRepository illustrationRepository;
    @Autowired private SavedWhiteboardLessonRepository savedWhiteboardLessonRepository;
    @Autowired private TransactionTemplate transactionTemplate;

    @Test
    void flywayBaselineSchemaMatchesEntitiesAndPersistsBinaryPayloads() {
        flyway.validate();
        MigrationInfo[] applied = flyway.info().applied();
        assertEquals(5, applied.length, "Expected V1, V2, V3, V4, and V5 migrations to be applied");
        assertEquals("1", applied[0].getVersion().toString());
        assertEquals("2", applied[1].getVersion().toString());
        assertEquals("3", applied[2].getVersion().toString());
        assertEquals("4", applied[3].getVersion().toString());
        assertEquals("5", applied[4].getVersion().toString());

        assertEquals(6, problemRepository.findByTrack(TrackType.SDK).size(),
                "SdkCurriculumSeeder should seed all 6 TypeScript SDK labs against Flyway schema");

        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String courseId = "course_gov_" + suffix;
        String docId = "doc_gov_" + suffix;
        String nullDocId = "doc_gov_null_" + suffix;
        String illId = "ill_gov_" + suffix;
        String probId = "prob_gov_" + suffix;
        String swbId = "swb_gov_" + suffix;

        byte[] binaryPayload = new byte[512];
        for (int i = 0; i < binaryPayload.length; i++) {
            binaryPayload[i] = (byte) (i & 0xFF);
        }

        try {
            transactionTemplate.executeWithoutResult(status -> {
                courseRepository.save(new Course(courseId, "Governance Course", "BuildStackLab", "Flyway check"));

                Problem superHardProb = new Problem(probId, "Super Hard Governance Check", "sh-gov-" + suffix, Difficulty.SUPER_HARD, "Desc");
                superHardProb.setCourseId(courseId);
                problemRepository.save(superHardProb);

                CourseDocument doc = new CourseDocument(docId, courseId, "Binary Spec", "spec.pdf", (long) binaryPayload.length);
                doc.setContentType("application/pdf");
                doc.setFileData(binaryPayload);
                courseDocumentRepository.save(doc);

                CourseDocument metadataOnlyDoc = new CourseDocument(nullDocId, courseId, "Metadata Only", "meta.pdf", 0L);
                metadataOnlyDoc.setFileData(null);
                courseDocumentRepository.save(metadataOnlyDoc);

                ProblemIllustration ill = new ProblemIllustration(
                        illId, "1", "usr_gov", "Diagram", "diagram.png", "image/png",
                        (long) binaryPayload.length, null, binaryPayload);
                illustrationRepository.save(ill);

                SavedWhiteboardLesson swb = new SavedWhiteboardLesson();
                swb.setId(swbId);
                swb.setUserId("usr_gov");
                swb.setCourseId(courseId);
                swb.setDocumentId(docId);
                swb.setSourceType("PDF_LESSON");
                swb.setTitle("Governance Saved Whiteboard");
                swb.setTopic("Flyway V3");
                swb.setStepCount(3);
                swb.setEstimatedMinutes(4);
                swb.setLessonJson("{\"title\":\"Governance Saved Whiteboard\",\"steps\":[]}");
                swb.setCreatedAt(java.time.Instant.now());
                swb.setUpdatedAt(java.time.Instant.now());
                savedWhiteboardLessonRepository.save(swb);
            });

            transactionTemplate.executeWithoutResult(status -> {
                CourseDocument reloadedDoc = courseDocumentRepository.findById(docId).orElseThrow();
                assertArrayEquals(binaryPayload, reloadedDoc.getFileData(),
                        "CourseDocument binary fileData must survive storage without OID/LOB corruption");

                CourseDocument reloadedNullDoc = courseDocumentRepository.findById(nullDocId).orElseThrow();
                assertNull(reloadedNullDoc.getFileData(), "Nullable fileData should persist cleanly as SQL NULL");

                ProblemIllustration reloadedIll = illustrationRepository.findById(illId).orElseThrow();
                assertArrayEquals(binaryPayload, reloadedIll.getFileData(),
                        "ProblemIllustration binary fileData must survive storage without OID/LOB corruption");

                Problem reloadedProb = problemRepository.findById(probId).orElseThrow();
                assertEquals(Difficulty.SUPER_HARD, reloadedProb.getDifficulty(),
                        "SUPER_HARD difficulty must persist and reload cleanly via Flyway V2 schema");

                SavedWhiteboardLesson reloadedSwb = savedWhiteboardLessonRepository.findById(swbId).orElseThrow();
                assertEquals("PDF_LESSON", reloadedSwb.getSourceType());
                assertEquals(3, reloadedSwb.getStepCount());
            });
        } finally {
            savedWhiteboardLessonRepository.deleteById(swbId);
            problemRepository.deleteById(probId);
            illustrationRepository.deleteById(illId);
            courseDocumentRepository.deleteById(docId);
            courseDocumentRepository.deleteById(nullDocId);
            courseRepository.deleteById(courseId);
        }
    }
}
