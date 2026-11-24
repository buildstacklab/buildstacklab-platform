package com.leetcode.problem.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

public final class SecurityUtils {

    private SecurityUtils() {}

    /**
     * Resolves the authenticated user ID from the Spring Security context.
     * Returns "guest_user" if no user is authenticated or if anonymous.
     */
    public static String getCurrentUserId() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.isAuthenticated() && authentication.getPrincipal() != null) {
            String principal = authentication.getPrincipal().toString();
            if (!principal.equalsIgnoreCase("anonymousUser") && !principal.isBlank()) {
                return principal;
            }
        }
        return "guest_user";
    }

    /**
     * Checks if the current request is from an authenticated user (not guest).
     */
    public static boolean isAuthenticated() {
        return !"guest_user".equals(getCurrentUserId());
    }
}
