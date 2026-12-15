package com.leetcode.problem.service;

import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Tier-1 in-memory registry of canonical 24x24 vector icons and domain aliases
 * for instant whiteboard subject resolution without network latency.
 */
public final class SubjectIconRegistry {

    public record IconSpec(
            String canonicalName,
            List<String> primaryPaths,
            List<String> detailPaths
    ) {}

    private static final Map<String, String> ALIASES = Map.ofEntries(
            // Robotics, Autonomous Vehicles & 3D Mapping
            Map.entry("lidar", "radar"),
            Map.entry("sonar", "radar"),
            Map.entry("scanner", "radar"),
            Map.entry("sensor", "radar"),
            Map.entry("pointcloud", "scatter"),
            Map.entry("points", "scatter"),
            Map.entry("cloud_points", "scatter"),
            Map.entry("voxel", "cube"),
            Map.entry("grid", "cube"),
            Map.entry("3d_map", "cube"),
            Map.entry("obstacle", "barrier"),
            Map.entry("wall", "barrier"),
            Map.entry("vehicle", "car"),
            Map.entry("autonomous_car", "car"),
            Map.entry("camera", "camera"),
            Map.entry("vision", "eye"),
            Map.entry("optics", "eye"),
            Map.entry("lens", "eye"),

            // CS, AI, Cloud & Security
            Map.entry("ai", "cpu"),
            Map.entry("model", "cpu"),
            Map.entry("llm", "cpu"),
            Map.entry("chip", "cpu"),
            Map.entry("processor", "cpu"),
            Map.entry("neural", "brain"),
            Map.entry("database", "database"),
            Map.entry("storage", "database"),
            Map.entry("cache", "database"),
            Map.entry("server", "server"),
            Map.entry("backend", "server"),
            Map.entry("firewall", "shield"),
            Map.entry("security", "shield"),
            Map.entry("encryption", "lock"),
            Map.entry("auth", "lock"),
            Map.entry("packet", "box"),
            Map.entry("container", "box"),
            Map.entry("network", "globe"),
            Map.entry("internet", "globe"),

            // Biology, Ecology & Medicine
            Map.entry("chlorophyll", "leaf"),
            Map.entry("plant", "leaf"),
            Map.entry("foliage", "leaf"),
            Map.entry("bunny", "rabbit"),
            Map.entry("hare", "rabbit"),
            Map.entry("mammal", "rabbit"),
            Map.entry("amphibian", "frog"),
            Map.entry("gene", "dna"),
            Map.entry("chromosome", "dna"),
            Map.entry("genetics", "dna"),
            Map.entry("cardiac", "heart"),
            Map.entry("organ", "heart"),
            Map.entry("cell", "microscope"),
            Map.entry("bacteria", "microscope"),

            // Physics, Chemistry & Energy
            Map.entry("heat", "flame"),
            Map.entry("thermal", "flame"),
            Map.entry("temperature", "thermometer"),
            Map.entry("sunlight", "sun"),
            Map.entry("solar", "sun"),
            Map.entry("light", "sun"),
            Map.entry("photon", "wave"),
            Map.entry("signal", "wave"),
            Map.entry("frequency", "wave"),
            Map.entry("molecule", "atom"),
            Map.entry("electron", "atom"),
            Map.entry("energy", "bolt"),
            Map.entry("electricity", "bolt"),
            Map.entry("power", "battery"),

            // Aerospace, Propulsion & Mechanical
            Map.entry("thruster", "nozzle"),
            Map.entry("exhaust", "nozzle"),
            Map.entry("spacecraft", "rocket"),
            Map.entry("booster", "rocket"),
            Map.entry("stage", "rocket"),
            Map.entry("launch", "rocket"),
            Map.entry("spark", "bolt"),
            Map.entry("ignition", "bolt"),
            Map.entry("igniter", "bolt"),
            Map.entry("combustion", "flame"),
            Map.entry("propellant", "flame"),
            Map.entry("oxidizer", "flame"),
            Map.entry("pressure", "gauge"),
            Map.entry("throttle", "gauge"),
            Map.entry("gimbal", "gauge"),
            Map.entry("pump", "valve"),
            Map.entry("coolant", "wave"),
            Map.entry("cooling", "wave"),
            Map.entry("cryogenic", "wave"),
            Map.entry("space", "orbit"),
            Map.entry("trajectory", "orbit"),
            Map.entry("satellite", "orbit")
    );

