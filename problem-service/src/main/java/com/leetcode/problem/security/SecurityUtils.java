package com.leetcode.problem.security;

import com.leetcode.problem.model.UserRole;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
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

    /** Returns authenticated user ID or fails closed with {@link AccessDeniedException}. */
    public static String requireCurrentUserId() {
        String userId = getCurrentUserId();
        if ("guest_user".equals(userId)) {
            throw new AccessDeniedException("Authentication required");
        }
        return userId;
    }

    /** Checks if the current request is from an authenticated user (not guest). */
    public static boolean isAuthenticated() {
        return !"guest_user".equals(getCurrentUserId());
    }

    /** Returns true when current SecurityContext carries the requested {@link UserRole}. */
    public static boolean hasRole(UserRole role) {
        if (role == null) {
            return false;
        }
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return false;
        }
        String expected = "ROLE_" + role.name();
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            if (expected.equalsIgnoreCase(authority.getAuthority())) {
                return true;
            }
        }
        return false;
    }

    public static boolean isAdmin() {
        return hasRole(UserRole.ADMIN);
    }

    public static boolean isInstructorOrAdmin() {
        return hasRole(UserRole.INSTRUCTOR) || hasRole(UserRole.ADMIN);
    }
}
