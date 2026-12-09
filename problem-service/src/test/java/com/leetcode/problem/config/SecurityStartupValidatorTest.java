package com.leetcode.problem.config;

import com.leetcode.problem.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Verifies zero-secret JWT behavior and fail-fast production startup checks.
 */
class SecurityStartupValidatorTest {

    @Test
    void jwtTokenProviderUsesEphemeralKeyWhenSecretUnsetAndRejectsOtherKeys() {
        JwtTokenProvider first = new JwtTokenProvider("", 3600000L);
        JwtTokenProvider second = new JwtTokenProvider("", 3600000L);

        assertFalse(first.hasExplicitStrongSecret());
        String token = first.generateToken("usr_1", "a@b.com", "LEARNER", 2);
        assertTrue(first.validateToken(token));
        assertEquals(2, first.extractTokenVersion(token));
        assertFalse(second.validateToken(token), "Ephemeral keys must differ per instance");
    }

    @Test
    void jwtTokenProviderDefaultsToTwelveHourExpiration() {
        JwtTokenProvider provider = new JwtTokenProvider("0123456789abcdef0123456789abcdef");
        var claims = provider.extractClaims(provider.generateToken("usr_1", "a@b.com", "LEARNER"));
        long ttlMs = claims.getExpiration().getTime() - claims.getIssuedAt().getTime();
        assertEquals(43_200_000L, ttlMs);
    }

    @Test
    void prodProfileFailsFastOnMissingJwtSecretOpenH2ConsoleWildcardCorsOrDevWorkerToken() {
        MockEnvironment prodEnv = new MockEnvironment().withProperty("spring.profiles.active", "prod");
        prodEnv.setActiveProfiles("prod");

        JwtTokenProvider weakJwt = new JwtTokenProvider("", 3600000L);
        JwtTokenProvider strongJwt = new JwtTokenProvider("0123456789abcdef0123456789abcdef_prod_key", 3600000L);

        assertThrows(IllegalStateException.class, () ->
                new SecurityStartupValidator(prodEnv, weakJwt, false, "https://app.example.com", "AUTO", "")
                        .validateSecurityConfiguration());

        assertThrows(IllegalStateException.class, () ->
                new SecurityStartupValidator(prodEnv, strongJwt, true, "https://app.example.com", "AUTO", "")
                        .validateSecurityConfiguration());

        assertThrows(IllegalStateException.class, () ->
                new SecurityStartupValidator(prodEnv, strongJwt, false, "*", "AUTO", "")
                        .validateSecurityConfiguration());

        assertThrows(IllegalStateException.class, () ->
                new SecurityStartupValidator(prodEnv, strongJwt, false, "https://app.example.com", "REMOTE", "dev-token")
                        .validateSecurityConfiguration());

        assertDoesNotThrow(() ->
                new SecurityStartupValidator(prodEnv, strongJwt, false, "https://app.example.com", "REMOTE", "prod_worker_secret_0123456789abcdef")
                        .validateSecurityConfiguration());

        assertThrows(IllegalStateException.class, () ->
                new SecurityStartupValidator(prodEnv, strongJwt, false, "https://app.example.com", "REMOTE", "prod_worker_secret_0123456789abcdef",
                        "jdbc:h2:file:/app/data/db", "validate")
                        .validateSecurityConfiguration());

        assertThrows(IllegalStateException.class, () ->
                new SecurityStartupValidator(prodEnv, strongJwt, false, "https://app.example.com", "REMOTE", "prod_worker_secret_0123456789abcdef",
                        "jdbc:postgresql://postgres:5432/buildstacklab", "update")
                        .validateSecurityConfiguration());
    }
}
