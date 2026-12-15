package com.leetcode.problem.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.controller.GlobalExceptionHandler;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;

/**
 * Fail-closed constant-time API key filter for internal GPU batch worker endpoints
 * under {@code /api/internal/asset-worker/**}.
 */
@Component
public class AssetWorkerAuthFilter extends OncePerRequestFilter {

    public static final String HEADER_NAME = "X-Asset-Worker-Key";

    private final byte[] expectedKeyBytes;
    private final ObjectMapper objectMapper;

    public AssetWorkerAuthFilter(
            @Value("${app.teaching-board.asset-worker-key:}") String configuredKey,
            ObjectMapper objectMapper) {
        String trimmed = configuredKey == null ? "" : configuredKey.trim();
        this.expectedKeyBytes = trimmed.isEmpty() ? new byte[0] : trimmed.getBytes(StandardCharsets.UTF_8);
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String uri = request.getRequestURI();
        return uri == null || !uri.startsWith("/api/internal/asset-worker/");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        if (expectedKeyBytes.length == 0) {
            GlobalExceptionHandler.writeJsonError(
                    objectMapper, response, HttpStatus.SERVICE_UNAVAILABLE, "Asset worker key is not configured");
            return;
        }
        String provided = request.getHeader(HEADER_NAME);
        byte[] providedBytes = provided == null ? new byte[0] : provided.getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(expectedKeyBytes, providedBytes)) {
            GlobalExceptionHandler.writeJsonError(
                    objectMapper, response, HttpStatus.UNAUTHORIZED, "Invalid asset worker key");
            return;
        }
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                "asset-worker", null, List.of(new SimpleGrantedAuthority("ROLE_ASSET_WORKER")));
        SecurityContextHolder.getContext().setAuthentication(auth);
        try {
            filterChain.doFilter(request, response);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
