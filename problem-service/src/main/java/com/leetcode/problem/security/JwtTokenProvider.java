package com.leetcode.problem.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

@Component
public class JwtTokenProvider {

    private static final Logger log = LoggerFactory.getLogger(JwtTokenProvider.class);
    private static final int MIN_SECRET_BYTES = 32;
    private static final long DEFAULT_EXPIRATION_MS = 43_200_000L;

    private final SecretKey key;
    private final long expirationTimeMs;
    private final boolean explicitStrongSecret;

    public JwtTokenProvider(String configuredSecret) {
        this(configuredSecret, DEFAULT_EXPIRATION_MS);
    }

    @Autowired
    public JwtTokenProvider(
            @Value("${jwt.secret:}") String configuredSecret,
            @Value("${jwt.expiration-ms:43200000}") long expirationTimeMs) {
        byte[] secretBytes = configuredSecret != null
                ? configuredSecret.trim().getBytes(StandardCharsets.UTF_8)
                : new byte[0];
        this.expirationTimeMs = expirationTimeMs > 0 ? expirationTimeMs : DEFAULT_EXPIRATION_MS;

        if (secretBytes.length >= MIN_SECRET_BYTES) {
            this.key = Keys.hmacShaKeyFor(secretBytes);
            this.explicitStrongSecret = true;
        } else {
            // Ephemeral CSPRNG key in non-prod; SecurityStartupValidator blocks prod boot.
            this.key = Jwts.SIG.HS256.key().build();
            this.explicitStrongSecret = false;
            log.warn("JWT secret unset or under 256 bits; initialized ephemeral runtime key");
        }
    }

    public boolean hasExplicitStrongSecret() {
        return explicitStrongSecret;
    }

    public String generateToken(String userId, String email, String role) {
        return generateToken(userId, email, role, 0);
    }

    public String generateToken(String userId, String email, String role, int tokenVersion) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + expirationTimeMs);

        return Jwts.builder()
                .subject(userId)
                .claim("email", email != null ? email.toLowerCase().trim() : "")
                .claim("role", role != null ? role.toUpperCase() : "LEARNER")
                .claim("ver", tokenVersion)
                .issuedAt(now)
                .expiration(expiryDate)
                .signWith(key)
                .compact();
    }

    public boolean validateToken(String token) {
        if (token == null || token.isBlank()) {
            return false;
        }
        try {
            Jwts.parser()
                    .verifyWith(key)
                    .build()
                    .parseSignedClaims(token);
            return true;
        } catch (JwtException | IllegalArgumentException e) {
            log.warn("Invalid JWT token: {}", e.getMessage());
            return false;
        }
    }

    public Claims extractClaims(String token) {
        return Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public String extractUserId(String token) {
        return extractClaims(token).getSubject();
    }

    public String extractEmail(String token) {
        return extractClaims(token).get("email", String.class);
    }

    public String extractRole(String token) {
        return extractClaims(token).get("role", String.class);
    }

    public int extractTokenVersion(String token) {
        Integer ver = extractClaims(token).get("ver", Integer.class);
        return ver != null ? ver : 0;
    }
}
