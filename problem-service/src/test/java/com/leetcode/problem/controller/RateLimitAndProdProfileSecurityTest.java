package com.leetcode.problem.controller;

import com.leetcode.problem.config.SecurityStartupValidator;
import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Verifies production profile hardening (H2 console & OpenAPI blocked) and AI rate limiting (429).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("prod")
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:prodsectestdb;DB_CLOSE_DELAY=-1",
        "jwt.secret=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        "jwt.verify-user-exists=false",
        "cors.allowed-origins=https://app.buildstacklab.com",
        "security.rate-limit.enabled=true",
        "security.rate-limit.ai-per-minute=2",
        "security.rate-limit.voice-per-minute=5"
})
class RateLimitAndProdProfileSecurityTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtTokenProvider jwtTokenProvider;
    // Allow this in-memory H2 WebMvc test to boot with the prod profile while keeping prod validation strict elsewhere.
    @MockBean private SecurityStartupValidator securityStartupValidator;

    @Test
    void prodProfileDisablesH2ConsoleAndOpenApiDocs() throws Exception {
        mockMvc.perform(get("/h2-console/")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/v3/api-docs")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/health")).andExpect(status().isOk());

        String token = jwtTokenProvider.generateToken("usr_prod_1", "prod@test.io", "ADMIN", 0);
        mockMvc.perform(get("/h2-console/").header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/v3/api-docs").header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());
    }

    @Test
    void aiRateLimiterEnforcesPerUserMinuteQuota() throws Exception {
        String token = jwtTokenProvider.generateToken("usr_rl_1", "rl@test.io", "LEARNER", 0);

        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/ai/define-word")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"word\":\"mutex\"}"))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(post("/api/ai/define-word")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"word\":\"mutex\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("X-RateLimit-Remaining", "0"))
                .andExpect(jsonPath("$.status").value(429));

        // Voice synthesis uses a separate rate-limit bucket so multi-scene playback doesn't starve AI generation
        mockMvc.perform(post("/api/teaching-board/voice-aligned")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Voice bucket check\"}"))
                .andExpect(status().isNoContent())
                .andExpect(header().string("X-RateLimit-Remaining", "4"));
    }
}
