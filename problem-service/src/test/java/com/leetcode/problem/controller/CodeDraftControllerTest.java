package com.leetcode.problem.controller;

import com.leetcode.problem.model.CodeDraft;
import com.leetcode.problem.repository.CodeDraftRepository;
import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;

import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:drafttestdb;DB_CLOSE_DELAY=-1")
class CodeDraftControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CodeDraftRepository codeDraftRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @AfterEach
    void cleanup() {
        codeDraftRepository.deleteAll();
    }

    @Test
    void testGetDraftWithoutLanguageReturnsLatestDraftAcrossLanguages() throws Exception {
        String userToken = jwtTokenProvider.generateToken("user_draft_1", "draft1@test.io", "LEARNER");
        String otherToken = jwtTokenProvider.generateToken("user_draft_2", "draft2@test.io", "LEARNER");

        Instant now = Instant.now();
        codeDraftRepository.save(new CodeDraft(
                "d_java",
                "user_draft_1",
                "prob_algo_1",
                "Java",
                "class Solution { int f() { return 1; } }",
                now.minusSeconds(120)
        ));
        codeDraftRepository.save(new CodeDraft(
                "d_py",
                "user_draft_1",
                "prob_algo_1",
                "Python3",
                "class Solution:\n    def f(self):\n        return 42",
                now.minusSeconds(60)
        ));
        codeDraftRepository.save(new CodeDraft(
                "d_other_user",
                "user_draft_2",
                "prob_algo_1",
                "C++",
                "class Solution { int f() { return 99; } };",
                now.minusSeconds(30)
        ));

        // Omitting language returns the user's most recently updated draft across all languages
        mockMvc.perform(get("/api/problems/prob_algo_1/draft")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.language", is("Python3")))
                .andExpect(jsonPath("$.code", is("class Solution:\n    def f(self):\n        return 42")));

        // Passing an explicit language still returns that specific language's draft
        mockMvc.perform(get("/api/problems/prob_algo_1/draft")
                        .param("language", "Java")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.language", is("Java")))
                .andExpect(jsonPath("$.code", is("class Solution { int f() { return 1; } }")));

        // Updating Java via PUT makes Java the latest draft returned when language is omitted
        mockMvc.perform(put("/api/problems/prob_algo_1/draft")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\":\"Java\",\"code\":\"class Solution { int f() { return 7; } }\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.language", is("Java")));

        mockMvc.perform(get("/api/problems/prob_algo_1/draft")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.language", is("Java")))
                .andExpect(jsonPath("$.code", is("class Solution { int f() { return 7; } }")));

        // Other user sees their own draft, isolated from user_draft_1
        mockMvc.perform(get("/api/problems/prob_algo_1/draft")
                        .header("Authorization", "Bearer " + otherToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.language", is("C++")));

        // Unauthenticated requests are rejected with 401 Unauthorized under default-deny security
        mockMvc.perform(get("/api/problems/prob_algo_1/draft"))
                .andExpect(status().isUnauthorized());
    }
}
