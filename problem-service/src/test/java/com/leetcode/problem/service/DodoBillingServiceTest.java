package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.User;
import com.leetcode.problem.model.UserRole;
import com.leetcode.problem.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DodoBillingServiceTest {

    private UserRepository userRepository;
    private DodoBillingService billingService;

    @BeforeEach
    void setUp() {
        userRepository = Mockito.mock(UserRepository.class);
        billingService = new DodoBillingService(
                userRepository, new ObjectMapper(), "", "", "", "test_mode", 20, false
        );
    }

    @Test
    void billingStatusReflectsFreeAndProPlans() {
        User user = new User("u1", "a@b.com", "hash", "Test User", UserRole.LEARNER);
        user.setAiLessonsUsed(2);

        Map<String, Object> freeStatus = billingService.getBillingStatus(user);
        assertEquals("FREE", freeStatus.get("plan"));
        assertEquals(2, freeStatus.get("aiLessonsUsed"));
        assertEquals(20, freeStatus.get("aiLessonsLimit"));
        assertEquals(false, freeStatus.get("providerConfigured"));

        user.setPlan("PRO");
        Map<String, Object> proStatus = billingService.getBillingStatus(user);
        assertEquals("PRO", proStatus.get("plan"));
        assertEquals(-1, proStatus.get("aiLessonsLimit"));
    }

    @Test
    void applySubscriptionStateUpgradesAndDowngradesUser() {
        User user = new User("u1", "a@b.com", "hash", "Test User", UserRole.LEARNER);
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        billingService.applySubscriptionState("u1", "cus_123", "sub_456", true);
        assertEquals("PRO", user.getPlan());
        assertEquals("cus_123", user.getBillingCustomerId());
        assertEquals("sub_456", user.getBillingSubscriptionId());

        when(userRepository.findByBillingCustomerId("cus_123")).thenReturn(Optional.of(user));
        billingService.applySubscriptionState(null, "cus_123", "sub_456", false);
        assertEquals("FREE", user.getPlan());
        assertNull(user.getBillingSubscriptionId());
        verify(userRepository, Mockito.times(2)).save(user);
    }

    @Test
    void standardWebhookVerifiesValidSignatureAndRejectsInvalid() throws Exception {
        byte[] rawKey = "test-secret-key-bytes".getBytes(StandardCharsets.UTF_8);
        String whsec = "whsec_" + Base64.getEncoder().encodeToString(rawKey);
        DodoBillingService configured = new DodoBillingService(
                userRepository, new ObjectMapper(), "dodo_key", whsec, "pdt_123", "test_mode", 20, false
        );

        String body = "{\"type\":\"subscription.active\",\"data\":{\"subscription_id\":\"sub_1\",\"customer\":{\"customer_id\":\"cus_1\"},\"metadata\":{\"userId\":\"u1\"}}}";
        String id = "msg_1";
        String ts = "1700000000";
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(rawKey, "HmacSHA256"));
        String sig = "v1," + Base64.getEncoder().encodeToString(mac.doFinal((id + "." + ts + "." + body).getBytes(StandardCharsets.UTF_8)));

        User user = new User("u1", "a@b.com", "hash", "Test User", UserRole.LEARNER);
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        configured.handleWebhook(body, id, ts, sig);
        assertEquals("PRO", user.getPlan());

        assertThrows(IllegalArgumentException.class, () -> configured.handleWebhook(body, id, ts, "v1,bad"));
    }

    @Test
    void quotaEnforcesFreeLimitResetsWindowAndAllowsPro() {
        User user = new User("u1", "a@b.com", "hash", "Test User", UserRole.LEARNER);
        user.setUsageResetAt(Instant.now().plus(10, ChronoUnit.DAYS));
        user.setAiLessonsUsed(20);
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        assertThrows(QuotaExceededException.class, () -> billingService.checkAiLessonQuota("u1"));

        user.setUsageResetAt(Instant.now().minus(1, ChronoUnit.HOURS));
        assertDoesNotThrow(() -> billingService.checkAiLessonQuota("u1"));
        assertEquals(0, user.getAiLessonsUsed());

        user.setPlan("PRO");
        user.setAiLessonsUsed(999);
        assertDoesNotThrow(() -> billingService.checkAiLessonQuota("u1"));
    }

    @Test
    void demoModeCheckoutAndPortalTogglePlan() throws Exception {
        DodoBillingService demoService = new DodoBillingService(
                userRepository, new ObjectMapper(), "", "", "", "test_mode", 20, true
        );
        User user = new User("u1", "a@b.com", "hash", "Test User", UserRole.LEARNER);
        when(userRepository.findById("u1")).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));

        String checkoutUrl = demoService.createCheckoutSession(user, "http://localhost:5173/");
        assertEquals("http://localhost:5173/?billing=success", checkoutUrl);
        assertEquals("PRO", user.getPlan());

        String portalUrl = demoService.createPortalSession(user, "http://localhost:5173/");
        assertEquals("http://localhost:5173/", portalUrl);
        assertEquals("FREE", user.getPlan());
    }
}
