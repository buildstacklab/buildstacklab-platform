package com.leetcode.problem.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

@Component
public class JwtTokenProvider {

    private static final Logger log = LoggerFactory.getLogger(JwtTokenProvider.class);

    // 256-bit default secret key for HMAC-SHA256
    private static final String DEFAULT_SECRET = "BuildStackLabSecureJwtSecretKeyMustBeAtLeast256BitsLongForHmacSha256Security1234567890";
    private static final String LEGACY_SECRET = "CourseraLearningLabSecureJwtSecretKeyMustBeAtLeast256BitsLongForHmacSha256Security1234567890";
    
    // 7 days expiration in milliseconds
    private static final long EXPIRATION_TIME_MS = 7L * 24 * 60 * 60 * 1000;

    private final SecretKey key;
    private final SecretKey legacyKey;

    public JwtTokenProvider(@Value("${jwt.secret:}") String configuredSecret) {
        String secret = (configuredSecret != null && configuredSecret.length() >= 32)
                ? configuredSecret
                : DEFAULT_SECRET;
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.legacyKey = Keys.hmacShaKeyFor(LEGACY_SECRET.getBytes(StandardCharsets.UTF_8));
    }

    public String generateToken(String userId, String email, String role) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + EXPIRATION_TIME_MS);

        return Jwts.builder()
                .subject(userId)
                .claim("email", email != null ? email.toLowerCase().trim() : "")
                .claim("role", role != null ? role : "LEARNER")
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
            // Fallback to legacy key to maintain seamless active sessions during brand migration
            try {
                Jwts.parser()
                        .verifyWith(legacyKey)
                        .build()
                        .parseSignedClaims(token);
                return true;
            } catch (Exception ex) {
                log.warn("Invalid JWT token: {}", e.getMessage());
                return false;
            }
        }
    }

    public Claims extractClaims(String token) {
        try {
            return Jwts.parser()
                    .verifyWith(key)
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();
        } catch (Exception e) {
            // Fallback to legacy key
            return Jwts.parser()
                    .verifyWith(legacyKey)
                    .build()
                    .parseSignedClaims(token)
                    .getPayload();
        }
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
}
