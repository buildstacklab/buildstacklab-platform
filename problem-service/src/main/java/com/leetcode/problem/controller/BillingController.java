package com.leetcode.problem.controller;

import com.leetcode.problem.model.User;
import com.leetcode.problem.repository.UserRepository;
import com.leetcode.problem.security.SecurityUtils;
import com.leetcode.problem.service.DodoBillingService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.Map;
import java.util.NoSuchElementException;

@RestController
@RequestMapping("/api/billing")
public class BillingController {

    private final DodoBillingService billingService;
    private final UserRepository userRepository;

    public BillingController(DodoBillingService billingService, UserRepository userRepository) {
        this.billingService = billingService;
        this.userRepository = userRepository;
    }

    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> getStatus() {
        User user = requireCurrentUser();
        return ResponseEntity.ok(billingService.getBillingStatus(user));
    }

    @PostMapping("/checkout")
    public ResponseEntity<Map<String, String>> createCheckout(@RequestBody(required = false) Map<String, String> body) {
        User user = requireCurrentUser();
        String returnUrl = resolveRedirectBase(body) + "/";
        try {
            String url = billingService.createCheckoutSession(user, returnUrl);
            return ResponseEntity.ok(Map.of("url", url));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", e.getMessage()));
        } catch (IOException e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", "Dodo checkout failed: " + e.getMessage()));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", "Dodo checkout interrupted."));
        }
    }

    @PostMapping("/portal")
    public ResponseEntity<Map<String, String>> createPortal(@RequestBody(required = false) Map<String, String> body) {
        User user = requireCurrentUser();
        String returnUrl = resolveRedirectBase(body) + "/";
        try {
            String url = billingService.createPortalSession(user, returnUrl);
            return ResponseEntity.ok(Map.of("url", url));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (IOException e) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", "Dodo portal failed: " + e.getMessage()));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY).body(Map.of("error", "Dodo portal interrupted."));
        }
    }

    @PostMapping("/webhook")
    public ResponseEntity<Map<String, Object>> handleWebhook(
            @RequestBody String payload,
            @RequestHeader(value = "webhook-id", required = false) String webhookId,
            @RequestHeader(value = "webhook-timestamp", required = false) String webhookTimestamp,
            @RequestHeader(value = "webhook-signature", required = false) String webhookSignature) {
        try {
            billingService.handleWebhook(payload, webhookId, webhookTimestamp, webhookSignature);
            return ResponseEntity.ok(Map.of("received", true));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
        } catch (IllegalStateException e) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error", e.getMessage()));
        }
    }

    private User requireCurrentUser() {
        String userId = SecurityUtils.getCurrentUserId();
        if (userId == null || userId.isBlank()) {
            throw new NoSuchElementException("Authenticated user not found");
        }
        return userRepository.findById(userId)
                .orElseThrow(() -> new NoSuchElementException("User not found"));
    }

    private String resolveRedirectBase(Map<String, String> body) {
        String candidate = body != null ? body.get("returnOrigin") : null;
        if (candidate != null && (candidate.startsWith("http://") || candidate.startsWith("https://"))) {
            return candidate.replaceAll("/+$", "");
        }
        return "http://localhost:5173";
    }
}
