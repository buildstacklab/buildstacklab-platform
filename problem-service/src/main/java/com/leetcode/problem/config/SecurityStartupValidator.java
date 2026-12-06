package com.leetcode.problem.config;

import com.leetcode.problem.security.JwtTokenProvider;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.Arrays;

/**
 * Enforces mandatory cryptographic and production hardening invariants on startup.
 */
@Component
public class SecurityStartupValidator {

    private static final Logger log = LoggerFactory.getLogger(SecurityStartupValidator.class);

    private final Environment environment;
    private final JwtTokenProvider jwtTokenProvider;
    private final boolean h2ConsoleEnabled;
    private final String corsAllowedOrigins;
    private final String sandboxMode;
    private final String sandboxWorkerToken;

    public SecurityStartupValidator(
            Environment environment,
            JwtTokenProvider jwtTokenProvider,
            @Value("${spring.h2.console.enabled:false}") boolean h2ConsoleEnabled,
            @Value("${cors.allowed-origins:}") String corsAllowedOrigins,
            @Value("${sandbox.mode:AUTO}") String sandboxMode,
            @Value("${sandbox.worker-token:}") String sandboxWorkerToken) {
        this.environment = environment;
        this.jwtTokenProvider = jwtTokenProvider;
        this.h2ConsoleEnabled = h2ConsoleEnabled;
        this.corsAllowedOrigins = corsAllowedOrigins == null ? "" : corsAllowedOrigins.trim();
        this.sandboxMode = sandboxMode == null ? "AUTO" : sandboxMode.trim();
        this.sandboxWorkerToken = sandboxWorkerToken == null ? "" : sandboxWorkerToken.trim();
    }

    @PostConstruct
    public void validateSecurityConfiguration() {
        boolean isProd = Arrays.stream(environment.getActiveProfiles())
                .anyMatch(p -> "prod".equalsIgnoreCase(p) || "production".equalsIgnoreCase(p));

        if (!isProd) {
            return;
        }

        if (!jwtTokenProvider.hasExplicitStrongSecret()) {
            throw new IllegalStateException(
                    "Production startup blocked: JWT_SECRET (jwt.secret) must be configured with at least 32 bytes.");
        }
        if (h2ConsoleEnabled) {
            throw new IllegalStateException(
                    "Production startup blocked: spring.h2.console.enabled must be false in prod.");
        }
        if (corsAllowedOrigins.isBlank() || corsAllowedOrigins.contains("*")) {
            throw new IllegalStateException(
                    "Production startup blocked: cors.allowed-origins must specify explicit non-wildcard origins in prod.");
        }
        if ("REMOTE".equalsIgnoreCase(sandboxMode)
                && (sandboxWorkerToken.length() < 16 || sandboxWorkerToken.startsWith("dev-"))) {
            throw new IllegalStateException(
                    "Production startup blocked: SANDBOX_WORKER_TOKEN must be >= 16 chars and not a dev default in prod REMOTE mode.");
        }

        log.info("SecurityStartupValidator verified production configuration cleanly.");
    }
}