    private static final Map<String, IconSpec> ICONS = Map.ofEntries(
            Map.entry("radar", new IconSpec(
                    "radar",
                    List.of("M12 2a10 10 0 1 0 10 10"),
                    List.of("M12 6a6 6 0 1 0 6 6", "M12 12l7-7", "M12 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z")
            )),
            Map.entry("scatter", new IconSpec(
                    "scatter",
                    List.of("M3 12a9 7 0 1 0 18 0a9 7 0 1 0-18 0"),
                    List.of("M8 9h.01", "M12 8h.01", "M16 10h.01", "M9 13h.01", "M13 12h.01", "M16 14h.01", "M11 16h.01")
            )),
            Map.entry("cube", new IconSpec(
                    "cube",
                    List.of("M12 2l9 5v10l-9 5l-9-5V7l9-5z"),
                    List.of("M12 22V12", "M21 7l-9 5l-9-5")
            )),
            Map.entry("barrier", new IconSpec(
                    "barrier",
                    List.of("M3 6h18v6H3z"),
                    List.of("M6 12v8", "M18 12v8", "M7 6l4 6", "M13 6l4 6")
            )),
            Map.entry("car", new IconSpec(
                    "car",
                    List.of("M5 11l2-5h10l2 5h2v6h-2", "M5 17H3v-6h2"),
                    List.of("M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0", "M13 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0", "M6 11h12")
            )),
            Map.entry("camera", new IconSpec(
                    "camera",
                    List.of("M3 7h4l2-2h6l2 2h4v12H3V7z"),
                    List.of("M12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z")
            )),
            Map.entry("eye", new IconSpec(
                    "eye",
                    List.of("M2 12s3.5-7 10-7s10 7 10 7s-3.5 7-10 7s-10-7-10-7z"),
                    List.of("M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z")
            )),
            Map.entry("cpu", new IconSpec(
                    "cpu",
                    List.of("M5 5h14v14H5z"),
                    List.of("M9 9h6v6H9z", "M9 2v3", "M15 2v3", "M9 19v3", "M15 19v3", "M2 9h3", "M2 15h3", "M19 9h3", "M19 15h3")
            )),
            Map.entry("database", new IconSpec(
                    "database",
                    List.of("M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0", "M4 6v12c0 1.66 3.58 3 8 3s8-1.34 8-3V6"),
                    List.of("M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3")
            )),
            Map.entry("shield", new IconSpec(
                    "shield",
                    List.of("M12 2l8 4v6c0 5.25-3.4 9.74-8 11c-4.6-1.26-8-5.75-8-11V6l8-4z"),
                    List.of("M9 12l2 2l4-4")
            )),
            Map.entry("leaf", new IconSpec(
                    "leaf",
                    List.of("M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8c0 5.5-4.78 10-10 10z"),
                    List.of("M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12")
            )),
            Map.entry("sun", new IconSpec(
                    "sun",
                    List.of("M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z"),
                    List.of("M12 2v2", "M12 20v2", "M4.93 4.93l1.41 1.41", "M17.66 17.66l1.41 1.41", "M2 12h2", "M20 12h2", "M6.34 17.66l-1.41 1.41", "M19.07 4.93l-1.41 1.41")
            )),
            Map.entry("wave", new IconSpec(
                    "wave",
                    List.of("M2 12c2-4 4-4 6 0s4 4 6 0s4-4 6 0"),
                    List.of("M2 17c2-4 4-4 6 0s4 4 6 0s4-4 6 0")
            )),
            Map.entry("atom", new IconSpec(
                    "atom",
                    List.of("M12 10.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z"),
                    List.of(
                            "M12 2a4.5 10 0 1 0 0 20a4.5 10 0 1 0 0-20z",
                            "M3.34 7a4.5 10 60 1 0 17.32 10a4.5 10 60 1 0-17.32-10z",
                            "M20.66 7a4.5 10 -60 1 0-17.32 10a4.5 10 -60 1 0 17.32-10z"
                    )
            )),
            Map.entry("server", new IconSpec(
                    "server",
                    List.of("M3 4h18v6H3z", "M3 14h18v6H3z"),
                    List.of("M7 7h.01", "M7 17h.01")
            )),
            Map.entry("lock", new IconSpec(
                    "lock",
                    List.of("M5 11h14v10H5z"),
                    List.of("M8 11V7a4 4 0 1 1 8 0v4", "M12 15v2")
            )),
            Map.entry("box", new IconSpec(
                    "box",
                    List.of("M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"),
                    List.of("M12 12l8-4.5", "M12 12v9", "M12 12L4 7.5")
            )),
            Map.entry("globe", new IconSpec(
                    "globe",
                    List.of("M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z"),
                    List.of("M2 12h20", "M12 2a14 14 0 0 1 0 20", "M12 2a14 14 0 0 0 0 20")
            )),
            Map.entry("bolt", new IconSpec(
                    "bolt",
                    List.of("M13 2L4 14h7l-1 8l9-12h-7l1-8z"),
                    List.of()
            )),
            Map.entry("battery", new IconSpec(
                    "battery",
                    List.of("M3 7h16v10H3z"),
                    List.of("M19 10h2v4h-2", "M7 10v4", "M11 10v4")
            )),
            Map.entry("thermometer", new IconSpec(
                    "thermometer",
                    List.of("M10 4a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0V4z"),
                    List.of("M12 15a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z", "M12 9v6")
            )),
            Map.entry("flame", new IconSpec(
                    "flame",
                    List.of("M12 2c2.5 3.5 6 6.5 6 11a6 6 0 1 1-12 0c0-3 1.5-5.5 3.5-7.5c.5 2 1.5 3 2.5 3.5c0-2.5 0-5 0-7z"),
                    List.of("M12 19a2.5 2.5 0 0 0 2.5-2.5c0-1.5-1-2.5-2.5-4c-1.5 1.5-2.5 2.5-2.5 4A2.5 2.5 0 0 0 12 19z")
            )),
            Map.entry("heart", new IconSpec(
                    "heart",
                    List.of("M12 20s-7-4.5-9-9a5 5 0 0 1 9-3a5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"),
                    List.of()
            )),
            Map.entry("brain", new IconSpec(
                    "brain",
                    List.of("M9 4a4 4 0 0 0-4 4a3.5 3.5 0 0 0-1 6.8A3.5 3.5 0 0 0 8 20h4V4H9z", "M15 4a4 4 0 0 1 4 4a3.5 3.5 0 0 1 1 6.8A3.5 3.5 0 0 1 16 20h-4V4h3z"),
                    List.of("M8 9h2", "M14 9h2", "M8 14h2", "M14 14h2")
            )),
            Map.entry("dna", new IconSpec(
                    "dna",
                    List.of("M7 3c0 4.5 10 4.5 10 9s-10 4.5-10 9", "M17 3c0 4.5-10 4.5-10 9s10 4.5 10 9"),
                    List.of("M8 6h8", "M9 12h6", "M8 18h8")
            )),
            Map.entry("microscope", new IconSpec(
                    "microscope",
                    List.of("M6 20h12", "M9 20v-4a5 5 0 0 0 5-5V5h-3v6a2 2 0 0 1-2 2"),
                    List.of("M10 4h5", "M14 15h4")
            )),
            Map.entry("cloud", new IconSpec(
                    "cloud",
                    List.of("M7 18h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 9a4.5 4.5 0 0 0 0 9z"),
                    List.of()
            )),
            Map.entry("rocket", new IconSpec(
                    "rocket",
                    List.of("M12 2c3.5 3 5 7.5 5 12H7c0-4.5 1.5-9 5-12z", "M7 14l-3 3v2h4", "M17 14l3 3v2h-4"),
                    List.of("M12 7a2 2 0 1 0 0 4a2 2 0 1 0 0-4z", "M9 17v4", "M12 17v5", "M15 17v4")
            )),
            Map.entry("nozzle", new IconSpec(
                    "nozzle",
                    List.of("M8 3h8l-2 6l4 11H6l4-11L8 3z"),
                    List.of("M10 9h4", "M9 14h6", "M12 16v5", "M9 18l-1 3", "M15 18l1 3")
            )),
            Map.entry("gauge", new IconSpec(
                    "gauge",
                    List.of("M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z"),
                    List.of("M12 12l4-4", "M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2z", "M7 12h1.5", "M15.5 12H17", "M12 7v1.5")
            )),
            Map.entry("valve", new IconSpec(
                    "valve",
                    List.of("M4 14h16", "M8 10l8 8V10l-8 8V10z"),
                    List.of("M12 14V6", "M8 6h8")
            )),
            Map.entry("orbit", new IconSpec(
                    "orbit",
                    List.of("M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z"),
                    List.of("M3 15c-1.5-2.5 2-6.5 7.5-8.5s10.5-1.5 11.5 1s-2 6.5-7.5 8.5s-10.5 1.5-11.5-1z", "M19 6a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z")
            )),
            Map.entry("gear", new IconSpec(
                    "gear",
                    List.of("M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z"),
                    List.of("M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z", "M12 2v2", "M12 20v2", "M2 12h2", "M20 12h2")
            )),
            Map.entry("tree", new IconSpec(
                    "tree",
                    List.of("M12 3l6 7h-3l4 6H5l4-6H6l6-7z"),
                    List.of("M12 16v5")
            ))
    );

    private SubjectIconRegistry() {}

    public static IconSpec resolve(String rawNoun) {
        if (rawNoun == null || rawNoun.isBlank()) {
            return null;
        }
        String key = normalizeKey(rawNoun);
        if (ALIASES.containsKey(key) || ICONS.containsKey(key)) {
            return ICONS.get(ALIASES.getOrDefault(key, key));
        }
        String singular = singularize(key);
        return ICONS.get(ALIASES.getOrDefault(singular, singular));
    }

    private static String normalizeKey(String input) {
        return input.trim().toLowerCase(Locale.ROOT)
                .replace('-', '_')
                .replace(' ', '_');
    }

    private static String singularize(String clean) {
        if (clean.endsWith("ies") && clean.length() > 4) {
            return clean.substring(0, clean.length() - 3) + "y";
        }
        if (clean.endsWith("ses") || clean.endsWith("xes")) {
            return clean.substring(0, clean.length() - 2);
        }
        if (clean.endsWith("s") && !clean.endsWith("ss") && clean.length() > 3) {
            return clean.substring(0, clean.length() - 1);
        }
        return clean;
    }
}
