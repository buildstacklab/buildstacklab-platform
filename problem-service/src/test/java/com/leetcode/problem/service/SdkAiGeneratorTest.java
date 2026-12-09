package com.leetcode.problem.service;

import com.leetcode.problem.model.Course;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.SubmissionStatus;
import com.leetcode.problem.model.TestCase;
import com.leetcode.problem.model.TrackType;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.leetcode.problem.repository.ProblemRepository;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:sdkaigentestdb;DB_CLOSE_DELAY=-1",
        "groq.api.key="
})
class SdkAiGeneratorTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AiProblemGeneratorService aiProblemGeneratorService;

    @Autowired
    private CourseRepository courseRepository;

    @Autowired
    private ProblemRepository problemRepository;

    @Autowired
    private CourseService courseService;

    @Autowired
    private TestCaseService testCaseService;

    @Autowired
    private SdkEngineeringJudge sdkEngineeringJudge;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    private String createdCourseId;

    @AfterEach
    void cleanup() {
        if (createdCourseId != null && courseRepository.existsById(createdCourseId)) {
            courseService.deleteCourse(createdCourseId);
        }
    }

    @Test
    void openApiJsonIsCondensedForSdkPromptWithinBudget() {
        StringBuilder largeOpenApi = new StringBuilder("""
                {
                  "openapi": "3.0.1",
                  "info": { "title": "Payments Gateway API", "version": "2.1" },
                  "components": {
                    "securitySchemes": { "bearerAuth": { "type": "http", "scheme": "bearer" } },
                    "schemas": { "Charge": { "properties": { "id": {}, "amount": {}, "currency": {} } } }
                  },
                  "paths": {
                """);
        for (int i = 0; i < 60; i++) {
            largeOpenApi.append(String.format(
                    "    \"/api/payments/item_%d\": { \"get\": { \"operationId\": \"getItem_%d\", \"summary\": \"Fetch billing record %d\", \"parameters\": [{\"name\": \"cursor\", \"in\": \"query\"}] } }%s\n",
                    i, i, i, (i < 59 ? "," : "")));
        }
        largeOpenApi.append("  }\n}");
        assertTrue(largeOpenApi.length() > 8000);

        String excerpt = aiProblemGeneratorService.extractPromptExcerpt(largeOpenApi.toString(), TrackType.SDK, 8000);
        assertTrue(excerpt.length() <= 8000);
        assertTrue(excerpt.contains("Payments Gateway API (v2.1)"));
        assertTrue(excerpt.contains("SecuritySchemes: bearerAuth (http bearer)"));
        assertTrue(excerpt.contains("GET /api/payments/item_50"));

        String prompt = aiProblemGeneratorService.buildPromptForTrack(
                TrackType.SDK, "Payments Spec", largeOpenApi.toString(), 8000, 1, 1, 0);
        assertTrue(prompt.contains("Track: SDK ENGINEERING"));
        assertTrue(prompt.contains("SdkEngineeringJudge"));
    }

    @Test
    void multipartOpenApiUploadOnSdkTrackGeneratesRunnableProblems() throws Exception {
        String userId = "user_sdk_ai_gen";
        String token = jwtTokenProvider.generateToken(userId, "sdkgen@test.local", "LEARNER");

        Course c = new Course("course_sdk_gen_test", "SDK Upload Test", "sdk-upload-test", "Test course");
        c.setUserId(userId);
        createdCourseId = courseRepository.save(c).getId();

        String miniOpenApi = """
                {
                  "openapi": "3.0.1",
                  "info": { "title": "Orders API", "version": "1.0" },
                  "paths": {
                    "/api/orders/list": { "get": { "operationId": "listOrders", "summary": "List orders" } }
                  }
                }
                """;
        MockMultipartFile file = new MockMultipartFile(
                "file", "orders-openapi.json", "application/json", miniOpenApi.getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/courses/" + createdCourseId + "/documents")
                        .file(file)
                        .param("track", "SDK")
                        .param("easyCount", "1")
                        .param("mediumCount", "1")
                        .param("hardCount", "0")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.track", is("SDK")))
                .andExpect(jsonPath("$.status", is("READY")))
                .andExpect(jsonPath("$.problems", hasSize(2)));

        mockMvc.perform(get("/api/courses/" + createdCourseId + "/problems")
                        .param("track", "sdk_engineering")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].track", is("SDK")));

        List<Problem> uploadedProblems = problemRepository.findByCourseIdAndTrack(createdCourseId, TrackType.SDK);
        assertEquals(2, uploadedProblems.size());
        for (Problem up : uploadedProblems) {
            assertTrue(up.getStarterTemplates().containsKey("TypeScript"));
            assertTrue(up.getStarterTemplates().get("TypeScript").contains("\n"));
            assertFalse(up.getStarterTemplates().containsKey("C++"));
            assertFalse(testCaseService.getTestCasesByProblemId(up.getId()).isEmpty());
        }
    }

    @Test
    void offlineSdkFallbackExtractsEndpointAndExecutesCleanlyInJudge() {
        String userId = "user_sdk_offline_fb";
        Course c = new Course("course_sdk_fb_test", "SDK Offline Test", "sdk-offline-test", "Test course");
        c.setUserId(userId);
        createdCourseId = courseRepository.save(c).getId();

        List<Problem> generated = aiProblemGeneratorService.generateSdkFallbackProblems(
                createdCourseId, "doc_dummy", "Payments Gateway Spec",
                "API endpoint /api/payments/charges accepts Bearer auth and JSON bodies.", 1, 0, 0);
        assertEquals(1, generated.size());
        Problem prob = generated.get(0);
        assertEquals(TrackType.SDK, prob.getTrack());
        assertTrue(prob.getTitle().contains("/api/payments/charges"));
        assertTrue(prob.getStarterTemplates().containsKey("TypeScript"));
        assertTrue(prob.getStarterTemplates().containsKey("JavaScript"));
        assertFalse(prob.getStarterTemplates().containsKey("C++"));
        assertTrue(prob.getStarterTemplates().get("TypeScript").contains("\n"));

        List<TestCase> tcs = testCaseService.getTestCasesByProblemId(prob.getId());
        assertFalse(tcs.isEmpty());

        CodeExecutionJudge.JudgeResult runRes = sdkEngineeringJudge.evaluate(prob, "TypeScript", """
                export class PaymentsGatewaySpecClient {
                    private readonly baseUrl: string;
                    private readonly getToken?: () => string | null;
                    constructor(config: { baseUrl: string; getToken?: () => string | null }) {
                        this.baseUrl = config.baseUrl.replace(/\\/+$/, '');
                        this.getToken = config.getToken;
                    }
                    async request<T>(path: string): Promise<T> {
                        const headers: Record<string, string> = {};
                        const tok = this.getToken?.();
                        if (tok) headers['Authorization'] = `Bearer ${tok}`;
                        const res = await fetch(`${this.baseUrl}${path}`, { headers });
                        if (!res.ok) {
                            const err = new Error('HTTP ' + res.status) as Error & { status: number };
                            err.status = res.status;
                            throw err;
                        }
                        return (await res.json()) as T;
                    }
                }
                """, tcs);
        assertEquals(SubmissionStatus.ACCEPTED, runRes.getStatus(), () -> "Results: " + runRes.getTestCaseResults());
    }

    @Test
    void parseAndPersistFiltersLlmDuplicatesAndBackfillsUniqueProblems() throws Exception {
        Course c = new Course("course_dedup_test", "DP & Arrays", "BuildStackLab", "Test");
        createdCourseId = courseRepository.save(c).getId();

        Problem existing = new Problem("prob_existing_dp", "Subarray Sum Equals K", "subarray-sum-equals-k-1",
                com.leetcode.problem.model.Difficulty.MEDIUM, "Existing");
        existing.setCourseId(createdCourseId);
        existing.setDocumentId("doc_dedup_1");
        problemRepository.save(existing);

        String llmJson = """
                {
                  "problems": [
                    {
                      "title": "1. Subarray Sum Equals K",
                      "difficulty": "MEDIUM",
                      "description": "Duplicate returned by LLM",
                      "starterTemplates": {},
                      "testCases": []
                    },
                    {
                      "title": "Sliding Window Sum Variant",
                      "difficulty": "EASY",
                      "description": "Fresh algorithmic problem",
                      "starterTemplates": {},
                      "testCases": []
                    }
                  ]
                }
                """;

        List<Problem> persisted = aiProblemGeneratorService.parseAndPersistGeneratedProblems(
                llmJson, createdCourseId, "doc_dedup_1", "Arrays Notes", "sliding window prefix sum",
                TrackType.ALGORITHMS, 1, 1, 0, List.of(existing));

        assertEquals(2, persisted.size());
        assertTrue(persisted.stream().anyMatch(p -> "Sliding Window Sum Variant".equals(p.getTitle())));
        assertFalse(persisted.stream().anyMatch(p -> p.getTitle().contains("Subarray Sum Equals K")));
    }
}
