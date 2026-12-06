package com.leetcode.problem.config;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.*;
import com.leetcode.problem.repository.CourseDocumentRepository;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.TestCaseRepository;
import com.leetcode.problem.service.CodeTemplateFormatter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.util.*;

/**
 * Seeds the progressive TypeScript SDK Engineering curriculum from classpath JSON resources.
 */
@Component
public class SdkCurriculumSeeder {

    private static final Logger log = LoggerFactory.getLogger(SdkCurriculumSeeder.class);

    public static final String SDK_COURSE_ID = "course_sdk_engineering";
    public static final String SDK_DOC_ID = "doc_sdk_buildstacklab_curriculum";
    private static final String CURRICULUM_RESOURCE = "/curriculum/sdk-curriculum.json";

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record CurriculumSpec(CourseSpec course, DocumentSpec document, List<LabSpec> labs) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record CourseSpec(String id, String title, String description, String platform) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record DocumentSpec(String id, String courseId, String title, String filename,
                                String track, String status, Long fileSize, List<String> problemIds) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record LabSpec(String id, String title, String slug, String difficulty, String category,
                           String description, List<String> constraints, List<String> invariants,
                           String testHarnessCode, Map<String, String> starterTemplates,
                           List<TestCaseSpec> testCases) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record TestCaseSpec(String id, String input, String expectedOutput, boolean sample, String explanation) {}

    private final CourseRepository courseRepository;
    private final CourseDocumentRepository courseDocumentRepository;
    private final ProblemRepository problemRepository;
    private final TestCaseRepository testCaseRepository;
    private final ObjectMapper objectMapper;

    public SdkCurriculumSeeder(CourseRepository courseRepository,
                               CourseDocumentRepository courseDocumentRepository,
                               ProblemRepository problemRepository,
                               TestCaseRepository testCaseRepository) {
        this(courseRepository, courseDocumentRepository, problemRepository, testCaseRepository, new ObjectMapper());
    }

    @Autowired
    public SdkCurriculumSeeder(CourseRepository courseRepository,
                               CourseDocumentRepository courseDocumentRepository,
                               ProblemRepository problemRepository,
                               TestCaseRepository testCaseRepository,
                               ObjectMapper objectMapper) {
        this.courseRepository = courseRepository;
        this.courseDocumentRepository = courseDocumentRepository;
        this.problemRepository = problemRepository;
        this.testCaseRepository = testCaseRepository;
        this.objectMapper = objectMapper;
    }

    public void seedIfEmpty() {
        if (courseRepository.existsById(SDK_COURSE_ID) || !problemRepository.findByTrack(TrackType.SDK).isEmpty()) {
            return;
        }

        CurriculumSpec spec = loadCurriculumSpec();
        Course sdkCourse = new Course(
                spec.course().id(),
                spec.course().title(),
                spec.course().platform(),
                spec.course().description()
        );
        sdkCourse.setUserId(null); // Public starter curriculum accessible to all learners
        courseRepository.save(sdkCourse);

        DocumentSpec docSpec = spec.document();
        CourseDocument doc = new CourseDocument();
        doc.setId(docSpec.id());
        doc.setCourseId(docSpec.courseId());
        doc.setTitle(docSpec.title());
        doc.setFilename(docSpec.filename());
        doc.setTrack(docSpec.track());
        doc.setStatus(docSpec.status());
        doc.setFileSize(docSpec.fileSize());
        doc.setProblemIds(docSpec.problemIds() != null ? docSpec.problemIds() : List.of());
        courseDocumentRepository.save(doc);

        List<LabSpec> labs = spec.labs() != null ? spec.labs() : List.of();
        for (LabSpec lab : labs) {
            saveLab(lab, sdkCourse.getId(), doc.getId());
        }

        log.info("Seeded progressive TypeScript SDK Engineering curriculum (course: {}, labs: {})",
                SDK_COURSE_ID, labs.size());
    }

    private CurriculumSpec loadCurriculumSpec() {
        try (InputStream in = SdkCurriculumSeeder.class.getResourceAsStream(CURRICULUM_RESOURCE)) {
            if (in == null) {
                throw new IllegalStateException("Missing SDK curriculum resource: " + CURRICULUM_RESOURCE);
            }
            return objectMapper.readValue(in, CurriculumSpec.class);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to load SDK curriculum resource: " + CURRICULUM_RESOURCE, e);
        }
    }

    private void saveLab(LabSpec lab, String courseId, String documentId) {
        Problem p = new Problem(lab.id(), lab.title(), lab.slug(), Difficulty.valueOf(lab.difficulty()), lab.description());
        p.setTrack(TrackType.SDK);
        p.setCategory(lab.category());
        p.setCourseId(courseId);
        p.setDocumentId(documentId);
        p.setConstraints(lab.constraints() != null ? lab.constraints() : List.of());
        p.setInvariants(lab.invariants() != null ? lab.invariants() : List.of());
        p.setTestHarnessCode(lab.testHarnessCode());

        Map<String, String> templates = new LinkedHashMap<>();
        if (lab.starterTemplates() != null) {
            for (Map.Entry<String, String> entry : lab.starterTemplates().entrySet()) {
                templates.put(entry.getKey(), CodeTemplateFormatter.formatTemplate(entry.getValue(), entry.getKey()));
            }
        }
        p.setStarterTemplates(templates);

        List<TestCase> cases = new ArrayList<>();
        if (lab.testCases() != null) {
            for (TestCaseSpec tc : lab.testCases()) {
                cases.add(new TestCase(tc.id(), lab.id(), tc.input(), tc.expectedOutput(), tc.sample(), tc.explanation()));
            }
        }
        p.setTestCaseIds(cases.stream().map(TestCase::getId).toList());

        problemRepository.save(p);
        testCaseRepository.saveAll(cases);
    }
}
