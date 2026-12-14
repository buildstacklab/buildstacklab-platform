package com.leetcode.problem.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.model.User;
import com.leetcode.problem.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Manages Dodo Payments checkout sessions, customer portal, Standard Webhooks sync,
 * and monthly AI Whiteboard usage quotas.
 */
@Service
@Transactional
public class DodoBillingService {

    private static final Logger log = LoggerFactory.getLogger(DodoBillingService.class);
    private static final Set<String> ACTIVE_EVENTS = Set.of("subscription.active", "subscription.renewed");
    private static final Set<String> INACTIVE_EVENTS = Set.of(
            "subscription.cancelled", "subscription.expired", "subscription.failed", "subscription.on_hold"
    );

    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final String apiKey;
    private final String webhookSecret;
    private final String proProductId;
    private final String baseUrl;
    private final int freeMonthlyAiLimit;
    private final boolean demoMode;

    public DodoBillingService(
            UserRepository userRepository,
            ObjectMapper objectMapper,
            @Value("${dodo.api-key:}") String apiKey,
            @Value("${dodo.webhook-secret:}") String webhookSecret,
            @Value("${dodo.product-id-pro:}") String proProductId,
            @Value("${dodo.environment:test_mode}") String environment,
            @Value("${billing.free-monthly-ai-limit:20}") int freeMonthlyAiLimit,
            @Value("${billing.demo-mode:false}") boolean demoMode) {
        this.userRepository = userRepository;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        this.apiKey = apiKey != null ? apiKey.trim() : "";
        this.webhookSecret = webhookSecret != null ? webhookSecret.trim() : "";
        this.proProductId = proProductId != null ? proProductId.trim() : "";
        this.baseUrl = "live_mode".equalsIgnoreCase(environment)
                ? "https://live.dodopayments.com"
                : "https://test.dodopayments.com";
        this.freeMonthlyAiLimit = freeMonthlyAiLimit;
        this.demoMode = demoMode;
    }

    public boolean isConfigured() {
        return !apiKey.isEmpty() && !proProductId.isEmpty();
    }

    public Map<String, Object> getBillingStatus(User user) {
        refreshUsageWindowIfNeeded(user);
        String plan = user.getPlan() != null ? user.getPlan() : "FREE";
        int limit = "PRO".equalsIgnoreCase(plan) ? -1 : freeMonthlyAiLimit;
        return Map.of(
                "plan", plan,
                "aiLessonsUsed", user.getAiLessonsUsed(),
                "aiLessonsLimit", limit,
                "providerConfigured", isConfigured(),
                "demoMode", !isConfigured() && demoMode,
                "hasSubscription", user.getBillingCustomerId() != null && !user.getBillingCustomerId().isBlank()
        );
    }

    public String createCheckoutSession(User user, String returnUrl) throws IOException, InterruptedException {
        if (!isConfigured() && demoMode) {
            applySubscriptionState(user.getId(), "cus_demo_" + user.getId(), "sub_demo_" + user.getId(), true);
            return returnUrl + (returnUrl.contains("?") ? "&" : "?") + "billing=success";
        }
        if (!isConfigured()) {
            throw new IllegalStateException("Dodo Payments is not configured on this server.");
        }

        Map<String, Object> payload = Map.of(
                "product_cart", List.of(Map.of("product_id", proProductId, "quantity", 1)),
                "customer", Map.of(
                        "email", user.getEmail(),
                        "name", user.getFullName() != null ? user.getFullName() : user.getEmail()
                ),
                "metadata", Map.of("userId", user.getId()),
                "return_url", returnUrl
        );

        JsonNode res = postDodo("/checkouts", payload);
        String checkoutUrl = res.path("checkout_url").asText("");
        if (checkoutUrl.isBlank()) {
            throw new IOException("Dodo Payments did not return a checkout_url.");
        }
        return checkoutUrl;
    }

    public String createPortalSession(User user, String returnUrl) throws IOException, InterruptedException {
        if (apiKey.isEmpty() && demoMode) {
            applySubscriptionState(user.getId(), user.getBillingCustomerId(), null, false);
            return returnUrl;
        }
        if (apiKey.isEmpty()) {
            throw new IllegalStateException("Dodo Payments is not configured on this server.");
        }
        String customerId = user.getBillingCustomerId();
        if (customerId == null || customerId.isBlank()) {
            throw new IllegalStateException("No billing account found for this user.");
        }

        JsonNode res = postDodo("/customers/" + customerId + "/customer-portal/session", Map.of("send_email", false));
        String link = res.path("link").asText("");
        if (link.isBlank()) {
            throw new IOException("Dodo Payments did not return a portal link.");
        }
        return link;
    }

