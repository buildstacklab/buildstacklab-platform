package com.leetcode.problem.model;

import java.util.Locale;

public enum Difficulty {
    EASY,
    MEDIUM,
    HARD,
    SUPER_HARD;

    /**
     * Parses a user or LLM difficulty string cleanly (supports aliases like "super hard" / "super-hard").
     * Returns null when blank or unrecognized.
     */
    public static Difficulty fromString(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT).replace('-', '_').replaceAll("\\s+", "_");
        if ("SUPERHARD".equals(normalized) || "DIV1".equals(normalized) || "GRANDMASTER".equals(normalized)) {
            return SUPER_HARD;
        }
        try {
            return Difficulty.valueOf(normalized);
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }
}
