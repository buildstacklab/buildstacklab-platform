package com.leetcode.problem.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.Course;
import com.leetcode.problem.repository.CourseRepository;
import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:coursetestdb;DB_CLOSE_DELAY=-1")
class CourseControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private CourseRepository courseRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @AfterEach
    void cleanup() {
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
}