    public void handleWebhook(String rawBody, String webhookId, String webhookTimestamp, String webhookSignature) {
        if (webhookSecret.isEmpty()) {
            throw new IllegalStateException("Dodo Payments webhook secret is not configured.");
        }
        if (!verifyStandardWebhookSignature(rawBody, webhookId, webhookTimestamp, webhookSignature)) {
            throw new IllegalArgumentException("Invalid Dodo Payments webhook signature.");
        }

        final JsonNode root;
        try {
            root = objectMapper.readTree(rawBody);
        } catch (IOException e) {
            throw new IllegalArgumentException("Invalid webhook JSON payload.", e);
        }

        String eventType = root.path("type").asText("");
        JsonNode data = root.path("data");
        String userId = data.path("metadata").path("userId").asText(null);
        String customerId = data.path("customer").path("customer_id").asText(null);
        String subscriptionId = data.path("subscription_id").asText(null);

        if (ACTIVE_EVENTS.contains(eventType)) {
            applySubscriptionState(userId, customerId, subscriptionId, true);
        } else if (INACTIVE_EVENTS.contains(eventType)) {
            applySubscriptionState(userId, customerId, subscriptionId, false);
        } else {
            log.debug("Ignoring Dodo Payments event type {}", eventType);
        }
    }

    /**
     * Verifies Standard Webhooks HMAC-SHA256 signature (`webhook-id.webhook-timestamp.payload`).
     */
    boolean verifyStandardWebhookSignature(String payload, String id, String timestamp, String signatureHeader) {
        if (payload == null || id == null || id.isBlank() || timestamp == null || timestamp.isBlank()
                || signatureHeader == null || signatureHeader.isBlank()) {
            return false;
        }
        try {
            byte[] secretBytes = webhookSecret.startsWith("whsec_")
                    ? Base64.getDecoder().decode(webhookSecret.substring(6))
                    : webhookSecret.getBytes(StandardCharsets.UTF_8);

            String signedContent = id + "." + timestamp + "." + payload;
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secretBytes, "HmacSHA256"));
            byte[] expected = Base64.getEncoder().encode(mac.doFinal(signedContent.getBytes(StandardCharsets.UTF_8)));

            for (String token : signatureHeader.split("\\s+")) {
                String[] parts = token.split(",", 2);
                if (parts.length == 2 && "v1".equals(parts[0])) {
                    byte[] actual = parts[1].getBytes(StandardCharsets.UTF_8);
                    if (MessageDigest.isEqual(expected, actual)) {
                        return true;
                    }
                }
            }
            return false;
        } catch (Exception e) {
            log.warn("Failed to verify Dodo webhook signature", e);
            return false;
        }
    }

    public void checkAiLessonQuota(String userId) {
        if (userId == null || userId.isBlank()) return;
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) return;

        if (refreshUsageWindowIfNeeded(user)) {
            userRepository.save(user);
        }
        if ("PRO".equalsIgnoreCase(user.getPlan())) return;

        if (user.getAiLessonsUsed() >= freeMonthlyAiLimit) {
            throw new QuotaExceededException(
                    "Free plan limit reached (" + freeMonthlyAiLimit + " AI lessons/month). Upgrade to Pro for unlimited AI Whiteboards."
            );
        }
    }

    public void recordAiLessonUsage(String userId) {
        if (userId == null || userId.isBlank()) return;
        userRepository.findById(userId).ifPresent(user -> {
            refreshUsageWindowIfNeeded(user);
            user.setAiLessonsUsed(user.getAiLessonsUsed() + 1);
            userRepository.save(user);
        });
    }

    void applySubscriptionState(String userId, String customerId, String subscriptionId, boolean active) {
        Optional<User> target = Optional.empty();
        if (userId != null && !userId.isBlank()) {
            target = userRepository.findById(userId);
        }
        if (target.isEmpty() && customerId != null && !customerId.isBlank()) {
            target = userRepository.findByBillingCustomerId(customerId);
        }
        if (target.isEmpty() && subscriptionId != null && !subscriptionId.isBlank()) {
            target = userRepository.findByBillingSubscriptionId(subscriptionId);
        }
        if (target.isEmpty()) {
            log.warn("No user matched Dodo subscription event (userId={}, customerId={})", userId, customerId);
            return;
        }

        User user = target.get();
        if (customerId != null && !customerId.isBlank()) {
            user.setBillingCustomerId(customerId);
        }
        if (active) {
            user.setPlan("PRO");
            if (subscriptionId != null && !subscriptionId.isBlank()) {
                user.setBillingSubscriptionId(subscriptionId);
            }
        } else {
            user.setPlan("FREE");
            user.setBillingSubscriptionId(null);
        }
        userRepository.save(user);
    }

    private boolean refreshUsageWindowIfNeeded(User user) {
        Instant now = Instant.now();
        if (user.getUsageResetAt() == null || now.isAfter(user.getUsageResetAt())) {
            if (user.getUsageResetAt() != null) {
                user.setAiLessonsUsed(0);
            }
            user.setUsageResetAt(now.plus(30, ChronoUnit.DAYS));
            return true;
        }
        return false;
    }

    private JsonNode postDodo(String path, Map<String, Object> body) throws IOException, InterruptedException {
        String json = objectMapper.writeValueAsString(body);
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + path))
                .timeout(Duration.ofSeconds(15))
                .header("Authorization", "Bearer " + apiKey)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();
        HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() < 200 || res.statusCode() >= 300) {
            throw new IOException("Dodo Payments HTTP " + res.statusCode() + ": " + res.body());
        }
        return objectMapper.readTree(res.body());
    }
}
