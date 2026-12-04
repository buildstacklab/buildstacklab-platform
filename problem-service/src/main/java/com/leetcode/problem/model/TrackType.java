package com.leetcode.problem.model;

import java.util.Locale;

public enum TrackType {
    ALGORITHMS,
    SYSTEMS,
    DATABASE,
    SYS_DESIGN,
    SDK;

    /**
     * Parses a user/request track identifier or alias into a canonical {@link TrackType}.
     */
    public static TrackType fromString(String trackStr) {
        if (trackStr == null || trackStr.isBlank()) {
            return ALGORITHMS;
        }
        String clean = trackStr.trim().toUpperCase(Locale.ROOT).replace('-', '_');
        return switch (clean) {
            case "SYSTEMS", "OS", "OS_AND_SYSTEMS" -> SYSTEMS;
            case "DATABASE", "DB", "STORAGE" -> DATABASE;
            case "SYSDESIGN", "SYS_DESIGN", "SYSTEM_DESIGN" -> SYS_DESIGN;
            case "SDK", "SDK_DESIGN", "SDK_DEV", "SDK_ENGINEERING", "TYPESCRIPT_SDK" -> SDK;
            default -> ALGORITHMS;
        };
    }
}
