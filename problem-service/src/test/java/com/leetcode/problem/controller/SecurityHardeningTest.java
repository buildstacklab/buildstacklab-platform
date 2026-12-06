package com.leetcode.problem.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.*;
import com.leetcode.problem.repository.*;
import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Adversarial MockMvc suite verifying default-deny auth, CORS, RBAC, IDOR prevention,
 * stored-XSS attachment protection, and tokenVersion revocation.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:secmatrixdb;DB_CLOSE_DELAY=-1",
        "security.rate-limit.enabled=false"
})
class SecurityHardeningTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private CourseRepository courseRepository;
    @Autowired private CourseDocumentRepository courseDocumentRepository;
    @Autowired private ProblemRepository problemRepository;
    @Autowired private SubmissionRepository submissionRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JwtTokenProvider jwtTokenProvider;

    @AfterEach
    void cleanup() {
        submissionRepository.deleteAll();
        problemRepository.deleteAll();
        courseDocumentRepository.deleteAll();
        courseRepository.deleteAll();
        userRepository.deleteAll();
    }

    @Test
    void healthIsPublicWhileForgedJwtIsRejected() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"));

        JwtTokenProvider attackerSigner = new JwtTokenProvider("forged_secret_key_that_must_not_be_trusted_12345");
        String forged = attackerSigner.generateToken("admin_1", "evil@test.io", "ADMIN");
        mockMvc.perform(get("/api/courses").header("Authorization", "Bearer " + forged))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
    }

    @ParameterizedTest
    @CsvSource({
            "GET,/api/courses",
            "GET,/api/problems",
            "GET,/api/submissions",
            "GET,/api/users/stats",
            "GET,/api/admin/users",
            "GET,/api/auth/me",
            "POST,/api/auth/logout",
            "POST,/api/ai/define-word",
            "POST,/api/ai/mental-model"
    })
    void unauthenticatedRequestsFailClosedWith401(String method, String path) throws Exception {
        var req = "POST".equals(method)
                ? post(path).contentType(MediaType.APPLICATION_JSON).content("{}")
                : get(path);
        mockMvc.perform(req)
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    void corsAllowsConfiguredOriginAndBlocksUntrustedOrigin() throws Exception {
        mockMvc.perform(options("/api/auth/login")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));

        mockMvc.perform(get("/api/health")
                        .header("Origin", "https://evil.attacker.example"))
                .andExpect(status().isForbidden());
    }

    @Test
    void idorCrossTenantIsolationAndStoredXssAttachmentProtection() throws Exception {
        AuthPair userA = signupUser("userA@sec.test", "User A");
        AuthPair userB = signupUser("userB@sec.test", "User B");

        MvcResult courseRes = mockMvc.perform(post("/api/courses")
                        .header("Authorization", "Bearer " + userA.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Private User A Course\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        String courseId = objectMapper.readTree(courseRes.getResponse().getContentAsString()).get("id").asText();

        MockMultipartFile evilHtml = new MockMultipartFile(
                "file", "../../evil.html", "text/html",
                "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8));
        MvcResult uploadRes = mockMvc.perform(multipart("/api/courses/" + courseId + "/documents")
                        .file(evilHtml)
                        .param("title", "XSS Probe")
                        .header("Authorization", "Bearer " + userA.token()))
                .andExpect(status().isCreated())
                .andReturn();
        String docId = objectMapper.readTree(uploadRes.getResponse().getContentAsString()).get("id").asText();

        // Owner download of text/html must force attachment + application/octet-stream + nosniff
        mockMvc.perform(get("/api/courses/" + courseId + "/documents/" + docId + "/file")
                        .header("Authorization", "Bearer " + userA.token()))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Content-Type", MediaType.APPLICATION_OCTET_STREAM_VALUE))
                .andExpect(header().string("Content-Disposition", containsString("attachment;")));

        // User B must fail to read/mutate User A's private course or documents
        mockMvc.perform(get("/api/courses/" + courseId).header("Authorization", "Bearer " + userB.token()))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/courses/" + courseId + "/documents/" + docId)
                        .header("Authorization", "Bearer " + userB.token()))
                .andExpect(status().isNotFound());

        // Cross-user submission & stats spoofing must return 403 Forbidden
        Submission sub = new Submission();
        sub.setId("sub_private_a");
        sub.setProblemId("p1");
        sub.setUserId(userA.userId());
        sub.setLanguage("Java");
        sub.setCode("secret");
        sub.setStatus(SubmissionStatus.ACCEPTED);
        submissionRepository.save(sub);

        mockMvc.perform(get("/api/submissions/sub_private_a").header("Authorization", "Bearer " + userB.token()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/users/" + userA.userId() + "/stats")
                        .header("Authorization", "Bearer " + userB.token()))
                .andExpect(status().isForbidden());
    }

    @Test
    void rbacBlocksPrivilegeEscalationAndTokenVersionInvalidatesRevokedSessions() throws Exception {
        AuthPair learner = signupUser("learner@sec.test", "Learner");
        User admin = new User("usr_admin_sec", "admin@sec.test",
                passwordEncoder.encode("StrongAdmin#123"), "Admin", UserRole.ADMIN);
        userRepository.save(admin);
        String adminToken = jwtTokenProvider.generateToken(admin.getId(), admin.getEmail(), "ADMIN", 0);

        Problem globalProb = new Problem("prob_global_sec", "Global Problem", "global-sec", Difficulty.EASY, "Desc");
        globalProb.setStarterTemplates(Map.of("Java", "class Solution {}"));
        problemRepository.save(globalProb);

        // Learner blocked from Admin routes and global catalog mutations
        mockMvc.perform(get("/api/admin/users").header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/problems")
                        .header("Authorization", "Bearer " + learner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Unauthorized Global\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(put("/api/problems/prob_global_sec")
                        .header("Authorization", "Bearer " + learner.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Hijacked\"}"))
                .andExpect(status().isForbidden());

        // Admin promotes learner -> INSTRUCTOR (increments tokenVersion, revoking previous JWT!)
        mockMvc.perform(patch("/api/admin/users/" + learner.userId() + "/role")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"INSTRUCTOR\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("INSTRUCTOR"));

        // Old token is now rejected immediately with 401
        mockMvc.perform(get("/api/courses").header("Authorization", "Bearer " + learner.token()))
                .andExpect(status().isUnauthorized());

        // Re-login issues token with new tokenVersion & INSTRUCTOR authority
        String instructorToken = loginUser("learner@sec.test", "Password#123");
        mockMvc.perform(post("/api/problems")
                        .header("Authorization", "Bearer " + instructorToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Authorized Instructor Problem\"}"))
                .andExpect(status().isCreated());

        // Logout increments tokenVersion and invalidates current token
        mockMvc.perform(post("/api/auth/logout").header("Authorization", "Bearer " + instructorToken))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/courses").header("Authorization", "Bearer " + instructorToken))
                .andExpect(status().isUnauthorized());
    }

    private record AuthPair(String userId, String token) {}

    private AuthPair signupUser(String email, String name) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("fullName", name, "email", email, "password", "Password#123"))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode root = objectMapper.readTree(res.getResponse().getContentAsString());
        assertEquals("LEARNER", root.path("user").path("role").asText());
        return new AuthPair(root.path("user").path("id").asText(), root.path("token").asText());
    }

    private String loginUser(String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", email, "password", password))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).path("token").asText();
    }
}
