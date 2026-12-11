package com.leetcode.problem.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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
    @Autowired private ObjectMapper objectMapper;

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

    @Test
    void savedWhiteboardsSupportCrudFilteringAndUserIsolation() throws Exception {
        String user1Token = jwtTokenProvider.generateToken("usr_wb_owner", "owner@test.local", "LEARNER");
        String user2Token = jwtTokenProvider.generateToken("usr_wb_other", "other@test.local", "LEARNER");

        mockMvc.perform(get("/api/teaching-board/saved"))
                .andExpect(status().isUnauthorized());

        String saveBody = """
                {
                  "courseId": "course_1",
                  "documentId": "doc_wal_1",
                  "sourceType": "PDF_LESSON",
                  "title": "WAL Crash Recovery Board",
                  "topic": "Write-Ahead Logging",
                  "thumbnailDataUrl": "data:image/jpeg;base64,/9j/4AAQ",
                  "lesson": {
                    "title": "WAL Crash Recovery Board",
                    "topic": "Write-Ahead Logging",
                    "summary": "Sequential log precedes dirty page flush.",
                    "estimatedMinutes": 5,
                    "sourceMode": "FALLBACK",
                    "steps": [
                      {
                        "heading": "1. Append Log First",
                        "narration": "Write the redo record before touching heap pages.",
                        "elements": [
                          { "type": "heading", "text": "WAL Rule" }
                        ]
                      }
                    ]
                  }
                }
                """;

        MvcResult saveResult = mockMvc.perform(post("/api/teaching-board/saved")
                        .header("Authorization", "Bearer " + user1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(saveBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id", startsWith("swb_")))
                .andExpect(jsonPath("$.sourceType", is("PDF_LESSON")))
                .andExpect(jsonPath("$.stepCount", is(1)))
                .andExpect(jsonPath("$.lesson").doesNotExist())
                .andReturn();

        JsonNode created = objectMapper.readTree(saveResult.getResponse().getContentAsString());
        String savedId = created.get("id").asText();

        // Owner sees summary in filtered list & can load full lesson detail
        mockMvc.perform(get("/api/teaching-board/saved")
                        .param("documentId", "doc_wal_1")
                        .param("sourceType", "PDF_LESSON")
                        .header("Authorization", "Bearer " + user1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id", is(savedId)))
                .andExpect(jsonPath("$[0].lesson").doesNotExist());

        mockMvc.perform(get("/api/teaching-board/saved/" + savedId)
                        .header("Authorization", "Bearer " + user1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id", is(savedId)))
                .andExpect(jsonPath("$.lesson.title", is("WAL Crash Recovery Board")))
                .andExpect(jsonPath("$.lesson.steps", hasSize(1)));

        // Non-owner cannot list, read, or delete owner's saved whiteboard
        mockMvc.perform(get("/api/teaching-board/saved")
                        .header("Authorization", "Bearer " + user2Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/teaching-board/saved/" + savedId)
                        .header("Authorization", "Bearer " + user2Token))
                .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/teaching-board/saved/" + savedId)
                        .header("Authorization", "Bearer " + user2Token))
                .andExpect(status().isNotFound());

        // Owner deletes cleanly
        mockMvc.perform(delete("/api/teaching-board/saved/" + savedId)
                        .header("Authorization", "Bearer " + user1Token))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/teaching-board/saved/" + savedId)
                        .header("Authorization", "Bearer " + user1Token))
                .andExpect(status().isNotFound());
    }
}
