package com.leetcode.problem.config;

import com.leetcode.problem.security.JwtTokenProvider;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Locale;

/**
 * Enforces mandatory cryptographic, database governance, and production hardening invariants on startup.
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
    private final String datasourceUrl;
    private final String ddlAuto;

    public SecurityStartupValidator(
            Environment environment,
            JwtTokenProvider jwtTokenProvider,
            boolean h2ConsoleEnabled,
            String corsAllowedOrigins,
            String sandboxMode,
            String sandboxWorkerToken) {
        this(environment, jwtTokenProvider, h2ConsoleEnabled, corsAllowedOrigins, sandboxMode, sandboxWorkerToken,
                "jdbc:postgresql://localhost:5432/buildstacklab", "validate");
    }

    @Autowired
    public SecurityStartupValidator(
            Environment environment,
            JwtTokenProvider jwtTokenProvider,
            @Value("${spring.h2.console.enabled:false}") boolean h2ConsoleEnabled,
            @Value("${cors.allowed-origins:}") String corsAllowedOrigins,
            @Value("${sandbox.mode:AUTO}") String sandboxMode,
            @Value("${sandbox.worker-token:}") String sandboxWorkerToken,
            @Value("${spring.datasource.url:}") String datasourceUrl,
            @Value("${spring.jpa.hibernate.ddl-auto:update}") String ddlAuto) {
        this.environment = environment;
        this.jwtTokenProvider = jwtTokenProvider;
        this.h2ConsoleEnabled = h2ConsoleEnabled;
        this.corsAllowedOrigins = corsAllowedOrigins == null ? "" : corsAllowedOrigins.trim();
        this.sandboxMode = sandboxMode == null ? "AUTO" : sandboxMode.trim();
        this.sandboxWorkerToken = sandboxWorkerToken == null ? "" : sandboxWorkerToken.trim();
        this.datasourceUrl = datasourceUrl == null ? "" : datasourceUrl.trim();
        this.ddlAuto = ddlAuto == null ? "" : ddlAuto.trim();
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
        if (datasourceUrl.isBlank() || datasourceUrl.toLowerCase(Locale.ROOT).startsWith("jdbc:h2:")) {
            throw new IllegalStateException(
                    "Production startup blocked: embedded H2 datasource is prohibited in prod; configure PostgreSQL (SPRING_DATASOURCE_URL).");
        }
        if (!"validate".equalsIgnoreCase(ddlAuto) && !"none".equalsIgnoreCase(ddlAuto)) {
            throw new IllegalStateException(
                    "Production startup blocked: spring.jpa.hibernate.ddl-auto must be 'validate' or 'none' in prod (Flyway owns schema migrations).");
        }

        log.info("SecurityStartupValidator verified production configuration cleanly.");
    }
}
