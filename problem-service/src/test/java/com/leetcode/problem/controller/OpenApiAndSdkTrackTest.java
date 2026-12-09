package com.leetcode.problem.controller;

import com.leetcode.problem.model.Course;
import com.leetcode.problem.model.Difficulty;
import com.leetcode.problem.model.Problem;
import com.leetcode.problem.model.TrackType;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.repository.ProblemRepository;
import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:openapisdktestdb;DB_CLOSE_DELAY=-1")
class OpenApiAndSdkTrackTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CourseRepository courseRepository;

    @Autowired
    private ProblemRepository problemRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    private String testCourseId;
    private String sdkProblemId;
    private String algoProblemId;

    @AfterEach
    void cleanup() {
        if (sdkProblemId != null) {
            problemRepository.deleteById(sdkProblemId);
        }
        if (algoProblemId != null) {
            problemRepository.deleteById(algoProblemId);
        }
        if (testCourseId != null) {
            courseRepository.deleteById(testCourseId);
        }
    }

    @Test
    void openApiSpecExposesEndpointsAndBearerSecurityScheme() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.openapi", containsString("3.0")))
                .andExpect(jsonPath("$.info.title", is("BuildStackLab Platform API")))
                .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.type", is("http")))
                .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.scheme", is("bearer")))
                .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.bearerFormat", is("JWT")))
                .andExpect(content().string(containsString("/api/problems")))
                .andExpect(content().string(containsString("/api/courses")))
                .andExpect(content().string(containsString("/api/auth/login")))
                .andExpect(content().string(containsString("/api/submissions")));

        String yaml = mockMvc.perform(get("/v3/api-docs.yaml"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("openapi: 3.0.")))
                .andExpect(content().string(containsString("application/json")))
                .andExpect(content().string(containsString("operationId: updateCourse")))
                .andExpect(content().string(containsString("operationId: patchCourse")))
                .andExpect(content().string(containsString("operationId: generateMoreProblems")))
                .andExpect(content().string(containsString("operationId: generateResearchPaper")))
                .andExpect(content().string(containsString("GenerateMoreProblemsRequest:")))
                .andExpect(content().string(containsString("UserTagsSnapshotDto:")))
                .andExpect(content().string(containsString("ProblemTagRequest:")))
                .andExpect(content().string(containsString("GameIntuitionDto:")))
                .andExpect(content().string(containsString("SpatialVisualFrame:")))
                .andExpect(content().string(containsString("TitleUpdateRequest:")))
                .andExpect(content().string(containsString("\"204\":")))
                .andReturn()
                .getResponse()
                .getContentAsString();
        org.junit.jupiter.api.Assertions.assertFalse(yaml.contains("/api/ai/tts"));
        org.junit.jupiter.api.Assertions.assertFalse(yaml.contains("TtsRequest:"));
        org.junit.jupiter.api.Assertions.assertFalse(yaml.contains("TtsStatusDto:"));
        org.junit.jupiter.api.Assertions.assertFalse(yaml.contains("updateCourse_1"));
        org.junit.jupiter.api.Assertions.assertFalse(yaml.contains("#/components/schemas/JsonNode"));
        org.junit.jupiter.api.Assertions.assertFalse(yaml.contains("\"*/*\":"));
    }

    @Test
    void trackTypeFromStringNormalizesSdkAndLegacyAliases() {
        assertEquals(TrackType.SDK, TrackType.fromString("SDK"));
        assertEquals(TrackType.SDK, TrackType.fromString("sdk"));
        assertEquals(TrackType.SDK, TrackType.fromString("SDK_DESIGN"));
        assertEquals(TrackType.SDK, TrackType.fromString("sdk-engineering"));
        assertEquals(TrackType.SDK, TrackType.fromString("typescript_sdk"));

        assertEquals(TrackType.SYSTEMS, TrackType.fromString("os"));
        assertEquals(TrackType.DATABASE, TrackType.fromString("storage"));
        assertEquals(TrackType.SYS_DESIGN, TrackType.fromString("system_design"));
        assertEquals(TrackType.ALGORITHMS, TrackType.fromString(null));
    }

    @Test
    void courseAndProblemEndpointsFilterBySdkTrack() throws Exception {
        String userId = "user_sdk_track_test";
        String token = jwtTokenProvider.generateToken(userId, "sdk@test.local", "LEARNER");

        Course course = new Course("course_sdk_1", "SDK Course", "sdk-course", "SDK labs");
        course.setPlatform("BuildStackLab");
        course.setUserId(userId);
        testCourseId = courseRepository.save(course).getId();

        Problem sdkProblem = new Problem(
                "prob_sdk_1", "Typed Fetch Client", "typed-fetch-client", Difficulty.EASY,
                "Implement a typed fetch wrapper."
        );
        sdkProblem.setConstraints(java.util.List.of("Zero runtime deps"));
        sdkProblem.setStarterTemplates(Map.of("TypeScript", "export class ApiClient {\n    // TODO\n}"));
        sdkProblem.setTrack(TrackType.SDK);
        sdkProblem.setCourseId(testCourseId);
        sdkProblemId = problemRepository.save(sdkProblem).getId();

        Problem algoProblem = new Problem(
                "prob_algo_for_sdk_test", "Two Sum", "two-sum-sdk-filter", Difficulty.EASY,
                "Array problem"
        );
        algoProblem.setStarterTemplates(Map.of("Java", "class Solution {\n    public int twoSum() {\n        return 0;\n    }\n}"));
        algoProblem.setTrack(TrackType.ALGORITHMS);
        algoProblem.setCourseId(testCourseId);
        algoProblemId = problemRepository.save(algoProblem).getId();

        mockMvc.perform(get("/api/courses/" + testCourseId + "/problems")
                        .param("track", "SDK")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id", is(sdkProblemId)))
                .andExpect(jsonPath("$[0].track", is("SDK")));

        mockMvc.perform(get("/api/problems")
                        .param("track", "sdk_engineering")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].id", hasItem(sdkProblemId)));
    }
}
