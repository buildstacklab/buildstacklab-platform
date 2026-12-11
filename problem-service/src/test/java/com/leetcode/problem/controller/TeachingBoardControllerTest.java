package com.leetcode.problem.controller;

import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:teachingboardtestdb;DB_CLOSE_DELAY=-1",
        "groq.api.key=",
        "elevenlabs.api.key="
})
class TeachingBoardControllerTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private JwtTokenProvider jwtTokenProvider;

    @Test
    void teachingBoardEndpointsRequireAuthAndSynthesizeDeterministicLesson() throws Exception {
        String body = """
                {
                  "title": "Write-Ahead Log Architecture",
                  "topic": "Crash Recovery",
                  "targetMinutes": 6,
                  "content": "Write-ahead logging appends mutations sequentially before modifying B-Tree pages on disk. Checkpoints flush dirty pages periodically so crash recovery replays only recent log records."
                }
                """;

        mockMvc.perform(post("/api/teaching-board/lesson")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isUnauthorized());

        String token = jwtTokenProvider.generateToken("usr_teach_1", "teach@test.local", "LEARNER");

        mockMvc.perform(post("/api/teaching-board/lesson")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title", is("Write-Ahead Log Architecture")))
                .andExpect(jsonPath("$.topic", is("Crash Recovery")))
                .andExpect(jsonPath("$.sourceMode", is("FALLBACK")))
                .andExpect(jsonPath("$.steps", hasSize(greaterThanOrEqualTo(4))))
                .andExpect(jsonPath("$.steps[0].elements", not(empty())))
                .andExpect(jsonPath("$.steps[0].narration", not(blankOrNullString())));

        mockMvc.perform(post("/api/teaching-board/voice")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Hello learners, welcome to the chalkboard.\"}"))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/teaching-board/voice-aligned")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Hello learners\"}"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/teaching-board/voice-aligned")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Hello learners, welcome to the chalkboard.\"}"))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/teaching-board/voices"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/teaching-board/voices")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available", is(false)))
                .andExpect(jsonPath("$.activeProvider", is("browser")));

        mockMvc.perform(post("/api/teaching-board/voice-aligned")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Hello learners\",\"speed\":0.1}"))
                .andExpect(status().isBadRequest());
    }
}
