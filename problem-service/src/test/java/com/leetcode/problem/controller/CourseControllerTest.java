package com.leetcode.problem.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.Course;
import com.leetcode.problem.model.CourseDocument;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.Submission;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.repository.CourseDocumentRepository;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.repository.SubmissionRepository;
import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Instant;
import java.util.List;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:coursetestdb;DB_CLOSE_DELAY=-1",
        "groq.api.key=",
        "ai.cli.enabled=false"
})
class CourseControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private CourseRepository courseRepository;

    @Autowired
    private CourseDocumentRepository courseDocumentRepository;

    @Autowired
    private ProblemRepository problemRepository;

    @Autowired
    private SubmissionRepository submissionRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @BeforeEach
    @AfterEach
    void cleanup() {
        submissionRepository.deleteAll();
        problemRepository.deleteAll();
        courseDocumentRepository.deleteAll();
        courseRepository.deleteAll();
    }

    @Test
    void testUpdateCourseTitleAndPlatformForOwner() throws Exception {
        String token = jwtTokenProvider.generateToken("user_1", "user1@test.io", "LEARNER");

        String createBody = """
                {
                  "title": "Initial Algorithms Course",
                  "platform": "BuildStackLab"
                }
                """;

        MvcResult createResult = mockMvc.perform(post("/api/courses")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title", is("Initial Algorithms Course")))
                .andExpect(jsonPath("$.platform", is("BuildStackLab")))
                .andReturn();

        Course created = objectMapper.readValue(createResult.getResponse().getContentAsString(), Course.class);
        assertNotNull(created.getId());

        String updateBody = """
                {
                  "title": "  Distributed Systems & Raft  ",
                  "platform": "MIT OpenCourseWare"
                }
                """;

        mockMvc.perform(put("/api/courses/" + created.getId())
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updateBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id", is(created.getId())))
                .andExpect(jsonPath("$.title", is("Distributed Systems & Raft")))
                .andExpect(jsonPath("$.platform", is("MIT OpenCourseWare")));

        String patchBody = """
                {
                  "platform": "UC Berkeley CS162"
                }
                """;

        mockMvc.perform(patch("/api/courses/" + created.getId())
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(patchBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title", is("Distributed Systems & Raft")))
                .andExpect(jsonPath("$.platform", is("UC Berkeley CS162")));

        Course persisted = courseRepository.findById(created.getId()).orElseThrow();
        assertEquals("Distributed Systems & Raft", persisted.getTitle());
        assertEquals("UC Berkeley CS162", persisted.getPlatform());
        assertEquals("user_1", persisted.getUserId());
    }

    @Test
    void testUpdateCourseValidationAndOwnershipChecks() throws Exception {
        String ownerToken = jwtTokenProvider.generateToken("owner_1", "owner@test.io", "LEARNER");
        String otherToken = jwtTokenProvider.generateToken("other_2", "other@test.io", "LEARNER");

        Course course = new Course("course_owned_1", "OS Internals", "Stanford Online", null);
        course.setUserId("owner_1");
        courseRepository.save(course);

        mockMvc.perform(put("/api/courses/" + course.getId())
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"   \",\"platform\":\"Coursera\"}"))
                .andExpect(status().isBadRequest());

        String tooLongPlatform = "X".repeat(65);
        mockMvc.perform(put("/api/courses/" + course.getId())
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"OS Internals\",\"platform\":\"" + tooLongPlatform + "\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/courses/" + course.getId())
                        .header("Authorization", "Bearer " + otherToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Hijacked\",\"platform\":\"Udemy\"}"))
                .andExpect(status().isNotFound());

        mockMvc.perform(put("/api/courses/non_existent_id")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Valid\",\"platform\":\"BuildStackLab\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void testGetCoursesPagedSlicingVisibilityAndAggregatedStats() throws Exception {
        String learnerToken = jwtTokenProvider.generateToken("user_paged", "paged@test.io", "LEARNER");
        String otherToken = jwtTokenProvider.generateToken("other_paged", "other_paged@test.io", "LEARNER");
        String adminToken = jwtTokenProvider.generateToken("admin_paged", "admin_paged@test.io", "ADMIN");

        Instant base = Instant.parse("2026-06-01T10:00:00Z");

        Course shared = saveCourse("c_shared", "Shared Catalog", "BuildStackLab", null, base.plusSeconds(10));
        Course owned1 = saveCourse("c_owned_1", "Owned One", "BuildStackLab", "user_paged", base.plusSeconds(20));
        Course owned2 = saveCourse("c_owned_2", "Owned Two", "Coursera", "user_paged", base.plusSeconds(30));
        Course owned3 = saveCourse("c_owned_3", "Owned Three", "MIT OCW", "user_paged", base.plusSeconds(40));
        Course owned4 = saveCourse("c_owned_4", "Owned Four", "Stanford", "user_paged", base.plusSeconds(50));
        Course secretOther = saveCourse("c_other", "Secret Course", "Private", "other_paged", base.plusSeconds(60));

        Problem pShared1 = saveProblem("p_shared_1", shared.getId(), "Shared P1", "shared-p1");
        Problem pShared2 = saveProblem("p_shared_2", shared.getId(), "Shared P2", "shared-p2");
        saveDocument("d_shared_1", shared.getId(), null, "Shared Spec PDF", List.of(pShared1.getId(), pShared2.getId()));

        Problem pOwned4 = saveProblem("p_owned4_1", owned4.getId(), "Owned4 P1", "owned4-p1");
        saveDocument("d_owned4_1", owned4.getId(), "user_paged", "Owned4 PDF 1", List.of(pOwned4.getId()));
        saveDocument("d_owned4_2", owned4.getId(), "user_paged", "Owned4 PDF 2", List.of());

        Problem pOther = saveProblem("p_other_1", secretOther.getId(), "Other P1", "other-p1");
        saveDocument("d_other_1", secretOther.getId(), "other_paged", "Secret PDF", List.of(pOther.getId()));

        saveSubmission("s_acc_1", pShared1.getId(), "user_paged", SubmissionStatus.ACCEPTED);
        saveSubmission("s_acc_dup", pShared1.getId(), "user_paged", SubmissionStatus.ACCEPTED);
        saveSubmission("s_wrong", pShared2.getId(), "user_paged", SubmissionStatus.WRONG_ANSWER);
        saveSubmission("s_acc_owned4", pOwned4.getId(), "user_paged", SubmissionStatus.ACCEPTED);
        saveSubmission("s_other_on_shared", pShared2.getId(), "other_paged", SubmissionStatus.ACCEPTED);

        mockMvc.perform(get("/api/courses/paged?page=0&size=2")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].id", is(owned4.getId())))
                .andExpect(jsonPath("$.items[0].documentCount", is(2)))
                .andExpect(jsonPath("$.items[0].problemCount", is(1)))
                .andExpect(jsonPath("$.items[0].solvedCount", is(1)))
                .andExpect(jsonPath("$.items[1].id", is(owned3.getId())))
                .andExpect(jsonPath("$.items[1].documentCount", is(0)))
                .andExpect(jsonPath("$.items[1].problemCount", is(0)))
                .andExpect(jsonPath("$.items[1].solvedCount", is(0)))
                .andExpect(jsonPath("$.page", is(0)))
                .andExpect(jsonPath("$.size", is(2)))
                .andExpect(jsonPath("$.totalItems", is(5)))
                .andExpect(jsonPath("$.totalPages", is(3)))
                .andExpect(jsonPath("$.hasMore", is(true)))
                .andExpect(jsonPath("$.totalPdfs", is(3)))
                .andExpect(jsonPath("$.totalAssignments", is(3)))
                .andExpect(jsonPath("$.totalSolved", is(2)));

        mockMvc.perform(get("/api/courses/paged?page=1&size=2")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(2)))
                .andExpect(jsonPath("$.items[0].id", is(owned2.getId())))
                .andExpect(jsonPath("$.items[1].id", is(owned1.getId())))
                .andExpect(jsonPath("$.hasMore", is(true)));

        mockMvc.perform(get("/api/courses/paged?page=2&size=2")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].id", is(shared.getId())))
                .andExpect(jsonPath("$.items[0].documentCount", is(1)))
                .andExpect(jsonPath("$.items[0].problemCount", is(2)))
                .andExpect(jsonPath("$.items[0].solvedCount", is(1)))
                .andExpect(jsonPath("$.hasMore", is(false)));

        mockMvc.perform(get("/api/courses/paged?page=0&size=10")
                        .header("Authorization", "Bearer " + otherToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems", is(2)))
                .andExpect(jsonPath("$.totalPdfs", is(2)))
                .andExpect(jsonPath("$.totalAssignments", is(3)))
                .andExpect(jsonPath("$.totalSolved", is(1)));

        mockMvc.perform(get("/api/courses/paged?page=0&size=10")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems", is(6)))
                .andExpect(jsonPath("$.totalPdfs", is(4)))
                .andExpect(jsonPath("$.totalAssignments", is(4)));
    }

    @Test
    void testGetCoursesPagedSearchByTitlePlatformDocumentAndEscapedWildcards() throws Exception {
        String learnerToken = jwtTokenProvider.generateToken("user_search", "search@test.io", "LEARNER");
        Instant base = Instant.parse("2026-06-02T10:00:00Z");

        Course paint = saveCourse("c_paint", "paintTransformer", "BuildStackLab", "user_search", base.plusSeconds(10));
        Course dsaUnderscore = saveCourse("c_dsa_u", "dsa_pratice", "AlgoForge", "user_search", base.plusSeconds(20));
        saveCourse("c_dsa_x", "dsaXpractice", "AlgoForge", "user_search", base.plusSeconds(30));
        Course systems = saveCourse("c_sys", "Concurrency Kernel", "Coursera", "user_search", base.plusSeconds(40));

        Problem paintProb = saveProblem("p_paint_1", paint.getId(), "Paint P1", "paint-p1");
        saveDocument("d_paint", paint.getId(), "user_search", "ICCV Brush Architecture", List.of(paintProb.getId()));
        saveDocument("d_sys", systems.getId(), "user_search", "Lock-Free Ring Buffer Paper", List.of());
        saveSubmission("s_paint_acc", paintProb.getId(), "user_search", SubmissionStatus.ACCEPTED);

        mockMvc.perform(get("/api/courses/paged?q=  PAINT ")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems", is(1)))
                .andExpect(jsonPath("$.items[0].id", is(paint.getId())))
                .andExpect(jsonPath("$.totalPdfs", is(1)))
                .andExpect(jsonPath("$.totalAssignments", is(1)))
                .andExpect(jsonPath("$.totalSolved", is(1)));

        mockMvc.perform(get("/api/courses/paged?q=coursera")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems", is(1)))
                .andExpect(jsonPath("$.items[0].id", is(systems.getId())));

        mockMvc.perform(get("/api/courses/paged?q=ring buffer")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems", is(1)))
                .andExpect(jsonPath("$.items[0].id", is(systems.getId())));

        mockMvc.perform(get("/api/courses/paged?q=dsa_")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalItems", is(1)))
                .andExpect(jsonPath("$.items[0].id", is(dsaUnderscore.getId())));

        mockMvc.perform(get("/api/courses/paged?page=-3&size=200")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page", is(0)))
                .andExpect(jsonPath("$.size", is(50)))
                .andExpect(jsonPath("$.totalItems", is(4)));

        mockMvc.perform(get("/api/courses/paged?page=0&size=0")
                        .header("Authorization", "Bearer " + learnerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.size", is(5)));
    }

    @Test
    void testGenerateMoreProblemsAppendsDistinctProblemsAndPreservesExistingSubmissions() throws Exception {
        String ownerToken = jwtTokenProvider.generateToken("user_gen_owner", "owner@test.io", "LEARNER");
        String otherToken = jwtTokenProvider.generateToken("user_gen_other", "other@test.io", "LEARNER");

        Course course = saveCourse("c_gen_1", "Graph Algorithms", "BuildStackLab", "user_gen_owner", Instant.now());
        Problem initial = saveProblem("prob_initial_tree", course.getId(), "Maximum Depth of Binary Tree", "max-depth-tree");
        initial.setDocumentId("doc_gen_1");
        problemRepository.save(initial);

        CourseDocument doc = saveDocument("doc_gen_1", course.getId(), "user_gen_owner",
                "Binary Trees & Graph Traversal", List.of(initial.getId()));
        doc.setExtractedText("Binary tree traversal, BFS level order, cycle detection, and shortest paths.");
        doc.setTrack("ALGORITHMS");
        courseDocumentRepository.save(doc);

        saveSubmission("sub_keep_1", initial.getId(), "user_gen_owner", SubmissionStatus.ACCEPTED);

        // Zero requested problems must fail validation with 400
        mockMvc.perform(post("/api/courses/" + course.getId() + "/documents/" + doc.getId() + "/problems")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"easyCount\":0,\"mediumCount\":0,\"hardCount\":0}"))
                .andExpect(status().isBadRequest());

        // Non-owner cannot generate problems on another user's document
        mockMvc.perform(post("/api/courses/" + course.getId() + "/documents/" + doc.getId() + "/problems")
                        .header("Authorization", "Bearer " + otherToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"easyCount\":1,\"mediumCount\":1,\"hardCount\":0}"))
                .andExpect(status().isNotFound());

        // Batch 2: generate 1 Easy + 1 Medium (must preserve initial problem & submission, and not duplicate its title)
        mockMvc.perform(post("/api/courses/" + course.getId() + "/documents/" + doc.getId() + "/problems")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"easyCount\":1,\"mediumCount\":1,\"hardCount\":0,\"focusHint\":\"BFS traversal\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.problemIds", hasSize(3)))
                .andExpect(jsonPath("$.problems", hasSize(3)))
                .andExpect(jsonPath("$.problems[0].id", is(initial.getId())))
                .andExpect(jsonPath("$.problems[1].title").value(org.hamcrest.Matchers.not("Maximum Depth of Binary Tree")));

        // Batch 3: generate 1 more Hard problem (total becomes 4 distinct problems)
        mockMvc.perform(post("/api/courses/" + course.getId() + "/documents/" + doc.getId() + "/problems")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"easyCount\":0,\"mediumCount\":0,\"hardCount\":1}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.problemIds", hasSize(4)))
                .andExpect(jsonPath("$.problems", hasSize(4)));

        // Verify original problem and accepted submission are completely intact
        assertTrue(problemRepository.findById(initial.getId()).isPresent());
        assertTrue(submissionRepository.findById("sub_keep_1").isPresent());
        List<Problem> allDocProblems = problemRepository.findByDocumentId(doc.getId());
        assertEquals(4, allDocProblems.size());
        long uniqueTitles = allDocProblems.stream()
                .map(p -> p.getTitle().toLowerCase())
                .distinct()
                .count();
        assertEquals(4, uniqueTitles);
    }

    @Test
    void testGenerateResearchPaperUploadsPdfToSelectedCourseAndEnforcesOwnership() throws Exception {
        String ownerToken = jwtTokenProvider.generateToken("paper_owner", "paper@test.io", "LEARNER");
        String otherToken = jwtTokenProvider.generateToken("paper_other", "other@test.io", "LEARNER");

        Course course = saveCourse("course_paper_1", "Algorithms & DP", "BuildStackLab", "paper_owner", Instant.now());

        // Missing both file and notes returns 400 Bad Request
        mockMvc.perform(multipart("/api/courses/" + course.getId() + "/documents/research-paper")
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isBadRequest());

        // Non-owner cannot upload generated research paper into another user's course
        mockMvc.perform(multipart("/api/courses/" + course.getId() + "/documents/research-paper")
                        .param("notes", "State machine DP notes")
                        .header("Authorization", "Bearer " + otherToken))
                .andExpect(status().isNotFound());

        // Owner generates a research paper PDF from uploaded notes/text without auto-labs (easy=0, med=0, hard=0)
        org.springframework.mock.web.MockMultipartFile sourceFile =
                new org.springframework.mock.web.MockMultipartFile(
                        "file",
                        "dp_notes.txt",
                        "text/plain",
                        "Problem: Alice's Poisonous Full-Course. Track healthy and upset stomach states in O(N) time.".getBytes());

        MvcResult pdfOnlyRes = mockMvc.perform(multipart("/api/courses/" + course.getId() + "/documents/research-paper")
                        .file(sourceFile)
                        .param("title", "State Machine DP Research Paper")
                        .param("author", "Pavan")
                        .param("track", "ALGORITHMS")
                        .param("easyCount", "0")
                        .param("mediumCount", "0")
                        .param("hardCount", "0")
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.courseId", is(course.getId())))
                .andExpect(jsonPath("$.title", is("State Machine DP Research Paper")))
                .andExpect(jsonPath("$.status", is("READY")))
                .andExpect(jsonPath("$.problemIds", hasSize(0)))
                .andReturn();

        CourseDocument createdDoc = objectMapper.readValue(pdfOnlyRes.getResponse().getContentAsString(), CourseDocument.class);
        assertTrue(createdDoc.getFilename().endsWith(".pdf"));

        // Generated PDF is immediately readable/downloadable via course documents endpoint
        MvcResult downloadRes = mockMvc.perform(get("/api/courses/" + course.getId() + "/documents/" + createdDoc.getId() + "/file")
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"))
                .andReturn();

        byte[] pdfBytes = downloadRes.getResponse().getContentAsByteArray();
        assertTrue(pdfBytes.length > 400);
        assertEquals("%PDF", new String(pdfBytes, 0, 4, java.nio.charset.StandardCharsets.US_ASCII));

        // Clean up disk artifacts created during test
        courseDocumentRepository.deleteById(createdDoc.getId());

        // Multi-file upload using "files" list parameter combines multiple attachments
        org.springframework.mock.web.MockMultipartFile part1 = new org.springframework.mock.web.MockMultipartFile(
                "files", "part1.txt", "text/plain", "Part 1: Problem statement".getBytes());
        org.springframework.mock.web.MockMultipartFile part2 = new org.springframework.mock.web.MockMultipartFile(
                "files", "part2.txt", "text/plain", "Part 2: Constraints and sample".getBytes());

        MvcResult multiRes = mockMvc.perform(multipart("/api/courses/" + course.getId() + "/documents/research-paper")
                        .file(part1)
                        .file(part2)
                        .param("title", "Multi Screenshot Combined Paper")
                        .param("easyCount", "0")
                        .param("mediumCount", "0")
                        .param("hardCount", "0")
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title", is("Multi Screenshot Combined Paper")))
                .andReturn();

        CourseDocument multiDoc = objectMapper.readValue(multiRes.getResponse().getContentAsString(), CourseDocument.class);
        assertTrue(multiDoc.getExtractedText().contains("Part 1"));
        assertTrue(multiDoc.getExtractedText().contains("Part 2"));

        // Generating SUPER_HARD problems via regenerate & research-paper superHardCount
        mockMvc.perform(post("/api/courses/" + course.getId() + "/documents/" + multiDoc.getId() + "/problems")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"track\":\"ALGORITHMS\",\"easyCount\":0,\"mediumCount\":0,\"hardCount\":0,\"superHardCount\":1}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.problems[0].difficulty", is("SUPER_HARD")));

        courseDocumentRepository.deleteById(multiDoc.getId());
    }

    private Course saveCourse(String id, String title, String platform, String userId, Instant createdAt) {
        Course course = new Course(id, title, platform, title + " description");
        course.setUserId(userId);
        course.setCreatedAt(createdAt);
        return courseRepository.save(course);
    }

    private CourseDocument saveDocument(
            String id, String courseId, String userId, String title, List<String> problemIds) {
        CourseDocument doc = new CourseDocument();
        doc.setId(id);
        doc.setCourseId(courseId);
        doc.setUserId(userId);
        doc.setTitle(title);
        doc.setFilename(id + ".pdf");
        doc.setContentType("application/pdf");
        doc.setFileSize(128L);
        doc.setProblemIds(problemIds);
        return courseDocumentRepository.save(doc);
    }

    private Problem saveProblem(String id, String courseId, String title, String slug) {
        Problem problem = new Problem(id, title, slug, Difficulty.MEDIUM, "Problem description");
        problem.setCourseId(courseId);
        return problemRepository.save(problem);
    }

    private Submission saveSubmission(String id, String problemId, String userId, SubmissionStatus status) {
        Submission submission = new Submission(id, problemId, "java", "class Solution {}");
        submission.setUserId(userId);
        submission.setStatus(status);
        return submissionRepository.save(submission);
    }
}
