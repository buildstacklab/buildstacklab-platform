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

    private static final class WindowCounter {
        long windowStartMs;
        int count;
    }

    private final ObjectMapper objectMapper;
    private final boolean enabled;
    private final int aiPerMinute;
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
            @Value("${security.rate-limit.upload-per-minute:10}") int uploadPerMinute) {
        this.objectMapper = objectMapper;
        this.enabled = enabled;
        this.aiPerMinute = aiPerMinute;
        this.uploadPerMinute = uploadPerMinute;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        if (!enabled || "OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        String path = request.getRequestURI();
        boolean isUpload = path != null
                && (path.endsWith("/documents") || path.endsWith("/documents/research-paper"))
                && "POST".equalsIgnoreCase(request.getMethod());
        boolean isDocGenerateMore = path != null
                && "POST".equalsIgnoreCase(request.getMethod())
                && path.contains("/documents/")
                && path.endsWith("/problems");
        boolean isAi = path != null && (path.startsWith("/api/ai/") || path.startsWith("/api/teaching-board/") || path.endsWith("/regenerate") || isDocGenerateMore);
        if (!isUpload && !isAi) {
            return true;
        }

        int limit = isUpload ? uploadPerMinute : aiPerMinute;
        if (limit <= 0) {
            return true;
        }

        String actor = SecurityUtils.getCurrentUserId();
        String key = actor + ":" + (isUpload ? "upload" : "ai");
        long now = System.currentTimeMillis();

        int remaining;
        synchronized (counters) {
            WindowCounter c = counters.computeIfAbsent(key, k -> new WindowCounter());
            if (now - c.windowStartMs >= WINDOW_MS) {
                c.windowStartMs = now;
                c.count = 0;
            }
            if (c.count >= limit) {
                response.setHeader("X-RateLimit-Remaining", "0");
                GlobalExceptionHandler.writeJsonError(
                        objectMapper,
                        response,
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Rate limit exceeded. Please wait a minute before retrying.");
                return false;
            }
            c.count++;
            remaining = Math.max(0, limit - c.count);
        }

        response.setHeader("X-RateLimit-Remaining", String.valueOf(remaining));
        return true;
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
