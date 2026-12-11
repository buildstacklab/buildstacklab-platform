package com.leetcode.problem.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.leetcode.problem.controller.GlobalExceptionHandler;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Lightweight fixed-window rate limiter for expensive AI synthesis and document ingestion endpoints.
 */
@Component
public class RateLimitInterceptor implements HandlerInterceptor {

    private static final int MAX_BUCKETS = 4096;
    private static final long WINDOW_MS = 60_000L;

    private record BucketSpec(String name, int limit) {}

    private static final class WindowCounter {
        long windowStartMs;
        int count;
    }

    private final ObjectMapper objectMapper;
    private final boolean enabled;
    private final int aiPerMinute;
    private final int voicePerMinute;
    private final int uploadPerMinute;
    private final Map<String, WindowCounter> counters = Collections.synchronizedMap(
            new LinkedHashMap<>(128, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, WindowCounter> eldest) {
                    return size() > MAX_BUCKETS;
                }
            }
    );

    public RateLimitInterceptor(
            ObjectMapper objectMapper,
            @Value("${security.rate-limit.enabled:true}") boolean enabled,
            @Value("${security.rate-limit.ai-per-minute:30}") int aiPerMinute,
            @Value("${security.rate-limit.voice-per-minute:90}") int voicePerMinute,
            @Value("${security.rate-limit.upload-per-minute:10}") int uploadPerMinute) {
        this.objectMapper = objectMapper;
        this.enabled = enabled;
        this.aiPerMinute = aiPerMinute;
        this.voicePerMinute = voicePerMinute;
        this.uploadPerMinute = uploadPerMinute;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        if (!enabled || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        BucketSpec bucket = resolveBucket(request.getMethod(), request.getRequestURI());
        if (bucket == null || bucket.limit() <= 0) {
            return true;
        }

        String actor = SecurityUtils.getCurrentUserId();
        String key = actor + ":" + bucket.name();
        long now = System.currentTimeMillis();

        int remaining;
        synchronized (counters) {
            WindowCounter c = counters.computeIfAbsent(key, k -> new WindowCounter());
            if (now - c.windowStartMs >= WINDOW_MS) {
                c.windowStartMs = now;
                c.count = 0;
            }
            if (c.count >= bucket.limit()) {
                response.setHeader("X-RateLimit-Remaining", "0");
                GlobalExceptionHandler.writeJsonError(
                        objectMapper,
                        response,
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Rate limit exceeded. Please wait a minute before retrying.");
                return false;
            }
            c.count++;
            remaining = Math.max(0, bucket.limit() - c.count);
        }

        response.setHeader("X-RateLimit-Remaining", String.valueOf(remaining));
        return true;
    }

    private BucketSpec resolveBucket(String method, String path) {
        if (path == null) {
            return null;
        }
        boolean isPost = "POST".equalsIgnoreCase(method);
        if (isPost && (path.endsWith("/documents") || path.endsWith("/documents/research-paper"))) {
            return new BucketSpec("upload", uploadPerMinute);
        }
        if (isPost && (path.equals("/api/teaching-board/voice") || path.equals("/api/teaching-board/voice-aligned"))) {
            return new BucketSpec("voice", voicePerMinute);
        }
        if (path.startsWith("/api/teaching-board/voices")
                || path.startsWith("/api/teaching-board/saved")
                || path.equals("/api/teaching-board/export-pdf")) {
            return null;
        }
        boolean isDocGenerateMore = isPost && path.contains("/documents/") && path.endsWith("/problems");
        if (path.startsWith("/api/ai/") || path.startsWith("/api/teaching-board/") || path.endsWith("/regenerate") || isDocGenerateMore) {
            return new BucketSpec("ai", aiPerMinute);
        }
        return null;
    }

    @Configuration
    static class RateLimitWebConfig implements WebMvcConfigurer {
        private final RateLimitInterceptor interceptor;

        RateLimitWebConfig(RateLimitInterceptor interceptor) {
            this.interceptor = interceptor;
        }

        @Override
        public void addInterceptors(InterceptorRegistry registry) {
            registry.addInterceptor(interceptor)
                    .addPathPatterns("/api/ai/**", "/api/teaching-board/**", "/api/courses/**", "/api/problems/**");
        }
    }
}
