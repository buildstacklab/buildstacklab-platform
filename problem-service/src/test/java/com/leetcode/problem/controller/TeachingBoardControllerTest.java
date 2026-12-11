package com.leetcode.problem.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.security.JwtTokenProvider;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.Base64;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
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

    @Test
    void exportPdfGeneratesMultiPageStudyGuideWithImagesAndSelectableNotes() throws Exception {
        String token = jwtTokenProvider.generateToken("usr_pdf_wb", "pdf@test.local", "LEARNER");

        BufferedImage img = new BufferedImage(320, 180, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream imgOut = new ByteArrayOutputStream();
        ImageIO.write(img, "png", imgOut);
        String dataUrl = "data:image/png;base64," + Base64.getEncoder().encodeToString(imgOut.toByteArray());

        String reqBody = """
                {
                  "title": "Binary Tree Level Order Study Guide",
                  "sceneImages": [%s],
                  "lesson": {
                    "title": "Binary Tree Level Order Study Guide",
                    "topic": "BFS Queue Trace",
                    "summary": "A FIFO queue processes nodes level by level.",
                    "concreteExample": "root=[3,9,20] -> [[3],[9,20]]",
                    "estimatedMinutes": 4,
                    "steps": [
                      {
                        "heading": "1. Seed Queue with Root",
                        "narration": "Push the root node before starting the level loop.",
                        "takeaway": "Capture queue size at the start of each level.",
                        "cueWords": ["queue", "level"],
                        "elements": [
                          { "type": "bullet", "text": "FIFO guarantees depth order" },
                          { "type": "code", "text": "int size = q.size();\\n    process(size);" }
                        ]
                      },
                      {
                        "heading": "2. Expand Children Left to Right",
                        "narration": "Pop each node in the current level and enqueue its children.",
                        "elements": [
                          { "type": "bullet", "text": "O(N) time and O(W) width space" }
                        ]
                      }
                    ]
                  }
                }
                """.formatted(objectMapper.writeValueAsString(dataUrl));

        MvcResult pdfRes = mockMvc.perform(post("/api/teaching-board/export-pdf")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(reqBody))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", containsString("application/pdf")))
                .andReturn();

        byte[] pdfBytes = pdfRes.getResponse().getContentAsByteArray();
        assertTrue(pdfBytes.length > 400);
        try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
            assertEquals(2, doc.getNumberOfPages());
            String text = new PDFTextStripper().getText(doc);
            assertTrue(text.contains("Binary Tree Level Order Study Guide"));
            assertTrue(text.contains("Scene 1 of 2: 1. Seed Queue with Root"));
            assertTrue(text.contains("Capture queue size at the start of each level."));
            assertTrue(text.contains("int size = q.size();"));
            assertTrue(text.contains("Scene 2 of 2: 2. Expand Children Left to Right"));
        }
    }

    @Test
    void askWhiteboardStreamRequiresAuthAndStreamsOrderedSseBeats() throws Exception {
        String askBody = """
                {
                  "question": "Why does hash lookup take O(1) expected time?",
                  "title": "Two Sum",
                  "currentStepHeading": "Hash Map Pass"
                }
                """;

        mockMvc.perform(post("/api/teaching-board/ask-stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(askBody))
                .andExpect(status().isUnauthorized());

        String token = jwtTokenProvider.generateToken("usr_qa_stream", "qa@test.local", "LEARNER");
        MvcResult started = mockMvc.perform(post("/api/teaching-board/ask-stream")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(askBody))
                .andExpect(request().asyncStarted())
                .andReturn();

        MvcResult completed = mockMvc.perform(asyncDispatch(started))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", containsString("text/event-stream")))
                .andReturn();

        String ssePayload = completed.getResponse().getContentAsString();
        assertTrue(ssePayload.contains("event:heading"));
        assertTrue(ssePayload.contains("event:beat"));
        assertTrue(ssePayload.contains("event:done"));
        assertTrue(ssePayload.contains("\"eventType\":\"heading\""));
    }
}
